import { MianyuError } from '../errors.js';
import type { CliConfig, HttpLike } from '../types.js';

export class AdminAuth {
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
    this.token = jwt;
    this.expireAt = expireAtMs - 60_000;
    return jwt;
  }

  get expiresAt(): number {
    return this.expireAt;
  }

  reset(): void {
    this.token = null;
    this.expireAt = 0;
  }
}
