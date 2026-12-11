import { describe, expect, it, vi } from 'vitest';
import { ModuleProbe } from '../src/module-probe.js';
import { MianyuError } from '../src/errors.js';
import type { HttpLike, RequestOptions } from '../src/types.js';

class ProbeHttp implements HttpLike {
  calls: string[] = [];
  constructor(private readonly failures: number = 0) {}

  async request<T>(_method: string, path: string, _options?: RequestOptions): Promise<T> {
    this.calls.push(path);
    if (this.calls.length <= this.failures) {
      throw new MianyuError('not found', { status: 404 });
    }
    return {} as T;
  }
}

describe('ModuleProbe', () => {
  it('falls back from mf_cloud to mf_dcim and caches the result', async () => {
    const http = new ProbeHttp(1);
    const probe = new ModuleProbe(http, { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() });

    expect(await probe.getModule(7)).toBe('mf_dcim');
    expect(await probe.getModule(7)).toBe('mf_dcim');
    expect(http.calls).toEqual([
      '/console/v1/mf_cloud/7/status',
      '/console/v1/mf_dcim/7/status',
    ]);
  });

  it('propagates authentication failures', async () => {
    const http: HttpLike = {
      request: async () => {
        throw new MianyuError('unauthorized', { status: 401 });
      },
    };
    const probe = new ModuleProbe(http);
    await expect(probe.getModule(1)).rejects.toThrowError(/unauthorized/);
  });

  it('returns null when no module answers', async () => {
    const http = new ProbeHttp(99);
    const probe = new ModuleProbe(http);
    expect(await probe.getModule(2)).toBeNull();
  });
});
