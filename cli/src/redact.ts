const SENSITIVE_KEYS = new Set(
  [
    'token',
    'api_key',
    'apikey',
    'api-key',
    'password',
    'passwd',
    'secret',
    'authorization',
    'jwt',
    'admin_token',
    'access_token',
    'refresh_token',
  ].map((key) => key.toLowerCase().replace(/[_-]/g, '')),
);

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(key.toLowerCase().replace(/[_-]/g, ''));
}

const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._-]+/gi;
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g;
const MCP_TOKEN_PATTERN = /mymcp_[a-f0-9]{40}/g;

export function redactString(input: string): string {
  return input
    .replace(JWT_PATTERN, '[REDACTED_JWT]')
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(MCP_TOKEN_PATTERN, '[REDACTED_TOKEN]');
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = isSensitiveKey(key)
        ? '[REDACTED]'
        : redactValue(item, depth + 1);
    }
    return result;
  }
  return value;
}

export function redactUrl(input: string): string {
  try {
    const url = new URL(input);
    for (const key of Array.from(url.searchParams.keys())) {
      if (isSensitiveKey(key)) {
        url.searchParams.set(key, '[REDACTED]');
      }
    }
    return url.toString();
  } catch {
    return redactString(input).replace(
      /((?:token|api[_-]?key|password|passwd|secret|authorization|jwt|access[_-]?token|refresh[_-]?token|admin[_-]?token)=)[^&#\s]*/gi,
      '$1[REDACTED]',
    );
  }
}
