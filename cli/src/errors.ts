export interface MianyuErrorOptions {
  code?: string;
  hint?: string;
  status?: number;
}

export class MianyuError extends Error {
  readonly code: string;
  readonly hint?: string;
  readonly status?: number;

  constructor(message: string, options: MianyuErrorOptions = {}) {
    super(message);
    this.name = 'MianyuError';
    this.code = options.code ?? 'unknown';
    this.hint = options.hint;
    this.status = options.status;
  }
}

export function toUserMessage(error: unknown): string {
  if (error instanceof MianyuError) {
    return error.hint ? `${error.message}\n提示：${error.hint}` : error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
