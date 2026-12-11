import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { redactValue } from './redact.js';
import type { LoggerLike } from './types.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface LoggerOptions {
  level?: LogLevel;
  file?: string;
  stderr?: NodeJS.WritableStream;
  now?: () => Date;
}

export class Logger implements LoggerLike {
  private readonly level: LogLevel;
  private readonly file?: string;
  private readonly stderr: NodeJS.WritableStream;
  private readonly now: () => Date;

  constructor(options: LoggerOptions = {}) {
    this.level = options.level ?? 'info';
    this.file = options.file;
    this.stderr = options.stderr ?? process.stderr;
    this.now = options.now ?? (() => new Date());
    if (this.file) {
      try {
        mkdirSync(dirname(this.file), { recursive: true });
      } catch {
        // 日志目录不可写时退化为仅 stderr
      }
    }
  }

  debug(message: string, meta?: unknown): void {
    this.write('debug', message, meta);
  }

  info(message: string, meta?: unknown): void {
    this.write('info', message, meta);
  }

  warn(message: string, meta?: unknown): void {
    this.write('warn', message, meta);
  }

  error(message: string, meta?: unknown): void {
    this.write('error', message, meta);
  }

  private write(level: LogLevel, message: string, meta?: unknown): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.level]) return;
    const record: Record<string, unknown> = {
      time: this.now().toISOString(),
      level,
      message,
    };
    if (meta !== undefined) record.meta = redactValue(meta);
    let line: string;
    try {
      line = `${JSON.stringify(record)}\n`;
    } catch {
      line = `${JSON.stringify({ time: record.time, level, message, meta: '[UNSERIALIZABLE]' })}\n`;
    }
    this.stderr.write(line);
    if (this.file) {
      try {
        appendFileSync(this.file, line);
      } catch {
        // 写文件失败不中断 MCP 会话
      }
    }
  }
}

export function createLogger(options: LoggerOptions = {}): Logger {
  return new Logger(options);
}
