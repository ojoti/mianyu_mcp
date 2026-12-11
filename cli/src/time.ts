const TIME_KEYS = new Set([
  'create_time',
  'update_time',
  'expire_time',
  'last_exchange_time',
  'last_login_time',
  'last_reply_time',
  'last_action_time',
  'post_time',
  'due_time',
  'active_time',
  'suspend_time',
  'terminate_time',
  'paid_time',
  'pay_time',
  'start_time',
  'end_time',
  'next_due_time',
  'reg_time',
  'check_time',
  'login_time',
  'logout_time',
  'renew_time',
  'release_time',
  'finish_time',
  'freeze_time',
  'unfreeze_time',
]);

export function formatTime(seconds: number, timeZone: string): string {
  const date = new Date(seconds * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second}`;
}

function walk(value: unknown, timeZone: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, timeZone));
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(source)) {
      result[key] = walk(item, timeZone);
    }
    for (const key of TIME_KEYS) {
      const seconds = source[key];
      if (
        typeof seconds === 'number'
        && Number.isFinite(seconds)
        && seconds > 0
        && !(`${key}_text` in source)
      ) {
        result[`${key}_text`] = formatTime(seconds, timeZone);
      }
    }
    return result;
  }
  return value;
}

export function decorateTimes<T>(value: T, timeZone: string): T {
  return walk(value, timeZone) as T;
}
