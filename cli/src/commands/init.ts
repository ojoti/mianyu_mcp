import { createInterface } from 'node:readline/promises';
import { readFileSync } from 'node:fs';
import { createRuntime } from '../auth/factory.js';
import { buildConfig, defaultConfigPath, isInsecureSite, saveConfigFile } from '../config.js';
import { toUserMessage } from '../errors.js';
import { Logger } from '../logger.js';
import type { CliConfig, Mode } from '../types.js';

export interface InitOptions {
  site?: string;
  mode?: string;
  username?: string;
  apiKey?: string;
  adminToken?: string;
  adminPath?: string;
  timeZone?: string;
  readOnly?: boolean;
}

export function formatPrompt(question: string, fallback: string, secret = false): string {
  if (!fallback) return `${question}: `;
  return `${question}${secret ? ' [已保存，回车保留]' : ` [${fallback}]`}: `;
}

// 读取与写入必须使用同一路径：尊重 MIANYU_MCP_CONFIG，避免“读 A 写 B”。
export function configFilePath(): string {
  return process.env.MIANYU_MCP_CONFIG ?? defaultConfigPath();
}

function readExisting(): Partial<CliConfig> {
  const filePath = configFilePath();
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed as Partial<CliConfig> : {};
  } catch {
    return {};
  }
}

export async function runInit(options: InitOptions = {}): Promise<number> {
  const existing = readExisting();
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  try {
    const ask = async (question: string, fallback = ''): Promise<string> => {
      const answer = (await rl.question(formatPrompt(question, fallback))).trim();
      return answer || fallback;
    };
    const askSecret = async (question: string, fallback = ''): Promise<string> => {
      const answer = (await rl.question(formatPrompt(question, fallback, true))).trim();
      return answer || fallback;
    };

    const site = options.site ?? await ask('站点地址（如 https://idc.example.com）', String(existing.site ?? ''));
    const rawMode = options.mode ?? await ask('模式 customer（客户）/ admin（管理员）', String(existing.mode ?? 'customer'));
    const mode = rawMode === 'admin' ? 'admin' as Mode : 'customer' as Mode;

    let username = options.username ?? String(existing.username ?? '');
    let apiKey = options.apiKey ?? String(existing.apiKey ?? '');
    let adminToken = options.adminToken ?? String(existing.adminToken ?? '');
    let adminPath = options.adminPath ?? String(existing.adminPath ?? '');

    if (mode === 'customer') {
      username = options.username ?? await ask('客户账号（邮箱或手机号）', username);
      apiKey = options.apiKey ?? await askSecret('客户 API 密钥（输入内容会显示）', apiKey);
    } else {
      adminToken = options.adminToken ?? await askSecret('管理员 MCP 令牌（输入内容会显示）', adminToken);
      adminPath = options.adminPath ?? await ask('后台目录（安装时生成，如 /myadmin；默认 /admin）', adminPath);
    }

    const timeZone = options.timeZone ?? await ask('时区', String(existing.timeZone ?? 'Asia/Shanghai'));
    const readOnlyAnswer = options.readOnly !== undefined
      ? (options.readOnly ? 'y' : 'n')
      : await ask('只读模式（隐藏所有写操作）y/n', existing.readOnly ? 'y' : 'n');
    const readOnly = ['y', 'yes', '1', 'true'].includes(readOnlyAnswer.toLowerCase());

    const config = buildConfig({
      site,
      mode,
      username,
      apiKey,
      adminToken,
      adminPath,
      timeZone,
      readOnly,
    });
    if (isInsecureSite(config.site)) {
      console.warn('警告：站点使用 http://，凭据将以明文传输，建议使用 https://。');
    }
    // 与 readExisting 读取路径保持一致：尊重 MIANYU_MCP_CONFIG，避免读 A 写 B。
    const savedPath = saveConfigFile(config, configFilePath());
    console.log(`配置已保存：${savedPath}`);

    const runtime = createRuntime(config, new Logger({ level: 'error' }));
    if (config.mode === 'customer') {
      await runtime.customer!.getToken(true);
    } else {
      await runtime.admin!.getToken(true);
    }
    console.log('认证成功。下一步：mianyu-mcp serve');
    return 0;
  } catch (error) {
    console.error(toUserMessage(error));
    console.error('配置已保留，可修正后执行 mianyu-mcp doctor 或重新 init');
    return 1;
  } finally {
    rl.close();
  }
}
