import { customerServerTools } from './customer/servers.js';
import { customerBillingTools } from './customer/billing.js';
import { customerTicketTools } from './customer/tickets.js';
import { customerAccountTools } from './customer/account.js';
import { adminTicketTools } from './admin/tickets.js';
import { adminCsQueryTools } from './admin/cs-query.js';
import type { ToolDefinition } from './define.js';
import type { Mode } from '../types.js';

function ensureUnique(tools: ToolDefinition[]): void {
  const seen = new Set<string>();
  for (const tool of tools) {
    if (seen.has(tool.name)) {
      throw new Error(`duplicate tool name: ${tool.name}`);
    }
    seen.add(tool.name);
  }
}

export function buildTools(mode: Mode, readOnly: boolean): ToolDefinition[] {
  const all = mode === 'customer'
    ? [...customerServerTools, ...customerBillingTools, ...customerTicketTools, ...customerAccountTools]
    : [...adminTicketTools, ...adminCsQueryTools];
  ensureUnique(all);
  return readOnly ? all.filter((tool) => tool.readOnly) : all;
}
