import { z } from 'zod';
import { defineTool } from '../define.js';
import { idSchema, limitSchema, pageSchema, trimUndefined } from '../shared.js';
import type { ToolDefinition } from '../define.js';

export const customerAccountTools: ToolDefinition[] = [
  defineTool({
    name: 'profile_get',
    title: '账户资料',
    description: '查询当前客户账户资料与余额概览（只读）。',
    inputSchema: z.object({}),
    readOnly: true,
    destructive: false,
    handler: async (_input, context) => context.http.request('GET', '/console/v1/account'),
  }),
  defineTool({
    name: 'sshkey_list',
    title: 'SSH 密钥列表',
    description: '列出账户下保存的 SSH 公钥（只读）。',
    inputSchema: z.object({
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/ssh_key', {
      query: trimUndefined({ page: input.page, limit: input.limit }),
    }),
  }),
  defineTool({
    name: 'sshkey_create',
    title: '新增 SSH 密钥',
    description: '保存一条 SSH 公钥，用于重装系统时注入。',
    inputSchema: z.object({
      name: z.string().min(1).max(10).describe('密钥名称，最多 10 字符'),
      public_key: z.string().min(1).describe('公钥内容，如 ssh-ed25519 AAAA...'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request('POST', '/console/v1/ssh_key', {
      body: { name: input.name, public_key: input.public_key },
    }),
  }),
  defineTool({
    name: 'sshkey_delete',
    title: '删除 SSH 密钥',
    description: '删除账户下保存的 SSH 公钥。',
    inputSchema: z.object({ ssh_key_id: idSchema.describe('SSH 密钥 ID') }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request(
      'DELETE',
      `/console/v1/ssh_key/${input.ssh_key_id}`,
    ),
  }),
  defineTool({
    name: 'apikey_list',
    title: 'API 密钥列表',
    description: '列出账户的 API 密钥（只读，不显示完整密钥）。',
    inputSchema: z.object({
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/api', {
      query: trimUndefined({ page: input.page, limit: input.limit }),
    }),
  }),
  defineTool({
    name: 'subaccount_list',
    title: '子账户列表',
    description: '列出账户下的子账户（只读）。',
    inputSchema: z.object({
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/sub_account', {
      query: trimUndefined({ page: input.page, limit: input.limit }),
    }),
  }),
];
