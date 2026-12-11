import { createRuntime } from '../auth/factory.js';
import { buildConfig, defaultConfigPath, isInsecureSite } from '../config.js';
import { toUserMessage } from '../errors.js';
import { Logger } from '../logger.js';
import type { CliConfig } from '../types.js';

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
  warn?: boolean;
}

export async function runDoctor(): Promise<number> {
  const results: CheckResult[] = [];
  const add = (name: string, ok: boolean, detail: string) => {
    results.push({ name, ok, detail });
  };

  const major = Number(process.versions.node.split('.')[0]);
  add('Node.js 版本', major >= 20, `${process.versions.node}（要求 >= 20）`);

  let config: CliConfig | null = null;
  try {
    config = buildConfig();
    add('配置加载', true, `${config.site} · ${config.mode}${config.readOnly ? ' · 只读' : ''} · 配置文件 ${process.env.MIANYU_MCP_CONFIG ?? defaultConfigPath()}`);
    if (isInsecureSite(config.site)) {
      results.push({
        name: '站点加密',
        ok: true,
        warn: true,
        detail: '站点使用 http://，凭据将以明文传输，建议使用 https://',
      });
    }
  } catch (error) {
    add('配置加载', false, toUserMessage(error));
  }

  if (config) {
    try {
      const response = await fetch(`${config.site}/console/v1/common`, {
        signal: AbortSignal.timeout(10000),
      });
      const body = await response.text();
      const isJson = body.trim().startsWith('{');
      add('站点可达', response.ok && isJson, `HTTP ${response.status}${isJson ? '' : '（返回非 JSON，检查站点地址与伪静态）'}`);
    } catch (error) {
      add('站点可达', false, toUserMessage(error));
    }

    try {
      const runtime = createRuntime(config, new Logger({ level: 'error' }));
      if (config.mode === 'customer') {
        await runtime.customer!.getToken(true);
        await runtime.http.request('GET', '/console/v1/account');
      } else {
        const admin = runtime.admin!;
        await admin.getToken(true);
        await runtime.http.request('GET', '/admin/v1/ticket', { query: { limit: 1 } });
      }
      add('认证与接口访问', true, config.mode === 'customer'
        ? '客户 JWT + /console/v1/account 正常'
        : `管理员 JWT + ${config.adminPath || '/admin'}/v1/ticket 正常`);
    } catch (error) {
      add('认证与接口访问', false, toUserMessage(error));
    }
  }

  for (const result of results) {
    const tag = result.warn ? '[WARN]' : result.ok ? '[OK]  ' : '[FAIL]';
    console.log(`${tag} ${result.name}：${result.detail}`);
  }
  const ok = results.every((result) => result.ok);
  console.log(ok ? '诊断通过。' : '诊断未通过，请按提示修正。');
  return ok ? 0 : 1;
}
