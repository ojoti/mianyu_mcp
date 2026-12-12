import { afterEach, describe, expect, it } from 'vitest';
import { PassThrough } from 'node:stream';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configFilePath, runInit } from '../src/commands/init.js';
import { defaultConfigPath } from '../src/config.js';

const dirs: string[] = [];
const savedStdin = process.stdin;
const savedFetch = globalThis.fetch;
const savedEnvPath = process.env.MIANYU_MCP_CONFIG;

afterEach(() => {
  if (savedEnvPath === undefined) {
    delete process.env.MIANYU_MCP_CONFIG;
  } else {
    process.env.MIANYU_MCP_CONFIG = savedEnvPath;
  }
  globalThis.fetch = savedFetch;
  Object.defineProperty(process, 'stdin', { value: savedStdin, configurable: true });
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('configFilePath', () => {
  it('falls back to the default path when MIANYU_MCP_CONFIG is unset', () => {
    expect(configFilePath()).toBe(defaultConfigPath());
  });

  it('follows MIANYU_MCP_CONFIG', () => {
    process.env.MIANYU_MCP_CONFIG = '/tmp/custom-mianyu-config.json';
    expect(configFilePath()).toBe('/tmp/custom-mianyu-config.json');
  });
});

describe('runInit', () => {
  it('reads and writes the same path (respects MIANYU_MCP_CONFIG)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mianyu-init-'));
    dirs.push(dir);
    const envPath = join(dir, 'custom-config.json');
    process.env.MIANYU_MCP_CONFIG = envPath;

    // 用空 stdin 占位，避免 runInit 内的 readline 触碰真实 stdin
    const stdin = new PassThrough();
    Object.defineProperty(process, 'stdin', { value: stdin, configurable: true });

    // 换发接口返回 JWT，避免触发真实网络
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ status: 200, msg: '', data: { jwt: 'init-jwt' } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

    // 全部通过 flags 提供，runInit 不会发起任何交互式提问
    const code = await runInit({
      site: 'https://idc.example.com',
      mode: 'customer',
      username: 'alice@example.com',
      apiKey: 'secret-key',
      timeZone: 'Asia/Shanghai',
      readOnly: false,
    });

    expect(code).toBe(0);
    // 关键：必须写到 env 指定的路径，而不是默认 ~/.mianyu-mcp/config.json
    expect(existsSync(envPath)).toBe(true);
    const saved = JSON.parse(readFileSync(envPath, 'utf8')) as { site: string; apiKey: string };
    expect(saved.site).toBe('https://idc.example.com');
    expect(saved.apiKey).toBe('secret-key');
    stdin.end();
  });
});
