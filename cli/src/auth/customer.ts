import { MianyuError } from '../errors.js';
import type { CliConfig, HttpLike } from '../types.js';

const CUSTOMER_JWT_TTL_MS = 7000 * 1000;

export class CustomerAuth {
  private readonly config: CliConfig;
  private readonly http: HttpLike;
  private readonly now: () => number;
  private token: string | null = null;
  private expireAt = 0;

  constructor(config: CliConfig, http: HttpLike, now: () => number = Date.now) {
    this.config = config;
    this.http = http;
    this.now = now;
  }

  async getToken(force = false): Promise<string> {
    if (!force && this.token !== null && this.now() < this.expireAt) {
      return this.token;
    }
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
    this.token = jwt;
    this.expireAt = this.now() + CUSTOMER_JWT_TTL_MS;
    return jwt;
  }

  reset(): void {
    this.token = null;
    this.expireAt = 0;
  }
}
