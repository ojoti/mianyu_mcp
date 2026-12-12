import { MianyuError } from '../errors.js';
import { TokenCache } from './token-cache.js';
import type { CliConfig, HttpLike } from '../types.js';

const CUSTOMER_JWT_TTL_MS = 7000 * 1000;

export class CustomerAuth {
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
      const data = await this.http.request<{ jwt?: string }>('POST', '/api/v1/auth', {
        auth: 'none',
        body: {
          username: this.config.username,
          password: this.config.apiKey,
        },
      });
      const jwt = data?.jwt ?? '';
      if (!jwt) {
        throw new MianyuError('客户认证失败：未返回 JWT', {
          code: 'auth_failed',
          hint: '检查账号与 API 密钥；若站点启用了 API IP 白名单，请把当前出口 IP 加入白名单',
        });
      }
      return { token: jwt, expireAt: this.now() + CUSTOMER_JWT_TTL_MS };
    }, force);
  }

  reset(): void {
    this.cache.reset();
  }
}
