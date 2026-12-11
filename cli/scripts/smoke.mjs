import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

const mode = process.argv[2] ?? 'customer';
const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [entry, 'serve'],
  env: { ...process.env, MIANYU_MODE: mode },
});
const client = new Client({ name: 'mianyu-mcp-smoke', version: '1.0.0' });

await client.connect(transport);
const listed = await client.listTools();
console.log(`[smoke] mode=${mode} tools=${listed.tools.length}`);

const target = mode === 'customer' ? 'server_list' : 'admin_ticket_list';
const result = await client.callTool({
  name: target,
  arguments: { page: 1, limit: 5 },
});
const text = Array.isArray(result.content) && result.content[0]?.type === 'text'
  ? result.content[0].text
  : JSON.stringify(result);
console.log(`[smoke] ${target} -> ${text.slice(0, 500)}`);

await client.close();
