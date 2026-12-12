import { describe, expect, it, vi } from 'vitest';
import { HttpClient } from '../src/http.js';
import { MianyuError } from '../src/errors.js';
import type { CliConfig } from '../src/types.js';

// 本项目 tsconfig 未启用 DOM lib，@types/node 只全局暴露 RequestInit，
// 这里按 fetch 的实际入参补一个等价别名，避免测试代码依赖 DOM 类型。
type RequestInfo = string | URL | Request;

const baseConfig: CliConfig = {
  site: 'https://idc.example.com',
  mode: 'customer',
  username: 'alice',
  apiKey: 'key',
  adminToken: '',
  timeoutMs: 2000,
  readOnly: false,
  timeZone: 'Asia/Shanghai',
  logFile: '',
};

function silentLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('HttpClient', () => {
  it('unwraps data, sends auth and skips empty query values', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { list: [1] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    const data = await http.request<{ list: number[] }>('GET', '/console/v1/host', {
      query: { page: 1, empty: '' },
    });

    expect(data).toEqual({ list: [1] });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/console/v1/host');
    expect(calls[0].url).toContain('page=1');
    expect(calls[0].url).not.toContain('empty');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-1');
  });

  it('serializes array query values in bracket form for ThinkPHP', async () => {
    const calls: string[] = [];
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await http.request('GET', '/console/v1/ticket', { query: { status: [1, 2] } });

    expect(calls[0]).toContain('status%5B%5D=1');
    expect(calls[0]).toContain('status%5B%5D=2');
  });

  it('returns the full body when raw is true', async () => {
    const fetchImpl = async () => new Response(
      JSON.stringify({ status: 200, msg: '', code: 'Paid', data: { html: '<form></form>' } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    const body = await http.request<{ code: string }>('POST', '/console/v1/pay', {
      raw: true,
      body: { id: 1, gateway: 'WxPay' },
    });

    expect(body.code).toBe('Paid');
  });

  it('maps API status errors to MianyuError', async () => {
    const fetchImpl = async () => new Response(
      JSON.stringify({ status: 400, msg: '余额不足' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await expect(http.request('POST', '/console/v1/pay', { body: {} }))
      .rejects.toThrowError(/余额不足/);
  });

  it('maps HTTP failures with a hint', async () => {
    const fetchImpl = async () => new Response('server error', { status: 500 });
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await expect(http.request('GET', '/console/v1/host')).rejects.toThrowError(/HTTP 500/);
  });

  it('refreshes the token once after a 401', async () => {
    let count = 0;
    const tokens: string[] = [];
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      count += 1;
      tokens.push(String((init?.headers as Record<string, string>).Authorization));
      if (count === 1) {
        return new Response(JSON.stringify({ status: 401, msg: 'token expired' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    let providerCalls = 0;
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: {
        customer: async (force?: boolean) => {
          providerCalls += 1;
          return force ? 'jwt-2' : 'jwt-1';
        },
      },
    });

    const data = await http.request<{ ok: boolean }>('GET', '/console/v1/host');

    expect(data.ok).toBe(true);
    expect(count).toBe(2);
    expect(providerCalls).toBe(2);
    expect(tokens[1]).toBe('Bearer jwt-2');
  });

  it('times out according to config', async () => {
    const fetchImpl = (_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    });
    const http = new HttpClient({ ...baseConfig, timeoutMs: 10 }, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await expect(http.request('GET', '/console/v1/host')).rejects.toThrowError(/超时/);
  });

  it('retries a timed-out GET once and returns the second response', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      }
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { ok: true } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const logger = silentLogger();
    const http = new HttpClient(baseConfig, logger, {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    const data = await http.request<{ ok: boolean }>('GET', '/console/v1/host');

    expect(data.ok).toBe(true);
    expect(calls).toBe(2);
    expect(logger.warn).toHaveBeenCalledWith('http_retry', {
      method: 'GET',
      path: '/console/v1/host',
      reason: 'timeout',
    });
  });

  it('retries a GET on 5xx once and returns the second response', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('server error', { status: 502 });
      }
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { list: [2] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const logger = silentLogger();
    const http = new HttpClient(baseConfig, logger, {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    const data = await http.request<{ list: number[] }>('GET', '/console/v1/host');

    expect(data).toEqual({ list: [2] });
    expect(calls).toBe(2);
    expect(logger.warn).toHaveBeenCalledWith('http_retry', {
      method: 'GET',
      path: '/console/v1/host',
      reason: 'http_502',
    });
  });

  it('does not retry POST on 5xx', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response('server error', { status: 502 });
    };
    const logger = silentLogger();
    const http = new HttpClient(baseConfig, logger, {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await expect(http.request('POST', '/console/v1/host/1/reboot', { body: {} }))
      .rejects.toThrowError(/HTTP 502/);

    expect(calls).toBe(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('rewrites the /admin prefix to the configured admin path', async () => {
    const calls: string[] = [];
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { jwt: 'x' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const adminConfig: CliConfig = {
      ...baseConfig,
      mode: 'admin',
      apiKey: '',
      adminToken: 'mymcp_x',
      adminPath: '/myadmin',
    };
    const http = new HttpClient(adminConfig, silentLogger(), {
      fetchImpl,
      providers: { admin: async () => 'jwt-a' },
    });

    await http.request('POST', '/admin/v1/mianyu_mcp/token/exchange', { auth: 'none', body: { token: 'x' } });

    expect(calls[0]).toBe('https://idc.example.com/myadmin/v1/mianyu_mcp/token/exchange');
  });

  it('leaves non-admin paths untouched when an admin path is configured', async () => {
    const calls: string[] = [];
    const fetchImpl = async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const adminConfig: CliConfig = {
      ...baseConfig,
      mode: 'admin',
      apiKey: '',
      adminToken: 'mymcp_x',
      adminPath: '/myadmin',
    };
    const http = new HttpClient(adminConfig, silentLogger(), {
      fetchImpl,
      providers: { admin: async () => 'jwt-a' },
    });

    await http.request('GET', '/console/v1/host');

    expect(calls[0]).toBe('https://idc.example.com/console/v1/host');
  });

  it('does not send auth when auth is none', async () => {
    let headers: Record<string, string> = {};
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      headers = (init?.headers as Record<string, string>) ?? {};
      return new Response(JSON.stringify({ status: 200, msg: 'ok', data: { jwt: 'x' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const http = new HttpClient(baseConfig, silentLogger(), { fetchImpl });

    await http.request('POST', '/api/v1/auth', { auth: 'none', body: { username: 'a', password: 'b' } });

    expect(headers.Authorization).toBeUndefined();
  });

  it('times out when the response body hangs (not only headers)', async () => {
    // 模拟：响应头立即返回，但 body 永不结束，只有 abort 信号能中断。
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const http = new HttpClient({ ...baseConfig, timeoutMs: 20 }, silentLogger(), {
      fetchImpl,
      providers: { customer: async () => 'jwt-1' },
    });

    await expect(http.request('POST', '/console/v1/pay', { body: {} })).rejects.toThrowError(/超时/);
  });

  it('does not auto-retry a POST on 401 and asks the user to retry manually', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return new Response(JSON.stringify({ status: 401, msg: 'token expired' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    let providerCalls = 0;
    const http = new HttpClient(baseConfig, silentLogger(), {
      fetchImpl,
      providers: {
        customer: async (force?: boolean) => {
          providerCalls += 1;
          return force ? 'jwt-2' : 'jwt-1';
        },
      },
    });

    let caught: MianyuError | null = null;
    try {
      await http.request('POST', '/console/v1/pay', { body: {} });
    } catch (error) {
      caught = error as MianyuError;
    }

    expect(caught).not.toBeNull();
    expect(caught!.message).toMatch(/token expired/);
    expect(caught!.hint).toMatch(/写操作/);
    expect(caught!.hint).toMatch(/手动重试/);
    // 写操作 401 不自动重发，避免重复建单/回复
    expect(calls).toBe(1);
    expect(providerCalls).toBe(1);
  });
});
