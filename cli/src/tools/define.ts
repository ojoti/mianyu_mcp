import type { z } from 'zod';
import type { ToolContext } from '../types.js';

export interface ToolDefinition<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  readOnly: boolean;
  destructive: boolean;
  // Declared with method syntax so S stays bivariant across `ToolDefinition[]`
  // (property-typed handlers make TS measure S as invariant and reject
  // `ToolDefinition<ZodObject<...>>` -> `ToolDefinition<z.ZodTypeAny>`).
  handler(input: z.infer<S>, context: ToolContext): Promise<unknown>;
}

export function defineTool<S extends z.ZodTypeAny>(definition: ToolDefinition<S>): ToolDefinition<S> {
  return definition;
}

export interface ApiToolOptions<S extends z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: (input: z.infer<S>) => string;
  query?: (input: z.infer<S>) => Record<string, unknown>;
  body?: (input: z.infer<S>) => Record<string, unknown>;
  readOnly?: boolean;
  destructive?: boolean;
  raw?: boolean;
}

export function apiTool<S extends z.ZodTypeAny>(options: ApiToolOptions<S>): ToolDefinition<S> {
  const readOnly = options.readOnly ?? false;
  return defineTool({
    name: options.name,
    title: options.title,
    description: options.description,
    inputSchema: options.inputSchema,
    readOnly,
    destructive: options.destructive ?? !readOnly,
    handler: async (input, context) => context.http.request(
      options.method,
      options.path(input),
      {
        query: options.query?.(input),
        body: options.body?.(input),
        raw: options.raw,
      },
    ),
  });
}
