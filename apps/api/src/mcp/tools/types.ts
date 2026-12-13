import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import type { ServerContext } from '@modelcontextprotocol/server';
import type { AccessLevel } from '../bridge.js';
import type { ApiCallOptions } from '../call-api.js';
import type { McpPrincipal } from '../principal.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What a tool handler gets besides its arguments. */
export interface ToolContext {
  principal: McpPrincipal;
  era: 'legacy' | 'modern';
  app: FastifyInstance;
  /** In-process REST call as the principal (see `callApi`). */
  api: <T = unknown>(method: HttpMethod, path: string, options?: ApiCallOptions) => Promise<T>;
  /** True when this server serves a REST route (features of later versions answer "not available"). */
  hasRoute: (method: HttpMethod, url: string) => boolean;
  mcp: ServerContext;
}

/** What a tool hands back: structured data (the organization is added for it) and a short text summary. */
export interface ToolOutcome<T> {
  data: T;
  text: string;
  /** What a write acted on, for the connection's activity log. */
  target?: { id?: string | null; title?: string | null };
  /** The organization to name in the result when it is not the one the call started in (switch). */
  organization?: { id: string; name: string };
}

export interface ToolAnnotationHints {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface ToolDef<I extends z.ZodRawShape, O extends z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  /** Level the tool needs: read (View only), write (View and edit) or admin (Full control). */
  access: AccessLevel;
  annotations: ToolAnnotationHints;
  input: I;
  /** Output shape without `organization`, which every result carries. */
  output: O;
  /** Hidden from API keys: its routes need a signed-in user. */
  userOnly?: boolean;
  /** Further visibility rule (role). */
  visible?: (principal: McpPrincipal) => boolean;
  /**
   * High-impact action: returns the summary the user must confirm, or null
   * when this call needs no confirmation (e.g. demoting rather than promoting).
   */
  confirm?: (args: z.infer<z.ZodObject<I>>, ctx: ToolContext) => Promise<string | null>;
  /** What a write acts on, known before it runs (recorded when it fails). */
  target?: (args: z.infer<z.ZodObject<I>>) => { id?: string | null; title?: string | null };
  run: (args: z.infer<z.ZodObject<I>>, ctx: ToolContext) => Promise<ToolOutcome<z.infer<z.ZodObject<O>>>>;
}

/** A tool definition with its types erased, as the server registers it. */
export interface AnyToolDef {
  name: string;
  title: string;
  description: string;
  access: AccessLevel;
  annotations: ToolAnnotationHints;
  input: z.ZodRawShape;
  output: z.ZodRawShape;
  userOnly?: boolean;
  visible?: (principal: McpPrincipal) => boolean;
  confirm?: (args: Record<string, unknown>, ctx: ToolContext) => Promise<string | null>;
  target?: (args: Record<string, unknown>) => { id?: string | null; title?: string | null };
  run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolOutcome<Record<string, unknown>>>;
}

/** Define a tool with its argument and result types inferred from its schemas. */
export function defineTool<I extends z.ZodRawShape, O extends z.ZodRawShape>(def: ToolDef<I, O>): AnyToolDef {
  return def as unknown as AnyToolDef;
}
