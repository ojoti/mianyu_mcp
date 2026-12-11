import { describe, expect, it, vi } from 'vitest';
import { customerServerTools } from '../src/tools/customer/servers.js';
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

function makeContext(
  route: (method: string, path: string) => unknown,
  module: 'mf_cloud' | 'mf_dcim' | null = 'mf_cloud',
): ToolContext & {
  httpCalls: Array<{ method: string; path: string }>;
  bodies: Array<Record<string, unknown> | undefined>;
} {
  const httpCalls: Array<{ method: string; path: string }> = [];
  const bodies: Array<Record<string, unknown> | undefined> = [];
  return {
    config,
    httpCalls,
    bodies,
    http: {
      request: (async (method: string, path: string, options?: RequestOptions) => {
        httpCalls.push({ method, path });
        bodies.push(options?.body);
        return route(method, path);
      }) as ToolContext['http']['request'],
    },
    probe: { getModule: async () => module },
    logger: silentLogger(),
  };
}

function tool(name: string) {
  const found = customerServerTools.find((item) => item.name === name);
  if (!found) throw new Error(`tool not found: ${name}`);
  return found;
}

describe('customer server tools', () => {
  it('exposes the 12 designed tools', () => {
    expect(customerServerTools.map((item) => item.name)).toEqual([
      'server_list',
      'server_get',
      'server_status',
      'server_power',
      'server_traffic',
      'server_vnc',
      'server_images',
      'server_reinstall',
      'server_reset_password',
      'server_rescue',
      'server_connection',
      'server_logs',
    ]);
  });

  it('lists hosts with status text', async () => {
    const ctx = makeContext(() => ({ list: [{ id: 1, status: 'Active' }], count: 1 }));
    const result = await tool('server_list').handler({ page: 1, limit: 20 }, ctx) as Record<string, unknown>;
    const list = result.list as Array<Record<string, unknown>>;
    expect(list[0].status_text).toBe('已开通');
  });

  it('uses the probed module for power operations', async () => {
    const ctx = makeContext(() => ({ status: 'on' }), 'mf_cloud');
    const result = await tool('server_power').handler({ host_id: 5, action: 'on' }, ctx) as Record<string, unknown>;
    expect(ctx.httpCalls).toEqual([{ method: 'POST', path: '/console/v1/mf_cloud/5/on' }]);
    expect(result.module).toBe('mf_cloud');
  });

  it('rejects hard power actions on mf_dcim', async () => {
    const ctx = makeContext(() => ({}), 'mf_dcim');
    await expect(tool('server_power').handler({ host_id: 5, action: 'hard_off' }, ctx))
      .rejects.toThrowError(/mf_dcim/);
    expect(ctx.httpCalls).toHaveLength(0);
  });

  it('resolves product_id before listing images', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/host/5') return { host: { id: 5, product_id: 88 } };
      if (path === '/console/v1/product/88/mf_cloud/image') return { list: [{ id: 1, name: 'Debian 12' }] };
      throw new Error(`unexpected path ${path}`);
    });
    const result = await tool('server_images').handler({ host_id: 5 }, ctx) as Record<string, unknown>;
    expect(result.product_id).toBe(88);
    expect(result.module).toBe('mf_cloud');
    expect(ctx.httpCalls.map((call) => call.path)).toEqual([
      '/console/v1/host/5',
      '/console/v1/product/88/mf_cloud/image',
    ]);
  });

  it('requires a password or ssh key for reinstall', async () => {
    const ctx = makeContext(() => ({}));
    await expect(tool('server_reinstall').handler({ host_id: 5, image_id: 2, port: 22 }, ctx))
      .rejects.toThrowError(/password 或 ssh_key_id/);
  });

  it('requires a password for mf_dcim reinstall even with ssh_key_id', async () => {
    const ctx = makeContext(() => ({}), 'mf_dcim');
    await expect(
      tool('server_reinstall').handler({ host_id: 5, image_id: 2, port: 22, ssh_key_id: 9 }, ctx),
    ).rejects.toThrowError(/password/);
    expect(ctx.httpCalls).toHaveLength(0);
  });

  it('sends part_type 0 by default for mf_dcim reinstall', async () => {
    const ctx = makeContext(() => ({ task: 1 }), 'mf_dcim');
    await tool('server_reinstall').handler({ host_id: 5, image_id: 2, password: 'Abc12345', port: 22 }, ctx);
    expect(ctx.httpCalls).toEqual([{ method: 'POST', path: '/console/v1/mf_dcim/5/reinstall' }]);
    const body = ctx.bodies[0];
    expect(body?.part_type).toBe(0);
    expect(body?.password).toBe('Abc12345');
    expect(body?.port).toBe(22);
    expect(body).not.toHaveProperty('ssh_key_id');
  });

  it('omits part_type for mf_cloud reinstall', async () => {
    const ctx = makeContext(() => ({ task: 1 }), 'mf_cloud');
    await tool('server_reinstall').handler(
      { host_id: 5, image_id: 2, password: 'Abc12345', port: 2222, format_data_disk: true },
      ctx,
    );
    expect(ctx.httpCalls).toEqual([{ method: 'POST', path: '/console/v1/mf_cloud/5/reinstall' }]);
    const body = ctx.bodies[0];
    expect(body?.port).toBe(2222);
    expect(body?.format_data_disk).toBe(1);
    expect(body).not.toHaveProperty('part_type');
  });

  it('rejects unknown modules for status', async () => {
    const ctx = makeContext(() => ({}), null);
    await expect(tool('server_status').handler({ host_id: 9 }, ctx))
      .rejects.toThrowError(/不存在或模块暂不支持/);
  });
});

describe('buildTools', () => {
  it('filters write tools in readonly mode', () => {
    const readOnly = buildTools('customer', true).map((item) => item.name);
    expect(readOnly).toContain('server_list');
    expect(readOnly).not.toContain('server_power');
    expect(buildTools('customer', false).length).toBeGreaterThanOrEqual(12);
  });
});
