import { z } from 'zod';

export const idSchema = z.coerce.number().int().positive();
export const pageSchema = z.coerce.number().int().min(1).default(1);
export const limitSchema = z.coerce.number().int().min(1).max(200).default(20);

export const HOST_STATUS_TEXT: Record<string, string> = {
  Unpaid: '未付款',
  Pending: '开通中',
  Active: '已开通',
  Suspended: '已暂停',
  Deleted: '已删除',
  Failed: '开通失败',
  Cancelled: '已取消',
  Grace: '宽限期',
  Keep: '保留期',
};

export function hostStatusText(status: unknown): string | undefined {
  if (typeof status !== 'string') return undefined;
  return HOST_STATUS_TEXT[status];
}

export function hostSummary(host: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...host };
  const text = hostStatusText(host.status);
  if (text) result.status_text = text;
  return result;
}

const POWER_STATUS_TEXT: Record<string, string> = {
  on: '运行中',
  off: '已关机',
  suspend: '已暂停',
  pending: '初始化中',
  operating: '操作中',
  fault: '故障',
};

export function powerStatusText(status: unknown): string | undefined {
  if (typeof status !== 'string') return undefined;
  return POWER_STATUS_TEXT[status];
}

export function trimUndefined(input: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) result[key] = value;
  }
  return result;
}
