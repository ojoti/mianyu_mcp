import { z } from 'zod';
import { defineTool } from '../define.js';
import { idSchema, limitSchema, pageSchema, trimUndefined } from '../shared.js';
import type { ToolDefinition } from '../define.js';

export const adminCsQueryTools: ToolDefinition[] = [
  defineTool({
    name: 'admin_client_get',
    title: '客户详情',
    description: '按客户 ID 读取资料、余额与状态。',
    inputSchema: z.object({ client_id: idSchema.describe('客户 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/client/${input.client_id}`,
    ),
  }),
  defineTool({
    name: 'admin_client_orders',
    title: '客户订单列表',
    description: '列出客户订单，可按关键词、状态、类型筛选。',
    inputSchema: z.object({
      client_id: idSchema.describe('客户 ID'),
      keywords: z.string().optional(),
      status: z.string().optional().describe('订单状态'),
      type: z.string().optional().describe('new/renew/upgrade/artificial'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/order', {
      query: trimUndefined({
        client_id: input.client_id,
        keywords: input.keywords,
        status: input.status,
        type: input.type,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
  defineTool({
    name: 'admin_order_get',
    title: '订单详情',
    description: '按订单 ID 读取明细、支付与退款信息。',
    inputSchema: z.object({ order_id: idSchema.describe('订单 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/order/${input.order_id}`,
    ),
  }),
  defineTool({
    name: 'admin_client_hosts',
    title: '客户实例列表',
    description: '列出客户名下实例，可按关键词与状态筛选。',
    inputSchema: z.object({
      client_id: idSchema.describe('客户 ID'),
      keywords: z.string().optional(),
      status: z.string().optional().describe('实例状态，如 Active/Suspended'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/host', {
      query: trimUndefined({
        client_id: input.client_id,
        keywords: input.keywords,
        status: input.status,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
  defineTool({
    name: 'admin_host_get',
    title: '实例详情',
    description: '按实例 ID 读取配置、到期与状态。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/host/${input.host_id}`,
    ),
  }),
  defineTool({
    name: 'admin_client_credits',
    title: '客户余额流水',
    description: '查询客户余额变更记录，可按类型、关键词、时间范围、订单筛选。',
    inputSchema: z.object({
      client_id: idSchema.describe('客户 ID'),
      keywords: z.string().optional().describe('记录 ID 或备注'),
      type: z.string().optional().describe('Artificial/Recharge/Applied/Refund/Withdraw/Freeze/Unfreeze 等'),
      start_time: z.coerce.number().int().optional().describe('开始时间戳（秒）'),
      end_time: z.coerce.number().int().optional().describe('结束时间戳（秒）'),
      order_id: idSchema.optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/admin/v1/client/${input.client_id}/credit`,
      {
        query: trimUndefined({
          keywords: input.keywords,
          type: input.type,
          start_time: input.start_time,
          end_time: input.end_time,
          order_id: input.order_id,
          page: input.page,
          limit: input.limit,
        }),
      },
    ),
  }),
  defineTool({
    name: 'admin_search',
    title: '全局搜索',
    description: '按姓名/公司/邮箱/手机号/备注/商品名/产品 ID 搜索客户、商品与实例。',
    inputSchema: z.object({ keywords: z.string().min(1).describe('搜索关键词') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/global_search', {
      query: { keywords: input.keywords },
    }),
  }),
  defineTool({
    name: 'admin_help_search',
    title: '帮助中心搜索（管理端）',
    description: '按标题关键词搜索帮助文档，用于回复工单时引用。',
    inputSchema: z.object({
      keywords: z.string().optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/admin/v1/help', {
      query: trimUndefined({ keywords: input.keywords, page: input.page, limit: input.limit }),
    }),
  }),
];
