import { MianyuError } from '../errors.js';
import { TokenCache } from './token-cache.js';
import type { CliConfig, HttpLike } from '../types.js';

export class AdminAuth {
  private readonly config: CliConfig;
  private readonly http: HttpLike;
  private readonly now: () => number;
  private readonly cache: TokenCache;

  constructor(config: CliConfig, http: HttpLike, now: () => number = Date.now) {
    this.config = config;
    this.http = http;
    this.now = now;
    this.cache = new TokenCache(now);
  }

  async getToken(force = false): Promise<string> {
    // 单飞 + 负缓存由 TokenCache 提供：并发调用只发一次换发请求，
    // 失败后短时间内直接复用失败，避免重试风暴触发服务端限速锁定。
    return this.cache.get(async () => {
      const data = await this.http.request<{ jwt?: string; expire_time?: number }>(
        'POST',
        '/admin/v1/mianyu_mcp/token/exchange',
        { auth: 'none', body: { token: this.config.adminToken } },
      );
      const jwt = data?.jwt ?? '';
      if (!jwt) {
        throw new MianyuError('管理员令牌换发失败：未返回 JWT', {
          code: 'auth_failed',
          hint: '确认插件已启用、令牌未停用/过期，并检查出口 IP 与管理员登录 IP 限制',
        });
      }
      const expireSeconds = Number(data?.expire_time);
      const expireAtMs = Number.isFinite(expireSeconds) && expireSeconds > 0
        ? expireSeconds * 1000
        : this.now() + 11 * 3600 * 1000;
      return { token: jwt, expireAt: expireAtMs - 60_000 };
    }, force);
  }

  get expiresAt(): number {
    return this.cache.expiresAt;
  }

  reset(): void {
    this.cache.reset();
  }
}
