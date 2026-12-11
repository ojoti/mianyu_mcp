import { HttpClient } from '../http.js';
import type { HttpDependencies } from '../http.js';
import { AdminAuth } from './admin.js';
import { CustomerAuth } from './customer.js';
import type { CliConfig, LoggerLike } from '../types.js';

export interface Runtime {
  http: HttpClient;
  customer?: CustomerAuth;
  admin?: AdminAuth;
}

export function createRuntime(
  config: CliConfig,
  logger: LoggerLike,
  dependencies: HttpDependencies = {},
): Runtime {
  const http = new HttpClient(config, logger, dependencies);
  const customer = config.mode === 'customer' ? new CustomerAuth(config, http) : undefined;
  const admin = config.mode === 'admin' ? new AdminAuth(config, http) : undefined;

  http.setProviders({
    customer: customer ? (force?: boolean) => customer.getToken(force) : undefined,
    admin: admin ? (force?: boolean) => admin.getToken(force) : undefined,
  });

  return { http, customer, admin };
}
