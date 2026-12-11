import { describe, expect, it, vi } from 'vitest';
import { customerBillingTools } from '../src/tools/customer/billing.js';
import { buildTools } from '../src/tools/registry.js';
import type { CliConfig, RequestOptions, ToolContext } from '../src/types.js';

const config: CliConfig = {
  site: 'https://idc.example.com',
  mode: 'customer',
  username: 'alice@example.com',
  apiKey: 'key',
  adminToken: '',
  timeoutMs: 20000,
  readOnly: false,
  timeZone: 'Asia/Shanghai',
  logFile: '',
};

function silentLogger() {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

interface RecordedCall {
  method: string;
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

function makeContext(route: (method: string, path: string) => unknown) {
  const calls: RecordedCall[] = [];
  const context: ToolContext & { calls: typeof calls } = {
    config,
    calls,
    http: {
      request: (async (method: string, path: string, options?: RequestOptions) => {
        calls.push({ method, path, query: options?.query, body: options?.body });
        return route(method, path);
      }) as ToolContext['http']['request'],
    },
    probe: { getModule: async () => 'mf_cloud' },
    logger: silentLogger(),
  };
  return context;
}

function tool(name: string) {
  const found = customerBillingTools.find((item) => item.name === name);
  if (!found) throw new Error(`tool not found: ${name}`);
  return found;
}

describe('customer billing tools', () => {
  it('exposes the 9 designed tools', () => {
    expect(customerBillingTools.map((item) => item.name)).toEqual([
      'balance_get',
      'bill_list',
      'bill_get',
      'bill_pay_link',
      'transaction_list',
      'renew_quote',
      'renew_create',
      'recharge_create',
      'refund_info',
    ]);
  });

  it('returns gateways instead of paying when gateway is missing', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/gateway') return { list: [{ name: 'WxPay', title: '微信支付' }] };
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('bill_pay_link').handler({ order_id: 9 }, ctx) as Record<string, unknown>;
    expect(result.need_gateway).toBe(true);
    expect(ctx.calls).toEqual([{ method: 'GET', path: '/console/v1/gateway' }]);
  });

  it('rejects gateway=credit without any HTTP call', async () => {
    const ctx = makeContext((_method, path) => {
      throw new Error(`unexpected ${path}`);
    });
    await expect(
      tool('bill_pay_link').handler({ order_id: 9, gateway: 'credit' }, ctx),
    ).rejects.toThrow(/余额支付/);
    expect(ctx.calls).toHaveLength(0);
  });

  it('extracts the payment URL from gateway HTML', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/pay') {
        return {
          status: 200,
          msg: '',
          code: 'Unpaid',
          data: { html: "<script>location.href='https://pay.example.com/q?id=1'</script>" },
        };
      }
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('bill_pay_link').handler({ order_id: 9, gateway: 'WxPay' }, ctx) as Record<string, unknown>;
    expect(result.code).toBe('Unpaid');
    expect(result.pay_url).toBe('https://pay.example.com/q?id=1');
  });

  it('flags orders settled at pay time without a pay url', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/pay') {
        return { status: 200, msg: '购买成功', code: 'Paid' };
      }
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('bill_pay_link').handler({ order_id: 9, gateway: 'WxPay' }, ctx) as Record<string, unknown>;
    expect(result.paid).toBe(true);
    expect(result.pay_url).toBeUndefined();
    expect(result.code).toBe('Paid');
    expect(ctx.calls).toEqual([{ method: 'POST', path: '/console/v1/pay', query: undefined, body: { id: 9, gateway: 'WxPay' } }]);
  });

  it('switches transaction source endpoints', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/credit') return { list: [{ id: 1 }] };
      if (path === '/console/v1/transaction') return { list: [{ id: 2 }] };
      throw new Error(`unexpected ${path}`);
    });
    await tool('transaction_list').handler({ source: 'credit', page: 1, limit: 20 }, ctx);
    await tool('transaction_list').handler({ source: 'consume', page: 1, limit: 20 }, ctx);
    expect(ctx.calls.map((call) => call.path)).toEqual(['/console/v1/credit', '/console/v1/transaction']);
  });

  it('rejects transaction types that do not match the source', async () => {
    const ctx = makeContext((_method, path) => {
      throw new Error(`unexpected ${path}`);
    });
    await expect(
      tool('transaction_list').handler({ source: 'credit', type: 'new', page: 1, limit: 20 }, ctx),
    ).rejects.toThrow(/不适用/);
    expect(ctx.calls).toHaveLength(0);
  });

  it('reads refund progress through GET-only endpoints', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/refund/pending/amount') return { amount: '10.00' };
      if (path === '/console/v1/refund/host/3/refund') return { refund: { id: 5, status: 'Pending' } };
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('refund_info').handler({ host_id: 3 }, ctx) as Record<string, unknown>;
    expect(result.pending_amount).toEqual({ amount: '10.00' });
    expect(result.host_refund).toEqual({ refund: { id: 5, status: 'Pending' } });
    expect(ctx.calls).toHaveLength(2);
    expect(ctx.calls.every((call) => call.method === 'GET')).toBe(true);
    expect(ctx.calls.map((call) => call.path).sort()).toEqual([
      '/console/v1/refund/host/3/refund',
      '/console/v1/refund/pending/amount',
    ]);
  });

  it('creates a recharge order and returns its id', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/recharge') {
        return { status: 200, msg: '充值成功', data: { id: 77 } };
      }
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('recharge_create').handler({ amount: 100, gateway: 'WxPay' }, ctx) as Record<string, unknown>;
    expect(result.order_id).toBe(77);
    expect(result.msg).toBe('充值成功');
    expect(result).not.toHaveProperty('code');
  });

  it('reads the balance account and freeze records with GET', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/account') return { credit: '100.00' };
      if (path === '/console/v1/account/credit/freeze') return { list: [] };
      throw new Error(`unexpected ${path}`);
    });
    await tool('balance_get').handler({}, ctx);
    expect(ctx.calls.map((call) => call.method)).toEqual(['GET', 'GET']);
    expect(ctx.calls.map((call) => call.path)).toEqual([
      '/console/v1/account',
      '/console/v1/account/credit/freeze',
    ]);
  });

  it('passes bill filters through as GET query params', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/order') return { list: [] };
      throw new Error(`unexpected ${path}`);
    });
    await tool('bill_list').handler({ status: 'Unpaid', page: 2, limit: 10 }, ctx);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.calls[0].method).toBe('GET');
    expect(ctx.calls[0].path).toBe('/console/v1/order');
    expect(ctx.calls[0].query).toEqual({ status: 'Unpaid', page: 2, limit: 10 });
  });

  it('reads a single order by id', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/order/5') return { id: 5 };
      throw new Error(`unexpected ${path}`);
    });
    await tool('bill_get').handler({ order_id: 5 }, ctx);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.calls[0].method).toBe('GET');
    expect(ctx.calls[0].path).toBe('/console/v1/order/5');
  });

  it('reads the renewal quote for a host', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/host/7/renew') return { cycles: [] };
      throw new Error(`unexpected ${path}`);
    });
    await tool('renew_quote').handler({ host_id: 7 }, ctx);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.calls[0].method).toBe('GET');
    expect(ctx.calls[0].path).toBe('/console/v1/host/7/renew');
  });

  it('creates a renewal order posting only the billing cycle', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/host/7/renew') return { id: 12 };
      throw new Error(`unexpected ${path}`);
    });
    await tool('renew_create').handler({ host_id: 7, billing_cycle: 'month' }, ctx);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.calls[0].method).toBe('POST');
    expect(ctx.calls[0].path).toBe('/console/v1/host/7/renew');
    expect(ctx.calls[0].body).toEqual({ billing_cycle: 'month' });
    expect(ctx.calls[0].body).not.toHaveProperty('customfield');
  });
});

describe('registry after billing', () => {
  it('includes billing tools and excludes payment writes in readonly', () => {
    expect(buildTools('customer', false).length).toBeGreaterThanOrEqual(21);
    const readOnly = buildTools('customer', true).map((item) => item.name);
    expect(readOnly).toContain('bill_list');
    expect(readOnly).not.toContain('bill_pay_link');
    expect(readOnly).not.toContain('renew_create');
    expect(readOnly).not.toContain('recharge_create');
  });
});
