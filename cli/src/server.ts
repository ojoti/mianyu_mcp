import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { z } from 'zod';
import { toUserMessage } from './errors.js';
import { decorateTimes } from './time.js';
import type { ToolContext } from './types.js';
import type { ToolDefinition } from './tools/define.js';

export const VERSION = '1.0.0';

export function createMcpServer(context: ToolContext, tools: ToolDefinition[]): McpServer {
  const server = new McpServer({ name: 'mianyu-mcp', version: VERSION });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          readOnlyHint: tool.readOnly,
          destructiveHint: tool.destructive,
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const data = await tool.handler(args as z.infer<typeof tool.inputSchema>, context);
          const decorated = decorateTimes(data, context.config.timeZone);
          const text = typeof decorated === 'string'
            ? decorated
            : JSON.stringify(decorated, null, 2);
          return { content: [{ type: 'text' as const, text }] };
        } catch (error) {
          const message = toUserMessage(error);
          context.logger.warn('tool_failed', { tool: tool.name, message });
          return {
            content: [{ type: 'text' as const, text: `错误：${message}` }],
            isError: true,
          };
        }
      },
    );
  }

  return server;
}
