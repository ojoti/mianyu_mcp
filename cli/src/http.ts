import { MianyuError } from './errors.js';
import { redactUrl } from './redact.js';
import type { CliConfig, HttpLike, LoggerLike, RequestOptions } from './types.js';

export type TokenProvider = (force?: boolean) => Promise<string>;

export interface HttpProviders {
  customer?: TokenProvider;
  admin?: TokenProvider;
}

export type FetchLike = typeof fetch;

export interface HttpDependencies {
  fetchImpl?: FetchLike;
  providers?: HttpProviders;
}

// 仅幂等方法允许自动重试；写操作重试可能造成重复副作用。
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD']);
const RETRY_BACKOFF_MS = 500;

function backoff(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, RETRY_BACKOFF_MS);
  });
}

export class HttpClient implements HttpLike {
  private readonly config: CliConfig;
  private readonly logger: LoggerLike;
  private readonly fetchImpl: FetchLike;
  private providers: HttpProviders;

  constructor(config: CliConfig, logger: LoggerLike, dependencies: HttpDependencies = {}) {
    this.config = config;
    this.logger = logger;
    this.fetchImpl = dependencies.fetchImpl ?? fetch;
    this.providers = dependencies.providers ?? {};
  }

  setProviders(providers: HttpProviders): void {
    this.providers = providers;
  }

  async request<T = unknown>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    try {
      return await this.execute<T>(method, path, options, false);
    } catch (error) {
      if (options.auth !== 'none' && error instanceof MianyuError && error.status === 401) {
        this.logger.warn('http_reauth', { path });
        return this.execute<T>(method, path, options, true);
      }
      throw error;
    }
  }

  private async execute<T>(
    method: string,
    path: string,
    options: RequestOptions,
    forceToken: boolean,
  ): Promise<T> {
    const effectivePath = this.resolveAdminPath(path);
    const auth = options.auth ?? 'default';
    let token = '';
    if (auth !== 'none') {
      const provider = this.providers[this.config.mode];
      if (!provider) {
        throw new MianyuError('认证尚未初始化', {
          code: 'auth_not_ready',
          hint: '请先执行 mianyu-mcp init',
        });
      }
      token = await provider(forceToken);
    }

    const url = this.buildUrl(effectivePath, options.query);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    // GET/HEAD 在超时或 5xx 时重试一次；每次尝试都使用独立的 AbortController 与计时器。
    const idempotent = IDEMPOTENT_METHODS.has(method.toUpperCase());
    const maxAttempts = idempotent ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
      const startedAt = Date.now();
      let response: Response | null = null;
      let fetchError: MianyuError | null = null;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : '';
        if (name === 'AbortError') {
          fetchError = new MianyuError(`请求超时（${this.config.timeoutMs}ms）`, {
            code: 'timeout',
            hint: '检查网络与站点可达性，或增大 MIANYU_TIMEOUT_MS',
          });
        } else {
          const message = error instanceof Error ? error.message : String(error);
          fetchError = new MianyuError(`网络请求失败：${message}`, {
            code: 'network',
            hint: '检查站点地址、DNS、证书与网络连通性',
          });
        }
      } finally {
        clearTimeout(timer);
      }

      const timedOut = fetchError !== null && fetchError.code === 'timeout';
      const errorStatus = response !== null && !response.ok ? response.status : 0;
      if (idempotent && attempt === 0 && (timedOut || errorStatus >= 500)) {
        const reason = timedOut ? 'timeout' : `http_${errorStatus}`;
        this.logger.warn('http_retry', { method, path: effectivePath, reason });
        if (response !== null && errorStatus >= 500) {
          await response.text().catch(() => '');
        }
        await backoff();
        continue;
      }
      if (fetchError) throw fetchError;
      if (!response) {
        throw new MianyuError('网络请求失败', {
          code: 'network',
          hint: '检查站点地址、DNS、证书与网络连通性',
        });
      }

      const elapsed = Date.now() - startedAt;
      const text = await response.text();
      let body: unknown;
      if (text !== '') {
        try {
          body = JSON.parse(text);
        } catch {
          body = undefined;
        }
      }

      this.logger.debug('http', {
        method,
        url: redactUrl(url),
        status: response.status,
        elapsed,
      });

      if (!response.ok) {
        throw this.httpError(response.status, body, text);
      }
      if (text !== '' && body === undefined) {
        throw new MianyuError('接口返回了非 JSON 响应', {
          code: 'invalid_response',
          hint: '可能被 WAF、登录页或反向代理拦截，请检查站点地址与访问权限',
        });
      }
      if (body && typeof body === 'object' && 'status' in body) {
        const record = body as Record<string, unknown>;
        const status = Number(record.status);
        if (status === 200) {
          if (options.raw) return record as T;
          return (record.data ?? {}) as T;
        }
        const message = String(record.msg ?? record.message ?? `接口返回状态 ${status}`);
        throw new MianyuError(message, {
          code: 'api_error',
          status,
          hint: status === 401
            ? '认证失败：执行 mianyu-mcp init 检查凭据；管理员需确认令牌未停用或过期'
            : undefined,
        });
      }
      const wrapped = (body ?? {}) as Record<string, unknown>;
      if (options.raw) return wrapped as T;
      return wrapped as T;
    }

    // maxAttempts >= 1 且每次尝试都会返回或抛出，此分支仅用于类型收窄
    throw new MianyuError('网络请求失败', {
      code: 'network',
      hint: '检查站点地址、DNS、证书与网络连通性',
    });
  }

  // IDCSMART 安装时可随机化后台目录，管理员接口统一按配置前缀改写
  private resolveAdminPath(path: string): string {
    const adminPath = this.config.adminPath || '/admin';
    if (adminPath === '/admin') return path;
    if (path === '/admin') return adminPath;
    if (path.startsWith('/admin/')) return `${adminPath}${path.slice('/admin'.length)}`;
    return path;
  }

  private buildUrl(path: string, query?: Record<string, unknown>): string {
    const suffix = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.config.site}${suffix}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        if (Array.isArray(value)) {
          // ThinkPHP 只把 status[]=1&status[]=2 解析成数组，逗号串会退化成字符串
          for (const item of value) {
            url.searchParams.append(`${key}[]`, String(item));
          }
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private httpError(status: number, body: unknown, text: string): MianyuError {
    let message = text.slice(0, 200);
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      message = String(record.msg ?? record.message ?? message);
    }
    const hints: Record<number, string> = {
      401: '认证失败：执行 mianyu-mcp init 检查凭据；管理员需确认令牌未停用或过期',
      403: '无权限：请检查账号权限；客户 API 请求应自动跳过操作密码',
      404: '接口不存在：请确认 IDCSMART 版本与相关插件已启用',
      429: '请求过于频繁，请稍后重试',
    };
    const hint = hints[status] ?? (status >= 500 ? '服务端错误：请查看站点日志' : undefined);
    return new MianyuError(`HTTP ${status}：${message || '请求失败'}`, {
      code: 'http_error',
      status,
      hint,
    });
  }
}
