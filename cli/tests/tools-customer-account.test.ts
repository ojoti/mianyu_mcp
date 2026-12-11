import { describe, expect, it, vi } from 'vitest';
import { customerAccountTools } from '../src/tools/customer/account.js';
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
  const found = customerAccountTools.find((item) => item.name === name);
  if (!found) throw new Error(`tool not found: ${name}`);
  return found;
}

describe('customer account tools', () => {
  it('exposes the 6 designed tools', () => {
    expect(customerAccountTools.map((item) => item.name)).toEqual([
      'profile_get',
      'sshkey_list',
      'sshkey_create',
      'sshkey_delete',
      'apikey_list',
      'subaccount_list',
    ]);
  });

  it('creates an ssh key with name and public key', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '', data: { id: 3 } }));
    await tool('sshkey_create').handler({
      name: 'laptop',
      public_key: 'ssh-ed25519 AAAA test',
    }, ctx);
    expect(ctx.calls[0]).toEqual({
      method: 'POST',
      path: '/console/v1/ssh_key',
      options: { body: { name: 'laptop', public_key: 'ssh-ed25519 AAAA test' } },
    });
  });

  it('deletes an ssh key by id', async () => {
    const ctx = makeContext(() => ({ status: 200, msg: '' }));
    await tool('sshkey_delete').handler({ ssh_key_id: 3 }, ctx);
    expect(ctx.calls[0]).toMatchObject({ method: 'DELETE', path: '/console/v1/ssh_key/3' });
  });

  it('reads profile, api keys and sub accounts from native endpoints', async () => {
    const ctx = makeContext(() => ({ list: [] }));
    await tool('profile_get').handler({}, ctx);
    await tool('apikey_list').handler({ page: 1, limit: 20 }, ctx);
    await tool('subaccount_list').handler({ page: 1, limit: 20 }, ctx);
    expect(ctx.calls.map((call) => call.path)).toEqual([
      '/console/v1/account',
      '/console/v1/api',
      '/console/v1/sub_account',
    ]);
  });
});

describe('customer registry final shape', () => {
  it('registers exactly 34 tools with 21 readonly', () => {
    expect(buildTools('customer', false)).toHaveLength(34);
    const readOnly = buildTools('customer', true);
    expect(readOnly).toHaveLength(21);
    const readonlyNames = new Set(readOnly.map((item) => item.name));
    for (const writeTool of [
      'server_power', 'server_vnc', 'server_reinstall', 'server_reset_password', 'server_rescue',
      'bill_pay_link', 'renew_create', 'recharge_create',
      'ticket_create', 'ticket_reply', 'ticket_close',
      'sshkey_create', 'sshkey_delete',
    ]) {
      expect(readonlyNames.has(writeTool)).toBe(false);
    }
  });
});
