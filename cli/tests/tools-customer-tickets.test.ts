import { describe, expect, it, vi } from 'vitest';
import { customerTicketTools } from '../src/tools/customer/tickets.js';
import { buildTools } from '../src/tools/registry.js';
import type { CliConfig, ToolContext } from '../src/types.js';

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
  const found = customerTicketTools.find((item) => item.name === name);
  if (!found) throw new Error(`tool not found: ${name}`);
  return found;
}

describe('customer ticket tools', () => {
  it('exposes the 7 designed tools', () => {
    expect(customerTicketTools.map((item) => item.name)).toEqual([
      'ticket_list',
      'ticket_get',
      'ticket_create',
      'ticket_reply',
      'ticket_close',
      'help_search',
      'announcement_list',
    ]);
  });

  it('passes status arrays and host filter to the list endpoint', async () => {
    const ctx = makeContext(() => ({ list: [] }));
    await tool('ticket_list').handler({
      status: [1, 2],
      host_id: 8,
      page: 1,
      limit: 20,
    }, ctx);
    expect(ctx.calls[0].path).toBe('/console/v1/ticket');
    expect(ctx.calls[0].options).toEqual({
      query: { status: [1, 2], host_id: 8, page: 1, limit: 20 },
    });
  });

  it('lists ticket types instead of creating when type is missing', async () => {
    const ctx = makeContext((_method, path) => {
      if (path === '/console/v1/ticket/type') return { list: [{ id: 1, name: '技术支持' }] };
      throw new Error(`unexpected ${path}`);
    });
    const result = await tool('ticket_create').handler({ title: '无法连接' }, ctx) as Record<string, unknown>;
    expect(result.need_ticket_type).toBe(true);
    expect(ctx.calls).toHaveLength(1);
  });

  it('creates a ticket with related hosts', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '', data: { id: 6 } }));
    await tool('ticket_create').handler({
      title: '无法连接',
      ticket_type_id: 1,
      host_ids: [3],
      content: 'SSH 超时',
    }, ctx);
    expect(ctx.calls[0].method).toBe('POST');
    expect(ctx.calls[0].path).toBe('/console/v1/ticket');
    expect(ctx.calls[0].options).toEqual({
      body: { title: '无法连接', ticket_type_id: 1, host_ids: [3], content: 'SSH 超时' },
    });
  });

  it('caps reply content at 3000 characters', () => {
    const parsed = tool('ticket_reply').inputSchema.safeParse({
      ticket_id: 1,
      content: 'x'.repeat(3001),
    });
    expect(parsed.success).toBe(false);
  });

  it('closes a ticket via PUT', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '' }));
    await tool('ticket_close').handler({ ticket_id: 4 }, ctx);
    expect(ctx.calls[0]).toMatchObject({ method: 'PUT', path: '/console/v1/ticket/4/close' });
  });

  it('passes keywords to help and announcement', async () => {
    const ctx = makeContext(() => ({ list: [] }));
    await tool('help_search').handler({ keywords: '重装' }, ctx);
    await tool('announcement_list').handler({ keywords: '维护', page: 1, limit: 20 }, ctx);
    expect(ctx.calls[0].path).toBe('/console/v1/help');
    expect(ctx.calls[0].options).toEqual({ query: { keywords: '重装' } });
    expect(ctx.calls[1].path).toBe('/console/v1/announcement');
  });
});

describe('registry after tickets', () => {
  it('includes ticket tools and hides writes in readonly', () => {
    expect(buildTools('customer', false).length).toBeGreaterThanOrEqual(28);
    const readOnly = buildTools('customer', true).map((item) => item.name);
    expect(readOnly).toContain('ticket_list');
    expect(readOnly).toContain('help_search');
    expect(readOnly).not.toContain('ticket_create');
    expect(readOnly).not.toContain('ticket_reply');
    expect(readOnly).not.toContain('ticket_close');
  });
});
