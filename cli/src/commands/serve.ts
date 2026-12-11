import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createRuntime } from '../auth/factory.js';
import { buildConfig, isInsecureSite } from '../config.js';
import { Logger } from '../logger.js';
import { ModuleProbe } from '../module-probe.js';
import { createMcpServer } from '../server.js';
import { buildTools } from '../tools/registry.js';
import type { ToolContext } from '../types.js';

export async function runServe(): Promise<void> {
  const config = buildConfig();
  const logger = new Logger({
    level: process.env.MIANYU_DEBUG === '1' ? 'debug' : 'info',
    file: config.logFile || undefined,
  });
  // 仅写 stderr 与日志文件，不污染 stdout 的 JSON-RPC 通道
  if (isInsecureSite(config.site)) {
    logger.warn('insecure_site', { site: config.site });
  }
  const runtime = createRuntime(config, logger);
  const probe = new ModuleProbe(runtime.http, logger);
  const context: ToolContext = { config, http: runtime.http, probe, logger };
  const server = createMcpServer(context, buildTools(config.mode, config.readOnly));
  const transport = new StdioServerTransport();

  await server.connect(transport);
  logger.info('mcp_serve_started', {
    mode: config.mode,
    readOnly: config.readOnly,
    site: config.site,
    tools: buildTools(config.mode, config.readOnly).length,
  });

  const shutdown = async (signal: string) => {
    logger.info('mcp_serve_stopping', { signal });
    await server.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
