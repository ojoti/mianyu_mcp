import { z } from 'zod';
import { defineTool } from '../define.js';
import { idSchema, limitSchema, pageSchema, trimUndefined } from '../shared.js';
import { MianyuError } from '../../errors.js';
import type { ToolDefinition } from '../define.js';

function extractPayUrl(html: string): string | undefined {
  const assigned = html.match(/location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/i);
  if (assigned && /^https?:\/\//i.test(assigned[1])) return assigned[1];
  const form = html.match(/<form[^>]+action=["']([^"']+)["']/i);
  if (form && /^https?:\/\//i.test(form[1])) return form[1];
  const url = html.match(/https?:\/\/[^\s"'<>]+/);
  return url ? url[0] : undefined;
}

const PAY_HINT = '把链接发给客户在浏览器完成支付；本工具不代付、不使用余额、不提交退款或提现。';

export const customerBillingTools: ToolDefinition[] = [
  defineTool({
    name: 'balance_get',
    title: '账户余额',
    description: '查询账户余额、货币符号与冻结金额记录。',
    inputSchema: z.object({}),
    readOnly: true,
    destructive: false,
    handler: async (_input, context) => {
      const [account, frozen] = await Promise.all([
        context.http.request('GET', '/console/v1/account'),
        context.http.request('GET', '/console/v1/account/credit/freeze'),
      ]);
      return { account, frozen };
    },
  }),
  defineTool({
    name: 'bill_list',
    title: '账单/订单列表',
    description: '列出当前客户的订单，可按关键词、类型（新购/续费/升降级/人工）与支付状态筛选。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('订单 ID 关键词'),
      type: z.enum(['new', 'renew', 'upgrade', 'artificial']).optional(),
      status: z.enum(['Unpaid', 'Paid']).optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request('GET', '/console/v1/order', {
      query: trimUndefined({
        keywords: input.keywords,
        type: input.type,
        status: input.status,
        page: input.page,
        limit: input.limit,
      }),
    }),
  }),
  defineTool({
    name: 'bill_get',
    title: '账单详情',
    description: '查询单个订单的明细与支付状态。',
    inputSchema: z.object({ order_id: idSchema.describe('订单 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/console/v1/order/${input.order_id}`,
    ),
  }),
  defineTool({
    name: 'bill_pay_link',
    title: '获取支付链接',
    description: `为未支付订单生成网关支付链接/HTML。${PAY_HINT} 不传 gateway 时返回可用网关列表。`,
    inputSchema: z.object({
      order_id: idSchema.describe('订单 ID'),
      gateway: z.string().optional().describe('支付网关标识，例如 WxPay；不支持 credit（余额支付）'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      if (!input.gateway) {
        const gateways = await context.http.request('GET', '/console/v1/gateway');
        return {
          need_gateway: true,
          gateways,
          hint: '请从返回列表选择 gateway 后重试；支付必须由客户在浏览器完成。',
        };
      }
      if (input.gateway.trim().toLowerCase() === 'credit') {
        throw new MianyuError('不支持 gateway=credit（余额支付）', {
          code: 'param_error',
          hint: '请选择在线支付网关；订单支付需由客户在浏览器完成，本工具不代扣余额。',
        });
      }
      const body = await context.http.request<Record<string, unknown>>(
        'POST',
        '/console/v1/pay',
        { raw: true, body: { id: input.order_id, gateway: input.gateway } },
      );
      const data = (body.data ?? {}) as Record<string, unknown>;
      const html = typeof data.html === 'string' ? data.html : '';
      const paid = body.code === 'Paid';
      return {
        order_id: input.order_id,
        gateway: input.gateway,
        code: body.code,
        msg: body.msg,
        ...(paid ? { paid: true } : {}),
        html,
        pay_url: html ? extractPayUrl(html) : undefined,
        hint: paid ? '订单已直接完成支付（无需在线支付链接）。' : PAY_HINT,
      };
    },
  }),
  defineTool({
    name: 'transaction_list',
    title: '余额流水/消费记录',
    description: '查询余额变更流水（source=credit）或消费记录（source=consume）。',
    inputSchema: z.object({
      source: z.enum(['credit', 'consume']).default('credit'),
      keywords: z.string().optional(),
      type: z.string().optional().describe('按 source 取值：credit=Artificial/Recharge/Applied/Refund/Withdraw/DeveloperWithdraw；consume=new/renew/upgrade/artificial'),
      order_id: idSchema.optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const query = trimUndefined({
        keywords: input.keywords,
        type: input.type,
        order_id: input.order_id,
        page: input.page,
        limit: input.limit,
      });
      const CREDIT_TYPES = ['Artificial', 'Recharge', 'Applied', 'Refund', 'Withdraw', 'DeveloperWithdraw'];
      const CONSUME_TYPES = ['new', 'renew', 'upgrade', 'artificial'];
      if (input.type) {
        const allowed = input.source === 'consume' ? CONSUME_TYPES : CREDIT_TYPES;
        if (!allowed.includes(input.type)) {
          throw new MianyuError(`type=${input.type} 不适用于 source=${input.source}`, {
            code: 'param_error',
            hint: `可选值：${allowed.join('/')}`,
          });
        }
      }
      const path = input.source === 'consume' ? '/console/v1/transaction' : '/console/v1/credit';
      return { source: input.source, ...await context.http.request<Record<string, unknown>>('GET', path, { query }) };
    },
  }),
  defineTool({
    name: 'renew_quote',
    title: '续费报价',
    description: '查询实例可续费周期与价格（只读，不生成订单）。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => context.http.request(
      'GET',
      `/console/v1/host/${input.host_id}/renew`,
    ),
  }),
  defineTool({
    name: 'renew_create',
    title: '生成续费订单',
    description: '为实例创建续费订单（不会自动付款）。billing_cycle 必须取自 renew_quote 返回的周期。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      billing_cycle: z.string().min(1).describe('续费周期，取自 renew_quote'),
      customfield: z.record(z.unknown()).optional().describe('自定义参数，如优惠码 {"promo_code":["xxx"]}'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const data = await context.http.request(
        'POST',
        `/console/v1/host/${input.host_id}/renew`,
        { body: trimUndefined({ billing_cycle: input.billing_cycle, customfield: input.customfield }) },
      );
      return { order: data, hint: '订单生成后可用 bill_pay_link 获取支付链接。' };
    },
  }),
  defineTool({
    name: 'recharge_create',
    title: '生成充值订单',
    description: `创建账户充值订单（不会自动付款）。不传 gateway 时返回可用网关列表。${PAY_HINT}`,
    inputSchema: z.object({
      amount: z.coerce.number().positive().describe('充值金额'),
      gateway: z.string().optional().describe('支付网关标识'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      if (!input.gateway) {
        const gateways = await context.http.request('GET', '/console/v1/gateway');
        return {
          need_gateway: true,
          gateways,
          hint: '请选择 gateway 后重试。',
        };
      }
      const body = await context.http.request<Record<string, unknown>>(
        'POST',
        '/console/v1/recharge',
        { raw: true, body: { amount: input.amount, gateway: input.gateway } },
      );
      const data = (body.data ?? {}) as Record<string, unknown>;
      return {
        order_id: data.id,
        msg: body.msg,
        data,
        hint: PAY_HINT,
      };
    },
  }),
  defineTool({
    name: 'refund_info',
    title: '退款进度与可退信息',
    description: '查询实例最近一次退款申请进度与账户待处理退款金额。只读，不提交退款。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const [pending, hostRefund] = await Promise.all([
        context.http.request('GET', '/console/v1/refund/pending/amount'),
        context.http.request('GET', `/console/v1/refund/host/${input.host_id}/refund`),
      ]);
      return {
        host_id: input.host_id,
        pending_amount: pending,
        host_refund: hostRefund,
      };
    },
  }),
];
