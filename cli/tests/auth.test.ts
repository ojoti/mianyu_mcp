import { describe, expect, it, vi } from 'vitest';
import { CustomerAuth } from '../src/auth/customer.js';
import { AdminAuth } from '../src/auth/admin.js';
import { createRuntime } from '../src/auth/factory.js';
import type { CliConfig, HttpLike, RequestOptions } from '../src/types.js';

// 本项目 tsconfig 未启用 DOM lib，@types/node 只全局暴露 RequestInit，
// 这里与 http.test.ts 保持一致，补一个 fetch 入参等价别名。
type RequestInfo = string | URL | Request;

class StubHttp implements HttpLike {
  calls: Array<{ method: string; path: string; options?: RequestOptions }> = [];
  private queue: unknown[];

  constructor(responses: unknown[]) {
    this.queue = responses;
  }

  async request<T>(method: string, path: string, options?: RequestOptions): Promise<T> {
    this.calls.push({ method, path, options });
    if (this.queue.length === 0) throw new Error('no stub response');
    return this.queue.shift() as T;
  }
}

const customerConfig: CliConfig = {
  site: 'https://idc.example.com',
  mode: 'customer',
  username: 'alice@example.com',
  apiKey: 'api-secret',
  adminToken: '',
  timeoutMs: 20000,
  readOnly: false,
  timeZone: 'Asia/Shanghai',
  logFile: '',
};

const adminConfig: CliConfig = {
  ...customerConfig,
  mode: 'admin',
  adminToken: 'mymcp_0123456789abcdef0123456789abcdef01234567',
};

function silentLogger() {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('CustomerAuth', () => {
  it('exchanges username and API key for a JWT and caches it', async () => {
    const http = new StubHttp([{ jwt: 'customer-jwt' }]);
    const auth = new CustomerAuth(customerConfig, http);

    expect(await auth.getToken()).toBe('customer-jwt');
    expect(await auth.getToken()).toBe('customer-jwt');

    expect(http.calls).toHaveLength(1);
    expect(http.calls[0].method).toBe('POST');
    expect(http.calls[0].path).toBe('/api/v1/auth');
    expect(http.calls[0].options?.auth).toBe('none');
    expect(http.calls[0].options?.body).toEqual({
      username: 'alice@example.com',
      password: 'api-secret',
    });
  });

  it('refreshes when forced', async () => {
    const http = new StubHttp([{ jwt: 'one' }, { jwt: 'two' }]);
    const auth = new CustomerAuth(customerConfig, http);
    expect(await auth.getToken()).toBe('one');
    expect(await auth.getToken(true)).toBe('two');
    expect(http.calls).toHaveLength(2);
  });

  it('fails when no JWT is returned', async () => {
    const http = new StubHttp([{}]);
    const auth = new CustomerAuth(customerConfig, http);
    await expect(auth.getToken()).rejects.toThrowError(/未返回 JWT/);
  });
});

describe('AdminAuth', () => {
  it('exchanges the plugin token and caches until expiry', async () => {
    const http = new StubHttp([
      { jwt: 'admin-one', expire_time: 2000 },
      { jwt: 'admin-two', expire_time: 3000 },
    ]);
    let nowValue = 1_000_000;
    const auth = new AdminAuth(adminConfig, http, () => nowValue);

    expect(await auth.getToken()).toBe('admin-one');
    expect(http.calls[0].path).toBe('/admin/v1/mianyu_mcp/token/exchange');
    expect(http.calls[0].options?.body).toEqual({ token: adminConfig.adminToken });

    nowValue = 1_900_000;
    expect(await auth.getToken()).toBe('admin-one');

    nowValue = 1_950_000;
    expect(await auth.getToken()).toBe('admin-two');
    expect(http.calls).toHaveLength(2);
  });
});

describe('createRuntime', () => {
  it('wires the admin provider into HTTP requests', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (url.includes('/admin/v1/mianyu_mcp/token/exchange')) {
        return new Response(JSON.stringify({
          status: 200,
          msg: '',
          data: { jwt: 'admin-jwt', expire_time: 9999999999 },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ status: 200, msg: '', data: { list: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const runtime = createRuntime(adminConfig, silentLogger(), { fetchImpl });
    await runtime.http.request('GET', '/admin/v1/ticket');

    expect(calls).toHaveLength(2);
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer admin-jwt');
  });
});
