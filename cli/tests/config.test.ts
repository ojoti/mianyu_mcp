import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConfig, isInsecureSite, parseBool, saveConfigFile } from '../src/config.js';
import type { CliConfig } from '../src/types.js';

const dirs: string[] = [];

function tempFile(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'mianyu-config-'));
  dirs.push(dir);
  const file = join(dir, 'config.json');
  writeFileSync(file, content);
  return file;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('buildConfig', () => {
  it('merges defaults, file, env and flags with flags winning', () => {
    const file = tempFile(JSON.stringify({
      site: 'https://file.example.com',
      mode: 'customer',
      username: 'file-user',
      apiKey: 'file-key',
    }));
    const config = buildConfig(
      { site: 'https://flag.example.com/' },
      { env: { MIANYU_SITE: 'https://env.example.com', MIANYU_USERNAME: 'env-user' }, filePath: file },
    );

    expect(config.site).toBe('https://flag.example.com');
    expect(config.username).toBe('env-user');
    expect(config.apiKey).toBe('file-key');
    expect(config.mode).toBe('customer');
    expect(config.timeoutMs).toBe(20000);
    expect(config.timeZone).toBe('Asia/Shanghai');
    expect(config.readOnly).toBe(false);
  });

  it('requires a site', () => {
    expect(() => buildConfig({}, { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') }))
      .toThrowError(/站点地址/);
  });

  it('requires customer credentials', () => {
    expect(() => buildConfig({ site: 'https://idc.example.com', mode: 'customer', username: 'u' }, { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') }))
      .toThrowError(/API 密钥/);
  });

  it('requires admin token', () => {
    expect(() => buildConfig({ site: 'https://idc.example.com', mode: 'admin' }, { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') }))
      .toThrowError(/管理员令牌/);
  });

  it('rejects unknown mode', () => {
    expect(() => buildConfig({ site: 'https://idc.example.com', mode: 'root' as never }, { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') }))
      .toThrowError(/模式/);
  });

  it('rejects invalid timezone', () => {
    expect(() => buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x', timeZone: 'Mars/Base' },
      { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') },
    )).toThrowError(/时区/);
  });

  it('clamps timeout', () => {
    const config = buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x', timeoutMs: 50 },
      { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') },
    );
    expect(config.timeoutMs).toBe(1000);
  });

  it('reports malformed config files', () => {
    const file = tempFile('{not-json');
    expect(() => buildConfig({}, { env: {}, filePath: file })).toThrowError(/配置文件解析失败/);
  });

  it('defaults the log file under the config directory', () => {
    const config = buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x' },
      { env: {}, filePath: join(tmpdir(), 'missing-mianyu-config.json') },
    );
    expect(config.logFile).toBe(join(homedir(), '.mianyu-mcp', 'mianyu-mcp.log'));
  });

  it('lets env override the log file', () => {
    const config = buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x' },
      { env: { MIANYU_LOG_FILE: 'D:/logs/mianyu.log' }, filePath: join(tmpdir(), 'missing-mianyu-config.json') },
    );
    expect(config.logFile).toBe('D:/logs/mianyu.log');
  });
});

describe('adminPath', () => {
  const missing = join(tmpdir(), 'missing-mianyu-config.json');

  it('defaults to /admin', () => {
    const config = buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x' },
      { env: {}, filePath: missing },
    );
    expect(config.adminPath).toBe('/admin');
  });

  it('normalizes MIANYU_ADMIN_PATH', () => {
    const config = buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x' },
      { env: { MIANYU_ADMIN_PATH: 'myadmin/' }, filePath: missing },
    );
    expect(config.adminPath).toBe('/myadmin');
  });

  it('rejects invalid admin paths', () => {
    expect(() => buildConfig(
      { site: 'https://idc.example.com', mode: 'admin', adminToken: 'mymcp_x', adminPath: '/ueb penlt' },
      { env: {}, filePath: missing },
    )).toThrowError(/后台目录/);
  });
});

describe('parseBool', () => {
  it('parses common truthy and falsy strings', () => {
    expect(parseBool('true')).toBe(true);
    expect(parseBool('1')).toBe(true);
    expect(parseBool('on')).toBe(true);
    expect(parseBool('false')).toBe(false);
    expect(parseBool('0')).toBe(false);
    expect(parseBool(undefined, true)).toBe(true);
  });
});

describe('isInsecureSite', () => {
  it('flags http sites and accepts https sites', () => {
    expect(isInsecureSite('http://idc.example.com')).toBe(true);
    expect(isInsecureSite('HTTP://IDC.example.com')).toBe(true);
    expect(isInsecureSite('https://idc.example.com')).toBe(false);
    expect(isInsecureSite('HTTPS://idc.example.com')).toBe(false);
  });
});

describe('saveConfigFile', () => {
  it('writes and reloads the same config', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mianyu-save-'));
    dirs.push(dir);
    const file = join(dir, 'nested', 'config.json');
    const config: CliConfig = {
      site: 'https://idc.example.com',
      mode: 'customer',
      username: 'alice',
      apiKey: 'secret',
      adminToken: '',
      timeoutMs: 20000,
      readOnly: false,
      timeZone: 'Asia/Shanghai',
      logFile: '',
    };
    saveConfigFile(config, file);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as CliConfig;
    expect(saved.site).toBe('https://idc.example.com');
    expect(saved.username).toBe('alice');
  });

  it.skipIf(process.platform === 'win32')('re-tightens permissions of an existing file to 0600', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mianyu-save-mode-'));
    dirs.push(dir);
    const file = join(dir, 'config.json');
    // 先以宽松权限创建，模拟旧版本/手动创建的 0644 配置
    writeFileSync(file, '{}', { mode: 0o644 });
    const config: CliConfig = {
      site: 'https://idc.example.com',
      mode: 'customer',
      username: 'alice',
      apiKey: 'secret',
      adminToken: '',
      timeoutMs: 20000,
      readOnly: false,
      timeZone: 'Asia/Shanghai',
      logFile: '',
    };
    saveConfigFile(config, file);
    // 重新 save 后权限应收紧为 0600（mode 仅对新建生效，需显式 chmod）
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });
});
