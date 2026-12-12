import { MianyuError } from '../errors.js';

// 换发失败后的负缓存窗口：短时间内直接复用失败，避免并发/重试风暴打爆服务端限速锁。
const NEGATIVE_CACHE_MS = 8000;

export interface TokenExchange {
  token: string;
  /** 绝对毫秒时间戳，到期后需重新换发 */
  expireAt: number;
}

/**
 * 认证令牌缓存，提供正缓存 + 单飞 + 负缓存：
 * - 正缓存：token 未过期直接返回，不发网络请求；
 * - 单飞：并发刷新共享同一 in-flight Promise，避免一次令牌失效触发多次换发；
 * - 负缓存：换发失败后短时间内直接复用失败（抛同一错误），防止重试风暴。
 */
export class TokenCache {
  private readonly now: () => number;
  private token: string | null = null;
  private expireAt = 0;
  private retryAfter = 0;
  private lastError: MianyuError | null = null;
  private inFlight: Promise<string> | null = null;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  get expiresAt(): number {
    return this.expireAt;
  }

  async get(exchange: () => Promise<TokenExchange>, force: boolean): Promise<string> {
    if (!force && this.token !== null && this.now() < this.expireAt) {
      return this.token;
    }
    if (!force && this.now() < this.retryAfter) {
      throw this.lastError ?? new MianyuError('认证暂时不可用', {
        code: 'auth_failed',
        hint: '换发令牌失败，请稍后重试',
      });
    }
    if (this.inFlight) {
      return this.inFlight;
    }
    const promise = (async () => {
      try {
        const result = await exchange();
        this.token = result.token;
        this.expireAt = result.expireAt;
        this.retryAfter = 0;
        this.lastError = null;
        return result.token;
      } catch (error) {
        this.retryAfter = this.now() + NEGATIVE_CACHE_MS;
        this.lastError = error instanceof MianyuError
          ? error
          : new MianyuError(String(error), { code: 'auth_failed' });
        throw this.lastError;
      } finally {
        this.inFlight = null;
      }
    })();
    this.inFlight = promise;
    return promise;
  }

  reset(): void {
    this.token = null;
    this.expireAt = 0;
    this.retryAfter = 0;
    this.lastError = null;
    this.inFlight = null;
  }
}
