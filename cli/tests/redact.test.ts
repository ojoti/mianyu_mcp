import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { redactString, redactUrl, redactValue } from '../src/redact.js';
import { createLogger } from '../src/logger.js';

describe('redactString', () => {
  it('hides JWTs, MCP tokens and bearer headers', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.signaturepart';
    const token = 'mymcp_0123456789abcdef0123456789abcdef01234567';
    const input = `Authorization: Bearer ${jwt} token=${token}`;
    const output = redactString(input);
    expect(output).not.toContain(jwt);
    expect(output).not.toContain(token);
    expect(output).toContain('[REDACTED_JWT]');
    expect(output).toContain('[REDACTED_TOKEN]');
  });
});

describe('redactValue', () => {
  it('redacts sensitive keys recursively', () => {
    const result = redactValue({
      apiKey: 'secret-a',
      nested: { password: 'secret-b', note: 'ok' },
      list: [{ admin_token: 'secret-c' }],
      token_prefix: 'mymcp_012345',
    }) as Record<string, unknown>;

    expect(result.apiKey).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).password).toBe('[REDACTED]');
    expect((result.nested as Record<string, unknown>).note).toBe('ok');
    expect(((result.list as unknown[])[0] as Record<string, unknown>).admin_token).toBe('[REDACTED]');
    expect(result.token_prefix).toBe('mymcp_012345');
  });
});

describe('redactUrl', () => {
  it('redacts sensitive query parameters', () => {
    const output = redactUrl('https://idc.example.com/api?token=abc123&page=2');
    expect(output).not.toContain('abc123');
    expect(output).toContain('page=2');
  });
});

describe('logger', () => {
  it('writes one JSON line and redacts metadata', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const logger = createLogger({ level: 'info', stderr: stream });
    logger.info('exchange', { token: 'mymcp_0123456789abcdef0123456789abcdef01234567' });

    expect(chunks).toHaveLength(1);
    const record = JSON.parse(chunks[0]) as Record<string, unknown>;
    expect(record.level).toBe('info');
    expect(record.message).toBe('exchange');
    expect(JSON.stringify(record)).not.toContain('0123456789abcdef');
    expect((record.meta as Record<string, unknown>).token).toBe('[REDACTED]');
  });

  it('filters lower levels', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const logger = createLogger({ level: 'warn', stderr: stream });
    logger.debug('hidden');
    logger.info('hidden-too');
    logger.warn('shown');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('"shown"');
  });
});

describe('redaction hardening', () => {
  it('redacts camelCase sensitive keys', () => {
    const result = redactValue({
      adminToken: 'secret-admin',
      accessToken: 'secret-access',
    }) as Record<string, unknown>;

    expect(result.adminToken).toBe('[REDACTED]');
    expect(result.accessToken).toBe('[REDACTED]');
  });

  it('redacts query parameters when the URL is not absolute', () => {
    const output = redactUrl('/api?token=RELATIVE-SECRET&page=2');
    expect(output).not.toContain('RELATIVE-SECRET');
    expect(output).toContain('page=2');
  });

  it('does not throw when metadata cannot be serialized', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const logger = createLogger({ level: 'info', stderr: stream });
    expect(() => logger.info('x', { n: 10n })).not.toThrow();
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain('[UNSERIALIZABLE]');
  });
});
