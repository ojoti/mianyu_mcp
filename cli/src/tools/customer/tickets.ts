import { z } from 'zod';
import { defineTool } from '../define.js';
import { idSchema, limitSchema, pageSchema, trimUndefined } from '../shared.js';
import type { ToolDefinition } from '../define.js';

const replyContent = z.string().min(1).max(3000).describe('回复内容，最多 3000 字符');

export const customerTicketTools: ToolDefinition[] = [
  defineTool({
    name: 'ticket_list',
    title: '工单列表',
    description: '列出当前客户的工单，可按关键词、状态 ID 数组、工单类型、关联实例筛选。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('标题或工单号关键词'),
      status: z.array(z.number().int().positive()).optional().describe('工单状态 ID 数组'),
      ticket_type_id: idSchema.optional(),
      host_id: idSchema.optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/ticket', {
      query: trimUndefined({
        keywords: input.keywords,
        status: input.status,
        ticket_type_id: input.ticket_type_id,
        host_id: input.host_id,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
  defineTool({
    name: 'ticket_get',
    title: '工单详情',
    description: '读取工单内容、状态与完整沟通记录（含管理员回复）。',
    inputSchema: z.object({ ticket_id: idSchema.describe('工单 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/console/v1/ticket/${input.ticket_id}`,
    ),
  }),
  defineTool({
    name: 'ticket_create',
    title: '提交工单',
    description: '创建工单。未提供 ticket_type_id 时返回可用工单类型列表，选择后重试。',
    inputSchema: z.object({
      title: z.string().min(1).max(255).describe('工单标题'),
      ticket_type_id: idSchema.optional().describe('工单类型 ID，可由本工具预检返回'),
      host_ids: z.array(z.number().int().positive()).optional().describe('关联实例 ID 数组'),
      content: z.string().max(3000).optional().describe('问题描述'),
      attachment: z.array(z.string()).optional().describe('附件 save_name 数组，需先通过站点上传'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      if (!input.ticket_type_id) {
        const types = await context.http.request('GET', '/console/v1/ticket/type');
        return { need_ticket_type: true, types, hint: '请选择工单类型 ID 后重新提交。' };
      }
      return context.http.request('POST', '/console/v1/ticket', {
        body: trimUndefined({
          title: input.title,
          ticket_type_id: input.ticket_type_id,
          host_ids: input.host_ids,
          content: input.content,
          attachment: input.attachment,
        }),
      });
    },
  }),
  defineTool({
    name: 'ticket_reply',
    title: '回复工单',
    description: '以客户身份回复工单，内容不超过 3000 字符；可引用某条回复。',
    inputSchema: z.object({
      ticket_id: idSchema.describe('工单 ID'),
      content: replyContent,
      attachment: z.array(z.string()).optional(),
      quote_reply_id: idSchema.optional().describe('引用的回复 ID，默认不引用'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request(
      'POST',
      `/console/v1/ticket/${input.ticket_id}/reply`,
      { body: trimUndefined({ content: input.content, attachment: input.attachment, quote_reply_id: input.quote_reply_id }) },
    ),
  }),
  defineTool({
    name: 'ticket_close',
    title: '关闭工单',
    description: '关闭指定工单。',
    inputSchema: z.object({ ticket_id: idSchema.describe('工单 ID') }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request(
      'PUT',
      `/console/v1/ticket/${input.ticket_id}/close`,
    ),
  }),
  defineTool({
    name: 'help_search',
    title: '帮助中心搜索',
    description: '按标题关键词搜索帮助文档。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('标题关键词'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/help', {
      query: trimUndefined({ keywords: input.keywords, page: input.page, limit: input.limit }),
    }),
  }),
  defineTool({
    name: 'announcement_list',
    title: '公告列表',
    description: '列出站点公告，可按分类与标题关键词筛选。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('标题关键词'),
      announcement_type_id: idSchema.optional().describe('公告分类 ID'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/announcement', {
      query: trimUndefined({
        keywords: input.keywords,
        addon_idcsmart_announcement_type_id: input.announcement_type_id,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
];
