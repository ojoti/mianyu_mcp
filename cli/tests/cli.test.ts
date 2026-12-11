import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli.js';
import { formatPrompt } from '../src/commands/init.js';

describe('parseArgs', () => {
  it('defaults to help with no arguments', () => {
    expect(parseArgs([]).command).toBe('help');
  });

  it('parses the serve subcommand', () => {
    expect(parseArgs(['serve']).command).toBe('serve');
  });

  it('parses init flags in both forms', () => {
    const parsed = parseArgs([
      'init',
      '--site',
      'https://idc.example.com',
      '--mode=customer',
      '--readonly',
    ]);
    expect(parsed.command).toBe('init');
    expect(parsed.flags).toEqual({
      site: 'https://idc.example.com',
      mode: 'customer',
      readonly: true,
    });
  });

  it('maps version shortcuts', () => {
    expect(parseArgs(['--version']).command).toBe('version');
    expect(parseArgs(['-v']).command).toBe('version');
    expect(parseArgs(['-h']).command).toBe('help');
  });

  it('treats unknown commands as help with error exit', () => {
    const parsed = parseArgs(['frobnicate']);
    expect(parsed.command).toBe('frobnicate');
    expect(parsed.isUnknown).toBe(true);
  });
});

describe('init prompt formatting', () => {
  it('never shows the saved secret in prompt fallback', () => {
    const prompt = formatPrompt('客户 API 密钥（输入内容会显示）', 'SECRETKEY123', true);
    expect(prompt).not.toContain('SECRETKEY123');
    expect(prompt).toContain('已保存，回车保留');
  });

  it('shows non-secret fallback values', () => {
    expect(formatPrompt('站点地址', 'https://idc.example.com')).toBe('站点地址 [https://idc.example.com]: ');
  });
});
