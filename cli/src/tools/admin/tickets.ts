import { z } from 'zod';
import { defineTool } from '../define.js';
import { idSchema, limitSchema, pageSchema, trimUndefined } from '../shared.js';
import { MianyuError } from '../../errors.js';
import type { ToolDefinition } from '../define.js';

const replyContent = z.string().min(1).max(3000).describe('内容，最多 3000 字符');

export const adminTicketTools: ToolDefinition[] = [
  defineTool({
    name: 'admin_ticket_list',
    title: '管理员工单列表',
    description: '按关键词、状态、类型、客户、跟进人筛选工单。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('标题或工单号关键词'),
      status: z.array(z.number().int().positive()).optional().describe('状态 ID 数组'),
      ticket_type_id: idSchema.optional(),
      client_id: idSchema.optional(),
      admin_id: idSchema.optional().describe('跟进管理员 ID'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/ticket', {
      query: trimUndefined({
        keywords: input.keywords,
        status: input.status,
        ticket_type_id: input.ticket_type_id,
        client_id: input.client_id,
        admin_id: input.admin_id,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
  defineTool({
    name: 'admin_ticket_get',
    title: '管理员工单详情',
    description: '读取工单详情与完整沟通记录。',
    inputSchema: z.object({ ticket_id: idSchema.describe('工单 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/ticket/${input.ticket_id}`,
    ),
  }),
  defineTool({
    name: 'admin_ticket_context',
    title: '工单聚合上下文',
    description: '一次返回工单、客户、实例、订单、余额流水、历史工单与登录日志，并可按上限裁剪条数，适合回复前研判。',
    inputSchema: z.object({
      ticket_id: idSchema.describe('工单 ID'),
      ticket_reply_limit: z.coerce.number().int().positive().max(50).optional(),
      order_limit: z.coerce.number().int().positive().max(50).optional(),
      host_limit: z.coerce.number().int().positive().max(50).optional(),
      credit_limit: z.coerce.number().int().positive().max(50).optional(),
      ticket_limit: z.coerce.number().int().positive().max(50).optional(),
      log_limit: z.coerce.number().int().positive().max(50).optional(),
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/mianyu_mcp/ticket/${input.ticket_id}/context`,
      {
        query: trimUndefined({
          ticket_reply_limit: input.ticket_reply_limit,
          order_limit: input.order_limit,
          host_limit: input.host_limit,
          credit_limit: input.credit_limit,
          ticket_limit: input.ticket_limit,
          log_limit: input.log_limit,
        }),
      },
    ),
  }),
  defineTool({
    name: 'admin_ticket_reply',
    title: '管理员回复工单',
    description: '以管理员身份回复工单，内容客户可见并触发通知。内部信息请改用 admin_ticket_note。',
    inputSchema: z.object({
      ticket_id: idSchema.describe('工单 ID'),
      content: replyContent,
      attachment: z.array(z.string()).optional(),
      quote_reply_id: idSchema.optional(),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request(
      'POST',
      `/admin/v1/ticket/${input.ticket_id}/reply`,
      { body: trimUndefined({ content: input.content, attachment: input.attachment, quote_reply_id: input.quote_reply_id }) },
    ),
  }),
  defineTool({
    name: 'admin_ticket_note',
    title: '新增工单备注',
    description: '写入内部备注，仅管理员可见，不会通知客户。',
    inputSchema: z.object({
      ticket_id: idSchema.describe('工单 ID'),
      content: z.string().min(1).max(3000).describe('备注内容'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => context.http.request(
      'POST',
      `/admin/v1/ticket/${input.ticket_id}/notes`,
      { body: { content: input.content } },
    ),
  }),
  defineTool({
    name: 'admin_ticket_handle',
    title: '接收/解决/改状态',
    description: '接收工单（receive）、标记已解决（resolved）或改为指定状态（status，需 status_id，可通过 admin_ticket_types 获取状态 ID，含关闭）。',
    inputSchema: z.object({
      ticket_id: idSchema.describe('工单 ID'),
      action: z.enum(['receive', 'resolved', 'status']).describe('操作类型'),
      status_id: idSchema.optional().describe('action=status 时必填'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      if (input.action === 'status') {
        if (!input.status_id) {
          throw new MianyuError('action=status 时 status_id 必填', {
            code: 'param_error',
            hint: '可先调用 admin_ticket_types 获取状态 ID',
          });
        }
        return context.http.request(
          'PUT',
          `/admin/v1/ticket/${input.ticket_id}/status`,
          { body: { status: input.status_id } },
        );
      }
      return context.http.request(
        'PUT',
        `/admin/v1/ticket/${input.ticket_id}/${input.action}`,
      );
    },
  }),
  defineTool({
    name: 'admin_ticket_types',
    title: '工单类型与状态字典',
    description: '返回全部工单类型与状态字典，用于筛选或指引客户提交。',
    inputSchema: z.object({}),
    readOnly: true,
    destructive: false,
    handler: async (_input, context) => {
      const [types, statuses, departments] = await Promise.all([
        context.http.request('GET', '/admin/v1/ticket/type'),
        context.http.request('GET', '/admin/v1/ticket/status'),
        context.http.request('GET', '/admin/v1/ticket/department'),
      ]);
      return { types, statuses, departments };
    },
  }),
  defineTool({
    name: 'admin_prereply_list',
    title: '预设回复列表',
    description: '列出管理端预设回复，可作为回复素材。',
    inputSchema: z.object({
      keywords: z.string().optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/ticket/prereply', {
      query: trimUndefined({ keywords: input.keywords, page: input.page, limit: input.limit }),
    }),
  }),
];
