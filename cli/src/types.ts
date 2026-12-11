export type Mode = 'customer' | 'admin';

export interface CliConfig {
  site: string;
  mode: Mode;
  username: string;
  apiKey: string;
  adminToken: string;
  /** 后台目录，安装时可随机化；仅影响 /admin/* 路径前缀 */
  adminPath?: string;
  timeoutMs: number;
  readOnly: boolean;
  timeZone: string;
  logFile: string;
}

export interface RequestOptions {
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  auth?: 'none' | 'default';
  raw?: boolean;
}

export interface HttpLike {
  request<T = unknown>(method: string, path: string, options?: RequestOptions): Promise<T>;
}

export interface ProbeLike {
  getModule(hostId: number): Promise<'mf_cloud' | 'mf_dcim' | null>;
}

export interface LoggerLike {
  debug(message: string, meta?: unknown): void;
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
}

export interface ToolContext {
  config: CliConfig;
  http: HttpLike;
  probe: ProbeLike;
  logger: LoggerLike;
}

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}
