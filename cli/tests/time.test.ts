import { describe, expect, it } from 'vitest';
import { decorateTimes, formatTime } from '../src/time.js';

describe('formatTime', () => {
  it('formats epoch seconds in the configured timezone', () => {
    expect(formatTime(1700000000, 'Asia/Shanghai')).toBe('2023-11-15 06:13:20');
    expect(formatTime(1700000000, 'UTC')).toBe('2023-11-14 22:13:20');
  });
});

describe('decorateTimes', () => {
  it('adds text fields recursively without touching existing text fields', () => {
    const input = {
      create_time: 1700000000,
      expire_time: 0,
      name: 'host',
      create_time_text: 'keep-me',
      hosts: [{ due_time: 1700000000 }],
    };
    const output = decorateTimes(input, 'Asia/Shanghai') as Record<string, unknown>;

    expect(output.create_time_text).toBe('keep-me');
    expect(output.expire_time_text).toBeUndefined();
    expect((output.hosts as Array<Record<string, unknown>>)[0].due_time_text).toBe('2023-11-15 06:13:20');
  });
});
