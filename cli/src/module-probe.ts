import { MianyuError } from './errors.js';
import type { HttpLike, LoggerLike, ProbeLike } from './types.js';

export type ModuleName = 'mf_cloud' | 'mf_dcim';

const MODULES: ModuleName[] = ['mf_cloud', 'mf_dcim'];

export class ModuleProbe implements ProbeLike {
  private readonly http: HttpLike;
  private readonly logger?: LoggerLike;
  private readonly cache = new Map<number, ModuleName | null>();

  constructor(http: HttpLike, logger?: LoggerLike) {
    this.http = http;
    this.logger = logger;
  }

  async getModule(hostId: number): Promise<ModuleName | null> {
    if (this.cache.has(hostId)) {
      return this.cache.get(hostId) ?? null;
    }
    for (const module of MODULES) {
      try {
        await this.http.request('GET', `/console/v1/${module}/${hostId}/status`);
        this.cache.set(hostId, module);
        return module;
      } catch (error) {
        if (error instanceof MianyuError && (error.status === 401 || error.status === 403)) {
          throw error;
        }
        this.logger?.debug('module_probe_miss', { hostId, module });
      }
    }
    this.cache.set(hostId, null);
    return null;
  }

  clear(hostId?: number): void {
    if (hostId === undefined) {
      this.cache.clear();
      return;
    }
    this.cache.delete(hostId);
  }
}
