import { describe, expect, it, vi } from 'vitest';
import { adminTicketTools } from '../src/tools/admin/tickets.js';
import { adminCsQueryTools } from '../src/tools/admin/cs-query.js';
import { buildTools } from '../src/tools/registry.js';
import type { CliConfig, ToolContext } from '../src/types.js';

const config: CliConfig = {
  site: 'https://idc.example.com',
  mode: 'admin',
  username: '',
  apiKey: '',
  adminToken: 'mymcp_test',
  timeoutMs: 20000,
  readOnly: false,
  timeZone: 'Asia/Shanghai',
  logFile: '',
};

const allAdminTools = [...adminTicketTools, ...adminCsQueryTools];

function silentLogger() {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

function makeContext(route: (method: string, path: string) => unknown) {
  const calls: Array<{ method: string; path: string; options: unknown }> = [];
  const context: ToolContext & { calls: typeof calls } = {
    config,
    calls,
    http: {
      request: (async (method: string, path: string, options?: unknown) => {
        calls.push({ method, path, options });
        return route(method, path);
      }) as ToolContext['http']['request'],
    },
    probe: { getModule: async () => 'mf_cloud' },
    logger: silentLogger(),
  };
  return context;
}

function tool(name: string) {
  const found = allAdminTools.find((item) => item.name === name);
  if (!found) throw new Error(`tool not found: ${name}`);
  return found;
}

describe('admin tool surface', () => {
  it('exposes exactly 16 tools with the designed names', () => {
    expect(allAdminTools.map((item) => item.name)).toEqual([
      'admin_ticket_list',
      'admin_ticket_get',
      'admin_ticket_context',
      'admin_ticket_reply',
      'admin_ticket_note',
      'admin_ticket_handle',
      'admin_ticket_types',
      'admin_prereply_list',
      'admin_client_get',
      'admin_client_orders',
      'admin_order_get',
      'admin_client_hosts',
      'admin_host_get',
      'admin_client_credits',
      'admin_search',
      'admin_help_search',
    ]);
  });
});

describe('admin ticket writes', () => {
  it('posts a customer-visible reply', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '' }));
    await tool('admin_ticket_reply').handler({ ticket_id: 9, content: '已处理' }, ctx);
    expect(ctx.calls[0]).toEqual({
      method: 'POST',
      path: '/admin/v1/ticket/9/reply',
      options: { body: { content: '已处理' } },
    });
  });

  it('posts an internal note to the notes endpoint', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '' }));
    await tool('admin_ticket_note').handler({ ticket_id: 9, content: '内部备注' }, ctx);
    expect(ctx.calls[0]).toEqual({
      method: 'POST',
      path: '/admin/v1/ticket/9/notes',
      options: { body: { content: '内部备注' } },
    });
  });

  it('receives and resolves via the handle tool', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '' }));
    await tool('admin_ticket_handle').handler({ ticket_id: 9, action: 'receive' }, ctx);
    await tool('admin_ticket_handle').handler({ ticket_id: 9, action: 'resolved' }, ctx);
    expect(ctx.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'PUT /admin/v1/ticket/9/receive',
      'PUT /admin/v1/ticket/9/resolved',
    ]);
  });

  it('requires status_id when action is status', async () => {
    const ctx = makeContext(() => ({}));
    await expect(tool('admin_ticket_handle').handler({ ticket_id: 9, action: 'status' }, ctx))
      .rejects.toThrowError(/status_id/);
    expect(ctx.calls).toHaveLength(0);
  });
});

describe('admin context and queries', () => {
  it('passes sanitized limit knobs to the context endpoint', async () => {
    const ctx = makeContext(() => ({ ticket: {}, client: {} }));
    await tool('admin_ticket_context').handler({
      ticket_id: 9,
      ticket_reply_limit: 10,
      order_limit: 3,
    }, ctx);
    expect(ctx.calls[0]).toEqual({
      method: 'GET',
      path: '/admin/v1/mianyu_mcp/ticket/9/context',
      options: { query: { ticket_reply_limit: 10, order_limit: 3 } },
    });
  });

  it('queries client credits with filters', async () => {
    const ctx = makeContext(() => ({ list: [] }));
    await tool('admin_client_credits').handler({
      client_id: 5,
      type: 'Recharge',
      page: 1,
      limit: 20,
    }, ctx);
    expect(ctx.calls[0].path).toBe('/admin/v1/client/5/credit');
    expect(ctx.calls[0].options).toEqual({
      query: { type: 'Recharge', page: 1, limit: 20 },
    });
  });

  it('requires keywords for global search', () => {
    expect(tool('admin_search').inputSchema.safeParse({ keywords: '' }).success).toBe(false);
    expect(tool('admin_search').inputSchema.safeParse({ keywords: 'alice' }).success).toBe(true);
  });
});

describe('registry per mode', () => {
  it('registers 16 admin tools and 13 readonly', () => {
    expect(buildTools('admin', false)).toHaveLength(16);
    const readOnly = buildTools('admin', true).map((item) => item.name);
    expect(readOnly).toHaveLength(13);
    expect(readOnly).toContain('admin_ticket_context');
    expect(readOnly).not.toContain('admin_ticket_reply');
    expect(readOnly).not.toContain('admin_ticket_note');
    expect(readOnly).not.toContain('admin_ticket_handle');
  });

  it('never mixes customer and admin tools', () => {
    const adminNames = buildTools('admin', false).map((item) => item.name);
    const customerNames = buildTools('customer', false).map((item) => item.name);
    expect(customerNames.some((name) => adminNames.includes(name))).toBe(false);
  });
});
