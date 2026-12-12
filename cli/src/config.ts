import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { MianyuError } from './errors.js';
import type { CliConfig, Mode } from './types.js';

export interface ConfigSources {
  env?: NodeJS.ProcessEnv;
  filePath?: string;
  fileExists?: (path: string) => boolean;
  readFile?: (path: string) => string;
}

const DEFAULTS: CliConfig = {
  site: '',
  mode: 'customer',
  username: '',
  apiKey: '',
  adminToken: '',
  adminPath: '/admin',
  timeoutMs: 20000,
  readOnly: false,
  timeZone: 'Asia/Shanghai',
  logFile: '',
};

export function defaultConfigPath(): string {
  return join(homedir(), '.mianyu-mcp', 'config.json');
}

function clean<T extends object>(value: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) out[key] = item;
  }
  return out as Partial<T>;
}

export function parseBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off', ''].includes(normalized)) return false;
  }
  return fallback;
}

export function isInsecureSite(site: string): boolean {
  return /^http:\/\//i.test(String(site ?? '').trim());
}

export function normalizeAdminPath(value: string): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '/') return '/admin';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  const trimmed = withLeading.replace(/\/+$/, '') || '/admin';
  if (!/^(\/[A-Za-z0-9_\-]+)+$/.test(trimmed)) {
    throw new MianyuError(`后台目录格式无效：${trimmed}`, {
      code: 'config_invalid_admin_path',
      hint: '填写安装时生成的后台目录，如 /admin 或 /myadmin',
    });
  }
  return trimmed;
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function buildConfig(overrides: Partial<CliConfig> = {}, sources: ConfigSources = {}): CliConfig {
  const env = sources.env ?? process.env;
  const filePath = sources.filePath ?? env.MIANYU_MCP_CONFIG ?? defaultConfigPath();
  const fileExists = sources.fileExists ?? existsSync;
  const readFile = sources.readFile ?? ((path: string) => readFileSync(path, 'utf8'));

  let fileConfig: Partial<CliConfig> = {};
  if (fileExists(filePath)) {
    try {
      const parsed: unknown = JSON.parse(readFile(filePath));
      if (parsed && typeof parsed === 'object') {
        fileConfig = parsed as Partial<CliConfig>;
      }
    } catch {
      throw new MianyuError(`配置文件解析失败：${filePath}`, {
        code: 'config_invalid',
        hint: '请删除该文件后重新执行 mianyu-mcp init',
      });
    }
  }

  const envConfig: Partial<CliConfig> = {
    site: env.MIANYU_SITE,
    mode: env.MIANYU_MODE as Mode | undefined,
    username: env.MIANYU_USERNAME,
    apiKey: env.MIANYU_API_KEY,
    adminToken: env.MIANYU_ADMIN_TOKEN,
    adminPath: env.MIANYU_ADMIN_PATH,
    timeoutMs: env.MIANYU_TIMEOUT_MS ? Number(env.MIANYU_TIMEOUT_MS) : undefined,
    readOnly: env.MIANYU_READONLY !== undefined ? parseBool(env.MIANYU_READONLY) : undefined,
    timeZone: env.MIANYU_TIMEZONE,
    logFile: env.MIANYU_LOG_FILE,
  };

  const merged: CliConfig = {
    ...DEFAULTS,
    ...clean(fileConfig),
    ...clean(envConfig),
    ...clean(overrides),
  };

  merged.site = String(merged.site ?? '').trim().replace(/\/+$/, '');
  if (!merged.site) {
    merged.site = '';
  }

  if (!merged.site) {
    throw new MianyuError('缺少站点地址', {
      code: 'config_missing_site',
      hint: '设置 MIANYU_SITE 或执行 mianyu-mcp init',
    });
  }
  if (!/^https?:\/\//i.test(merged.site)) {
    throw new MianyuError('站点地址必须以 http:// 或 https:// 开头', {
      code: 'config_invalid_site',
      hint: `当前值：${merged.site}`,
    });
  }

  if (merged.mode !== 'customer' && merged.mode !== 'admin') {
    throw new MianyuError('模式必须是 customer 或 admin', {
      code: 'config_invalid_mode',
      hint: `当前值：${String(merged.mode)}`,
    });
  }

  merged.username = String(merged.username ?? '').trim();
  merged.apiKey = String(merged.apiKey ?? '').trim();
  merged.adminToken = String(merged.adminToken ?? '').trim();
  merged.adminPath = normalizeAdminPath(String(merged.adminPath ?? '/admin'));

  if (merged.mode === 'customer' && !merged.apiKey) {
    throw new MianyuError('缺少客户 API 密钥', {
      code: 'config_missing_api_key',
      hint: '在客户中心「API 密钥」创建后执行 mianyu-mcp init',
    });
  }
  if (merged.mode === 'admin' && !merged.adminToken) {
    throw new MianyuError('缺少管理员令牌', {
      code: 'config_missing_admin_token',
      hint: '在站点后台「MCP 接入 → 接入令牌」创建后执行 mianyu-mcp init',
    });
  }

  const timeout = Number(merged.timeoutMs);
  merged.timeoutMs = Number.isFinite(timeout)
    ? Math.min(120000, Math.max(1000, Math.trunc(timeout)))
    : DEFAULTS.timeoutMs;

  merged.readOnly = parseBool(merged.readOnly);
  merged.timeZone = String(merged.timeZone || DEFAULTS.timeZone);
  if (!isValidTimeZone(merged.timeZone)) {
    throw new MianyuError(`无效时区：${merged.timeZone}`, {
      code: 'config_invalid_timezone',
      hint: '例如 Asia/Shanghai、UTC',
    });
  }
  merged.logFile = String(merged.logFile ?? '').trim();
  if (!merged.logFile) {
    merged.logFile = join(homedir(), '.mianyu-mcp', 'mianyu-mcp.log');
  }

  return merged;
}

export function saveConfigFile(config: CliConfig, filePath: string = defaultConfigPath()): string {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  // mode 仅对新建文件生效；已存在文件需显式收紧权限，避免重新 init/升级后
  // config.json 退化为 0644，导致 API Key/管理员令牌被同机其他用户读取。
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Windows 或某些文件系统不支持 chmod，忽略（写文件本身已成功）。
  }
  return filePath;
}
