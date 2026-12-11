import { runDoctor } from './commands/doctor.js';
import { runInit } from './commands/init.js';
import { runServe } from './commands/serve.js';
import { VERSION } from './server.js';

export interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
  isUnknown: boolean;
}

const KNOWN = new Set(['serve', 'init', 'doctor', 'help', 'version']);

export function parseArgs(argv: string[]): ParsedArgs {
  const [first, ...rest] = argv;
  let command: string;
  if (!first) {
    command = 'help';
  } else if (first === '--version' || first === '-v') {
    command = 'version';
  } else if (first === '--help' || first === '-h') {
    command = 'help';
  } else {
    command = first;
  }

  const flags: Record<string, string | boolean> = {};
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (!arg.startsWith('--')) continue;
    const equalAt = arg.indexOf('=');
    if (equalAt > 2) {
      flags[arg.slice(2, equalAt)] = arg.slice(equalAt + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = rest[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      index += 1;
    } else {
      flags[key] = true;
    }
  }

  return { command, flags, isUnknown: !KNOWN.has(command) };
}

function printHelp(): void {
  console.log(`mianyu-mcp ${VERSION} — IDCSMART V10 MCP 服务器

用法:
  mianyu-mcp serve              以 stdio 启动 MCP（供 Cherry Studio / Claude / Cursor 等调用）
  mianyu-mcp init [选项]        生成配置并验证凭据
  mianyu-mcp doctor             检查 Node、配置、站点连通与认证
  mianyu-mcp --version          显示版本
  mianyu-mcp --help             显示帮助

init 选项:
  --site <url>                  站点地址，如 https://idc.example.com
  --mode <customer|admin>       接入模式
  --username <账号>             客户模式账号（邮箱或手机号）
  --api-key <密钥>              客户模式 API 密钥
  --admin-token <令牌>          管理员模式 MCP 接入令牌
  --admin-path <路径>           后台目录，默认 /admin（安装随机化时填写，如 /myadmin）
  --timezone <时区>             默认 Asia/Shanghai
  --readonly                    开启只读模式

环境变量:
  MIANYU_SITE / MIANYU_MODE / MIANYU_USERNAME / MIANYU_API_KEY / MIANYU_ADMIN_TOKEN / MIANYU_ADMIN_PATH
  MIANYU_TIMEOUT_MS / MIANYU_READONLY / MIANYU_TIMEZONE / MIANYU_LOG_FILE / MIANYU_MCP_CONFIG`);
}

function flagString(flags: Record<string, string | boolean>, key: string): string | undefined {
  const value = flags[key];
  return typeof value === 'string' ? value : undefined;
}

export async function main(argv: string[]): Promise<number> {
  const parsed = parseArgs(argv);

  switch (parsed.command) {
    case 'serve':
      await runServe();
      return 0;
    case 'init':
      return runInit({
        site: flagString(parsed.flags, 'site'),
        mode: flagString(parsed.flags, 'mode'),
        username: flagString(parsed.flags, 'username'),
        apiKey: flagString(parsed.flags, 'api-key'),
        adminToken: flagString(parsed.flags, 'admin-token'),
        adminPath: flagString(parsed.flags, 'admin-path'),
        timeZone: flagString(parsed.flags, 'timezone'),
        readOnly: parsed.flags.readonly === true ? true : undefined,
      });
    case 'doctor':
      return runDoctor();
    case 'version':
      console.log(VERSION);
      return 0;
    case 'help':
      printHelp();
      return 0;
    default:
      console.error(`未知命令：${parsed.command}`);
      printHelp();
      return 1;
  }
}
