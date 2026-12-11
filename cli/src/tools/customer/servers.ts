import { z } from 'zod';
import { MianyuError } from '../../errors.js';
import { defineTool } from '../define.js';
import {
  hostSummary,
  idSchema,
  limitSchema,
  pageSchema,
  powerStatusText,
  trimUndefined,
} from '../shared.js';
import type { ToolContext } from '../../types.js';
import type { ToolDefinition } from '../define.js';

async function requireModule(context: ToolContext, hostId: number) {
  const module = await context.probe.getModule(hostId);
  if (!module) {
    throw new MianyuError(`实例 ${hostId} 不存在或模块暂不支持`, {
      code: 'module_unsupported',
      hint: 'v1 支持 mf_cloud 与 mf_dcim；idcsmart_common 模块不纳入 v1',
    });
  }
  return module;
}

function withData(module: string, data: unknown): Record<string, unknown> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return { module, ...(data as Record<string, unknown>) };
  }
  return { module, data };
}

export const customerServerTools: ToolDefinition[] = [
  defineTool({
    name: 'server_list',
    title: '我的实例列表',
    description: '列出当前客户名下的服务器实例（关键词、业务状态、分页）。模块类型由后续状态/电源工具自动识别。',
    inputSchema: z.object({
      keywords: z.string().optional().describe('搜索产品 ID、名称或 IP'),
      status: z.string().optional().describe('业务状态：Unpaid/Pending/Active/Suspended/Deleted'),
      tab: z.enum(['using', 'expiring', 'overdue', 'deleted']).optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const data = await context.http.request<Record<string, unknown>>('GET', '/console/v1/host', {
        query: trimUndefined({
          keywords: input.keywords,
          status: input.status,
          tab: input.tab,
          page: input.page,
          limit: input.limit,
        }),
      });
      const list = Array.isArray(data.list)
        ? data.list.map((item) => hostSummary(item as Record<string, unknown>))
        : [];
      return { ...data, list };
    },
  }),
  defineTool({
    name: 'server_get',
    title: '实例详情',
    description: '获取单个实例的详情与自定义字段，包含商品、状态、到期时间等。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const data = await context.http.request<Record<string, unknown>>(
        'GET',
        `/console/v1/host/${input.host_id}`,
      );
      if (data.host && typeof data.host === 'object') {
        data.host = hostSummary(data.host as Record<string, unknown>);
      }
      return data;
    },
  }),
  defineTool({
    name: 'server_status',
    title: '实例实时状态',
    description: '读取实例实时电源/运行状态，自动识别 mf_cloud 或 mf_dcim 模块。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const data = await context.http.request<Record<string, unknown>>(
        'GET',
        `/console/v1/${module}/${input.host_id}/status`,
      );
      return { module, ...data, status_text: powerStatusText(data.status) };
    },
  }),
  defineTool({
    name: 'server_power',
    title: '实例电源操作',
    description: '开机/关机/重启/硬关机/硬重启。将立即改变实例运行状态；mf_dcim 不支持硬关机与硬重启。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      action: z.enum(['on', 'off', 'reboot', 'hard_off', 'hard_reboot']),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      if (module === 'mf_dcim' && (input.action === 'hard_off' || input.action === 'hard_reboot')) {
        throw new MianyuError(`mf_dcim 实例不支持 ${input.action}`, {
          code: 'module_action_unsupported',
          hint: '请改用 off 或 reboot',
        });
      }
      const data = await context.http.request(
        'POST',
        `/console/v1/${module}/${input.host_id}/${input.action}`,
      );
      return { module, action: input.action, result: data };
    },
  }),
  defineTool({
    name: 'server_traffic',
    title: '实例流量与带宽',
    description: '查询实例流量/带宽用量与限额。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const data = await context.http.request(
        'GET',
        `/console/v1/${module}/${input.host_id}/flow`,
        { query: { page: input.page, limit: input.limit } },
      );
      return withData(module, data);
    },
  }),
  defineTool({
    name: 'server_vnc',
    title: '获取 VNC 会话',
    description: '生成实例 VNC 临时链接与密码，链接约 30 分钟过期。AI 无法代理画面，需在浏览器中打开；仅返回凭据。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const data = await context.http.request(
        'POST',
        `/console/v1/${module}/${input.host_id}/vnc`,
      );
      return withData(module, data);
    },
  }),
  defineTool({
    name: 'server_images',
    title: '可重装镜像列表',
    description: '列出实例可用的重装系统镜像。先读取实例详情获取 product_id，再按模块查询镜像。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const detail = await context.http.request<Record<string, unknown>>(
        'GET',
        `/console/v1/host/${input.host_id}`,
      );
      const host = (detail.host ?? {}) as Record<string, unknown>;
      const productId = Number(host.product_id ?? 0);
      if (!productId) {
        throw new MianyuError('实例详情缺少 product_id，无法查询镜像', {
          code: 'missing_product_id',
          hint: '请确认该实例由 mf_cloud/mf_dcim 商品开通',
        });
      }
      const data = await context.http.request(
        'GET',
        `/console/v1/product/${productId}/${module}/image`,
      );
      return { ...withData(module, data), product_id: productId };
    },
  }),
  defineTool({
    name: 'server_reinstall',
    title: '重装系统',
    description: '重装实例操作系统（port 端口必填）。将清空系统盘（format_data_disk 可同时格式化数据盘，仅 mf_cloud；part_type 控制 mf_dcim 分区模式），请先确认客户已备份；操作不可撤销。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      image_id: idSchema.describe('镜像 ID（先用 server_images 获取）'),
      password: z.string().min(1).optional().describe('新系统密码，与 ssh_key_id 二选一（mf_dcim 必填）'),
      ssh_key_id: idSchema.optional().describe('SSH 密钥 ID，与 password 二选一（mf_cloud）'),
      port: z.coerce.number().int().min(1).max(65535).describe('SSH/RDP 端口（必填；Linux 通常 22，Windows 通常 3389）'),
      part_type: z.union([z.literal(0), z.literal(1)]).optional().describe('mf_dcim 分区模式：0=全盘格式化，1=仅第一分区（默认 0）；mf_cloud 忽略'),
      format_data_disk: z.union([z.boolean(), z.coerce.number().int()]).optional().describe('是否同时格式化数据盘'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      if (module === 'mf_dcim') {
        if (!input.password) {
          throw new MianyuError('mf_dcim 重装需要 password（不支持 ssh_key_id）', {
            code: 'param_error',
            hint: '请提供系统密码',
          });
        }
      } else if (!input.password && !input.ssh_key_id) {
        throw new MianyuError('重装需要提供 password 或 ssh_key_id', {
          code: 'param_error',
          hint: '建议同时提示客户先备份数据',
        });
      }
      const formatDataDisk = input.format_data_disk === undefined
        ? undefined
        : (input.format_data_disk ? 1 : 0);
      const data = await context.http.request(
        'POST',
        `/console/v1/${module}/${input.host_id}/reinstall`,
        {
          body: trimUndefined({
            image_id: input.image_id,
            password: input.password,
            ssh_key_id: input.ssh_key_id,
            port: input.port,
            ...(module === 'mf_dcim' ? { part_type: input.part_type ?? 0 } : {}),
            format_data_disk: formatDataDisk,
          }),
        },
      );
      return { module, result: data };
    },
  }),
  defineTool({
    name: 'server_reset_password',
    title: '重置服务器密码',
    description: '重置实例系统密码。将立即生效，请通过安全渠道告知客户。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      password: z.string().min(1).describe('新密码'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const data = await context.http.request(
        'POST',
        `/console/v1/${module}/${input.host_id}/reset_password`,
        { body: { password: input.password } },
      );
      return { module, result: data };
    },
  }),
  defineTool({
    name: 'server_rescue',
    title: '救援模式',
    description: '进入或退出实例救援模式。进入需要系统类型与临时密码；退出后恢复原系统。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      action: z.enum(['enter', 'exit']),
      type: z.union([z.literal(1), z.literal(2)]).optional().describe('1=Windows，2=Linux，进入时必填'),
      password: z.string().min(1).optional().describe('救援模式临时密码，进入时必填'),
    }),
    readOnly: false,
    destructive: true,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      if (input.action === 'exit') {
        const data = await context.http.request(
          'POST',
          `/console/v1/${module}/${input.host_id}/rescue/exit`,
        );
        return { module, action: 'exit', result: data };
      }
      if (!input.type || !input.password) {
        throw new MianyuError('进入救援模式需要 type 与 password', {
          code: 'param_error',
          hint: 'type：1=Windows，2=Linux',
        });
      }
      const data = await context.http.request(
        'POST',
        `/console/v1/${module}/${input.host_id}/rescue`,
        { body: { type: input.type, password: input.password } },
      );
      return { module, action: 'enter', result: data };
    },
  }),
  defineTool({
    name: 'server_connection',
    title: 'SSH/RDP 连接信息',
    description: '读取实例远程连接信息（IP、端口、用户名）与已分配 IP。',
    inputSchema: z.object({ host_id: idSchema.describe('实例 ID') }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const [remoteInfo, ips] = await Promise.all([
        context.http.request('GET', `/console/v1/${module}/${input.host_id}/remote_info`),
        context.http.request('GET', `/console/v1/host/${input.host_id}/ip`),
      ]);
      return { module, remote_info: remoteInfo, ips };
    },
  }),
  defineTool({
    name: 'server_logs',
    title: '实例操作日志',
    description: '查询实例的操作/模块日志。',
    inputSchema: z.object({
      host_id: idSchema.describe('实例 ID'),
      keywords: z.string().optional(),
      page: pageSchema,
      limit: limitSchema,
    }),
    readOnly: true,
    destructive: false,
    handler: async (input, context) => {
      const module = await requireModule(context, input.host_id);
      const data = await context.http.request(
        'GET',
        `/console/v1/${module}/${input.host_id}/log`,
        {
          query: trimUndefined({
            keywords: input.keywords,
            page: input.page,
            limit: input.limit,
          }),
        },
      );
      return withData(module, data);
    },
  }),
];
