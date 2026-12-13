import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  createMcpHandler,
  isLegacyRequest,
  WebStandardStreamableHTTPServerTransport,
  type AuthInfo,
  type McpRequestContext,
} from '@modelcontextprotocol/server';
import { appUrl, mcpEnabled } from '../env.js';
import { ADVERTISED_SCOPE, LIMITS, MCP_PATH, PROTECTED_RESOURCE_METADATA_URL, originAllowed } from './config.js';
import { mcpCredential, resolvePrincipal } from './principal.js';
import { buildMcpServer, type McpRequestState } from './server.js';

export { isInternalRequest, stripInternalMarker } from './call-api.js';
export { setOAuthBridge, type OAuthBridge } from './bridge.js';
export { MCP_PATH, MCP_URL } from './config.js';

/**
 * `/mcp`: the Model Context Protocol endpoint for AI assistants.
 *
 * - Stateless, POST only, JSON responses: 2026-07-28 requests through the
 *   SDK's per-request handler, 2025-era requests (`initialize`, then one
 *   request per call) through a fresh JSON-mode transport. Nothing is shared
 *   between requests, so any number of API replicas can serve it.
 * - Outside `/v1`: it authenticates itself (OAuth access token or API key) and
 *   each tool then reaches `/v1` in process with the real HTTP method, so the
 *   subscription guard, role checks and plan limits behave as in the dashboard.
 */

const CORS_ALLOWED_HEADERS = [
  'Content-Type', 'Authorization', 'X-Api-Key', 'Accept',
  'Mcp-Protocol-Version', 'Mcp-Method', 'Mcp-Name', 'Mcp-Session-Id', 'Last-Event-ID',
];

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0] ?? url;

/** `/mcp` and anything below it. */
export function isMcpPath(url: string): boolean {
  const path = pathOf(url);
  return path === MCP_PATH || path.startsWith(`${MCP_PATH}/`);
}

/**
 * CORS options for `/mcp`: browser clients from allowed origins only, without
 * credentials (bearer tokens are sent explicitly), and the headers an MCP
 * client must read exposed. No CORS at all on MCP paths while the endpoint is
 * switched off (`MCP_ENABLED=false`). Null for every other path.
 */
export function mcpCorsOptions(url: string) {
  if (!isMcpPath(url)) return null;
  if (!mcpEnabled) return { origin: false };
  if (pathOf(url) !== MCP_PATH) return null;
  return {
    origin: (origin: string | undefined, callback: (err: Error | null, allow: boolean) => void) =>
      callback(null, origin === undefined || originAllowed(origin)),
    methods: ['POST', 'OPTIONS'],
    allowedHeaders: CORS_ALLOWED_HEADERS,
    exposedHeaders: ['WWW-Authenticate', 'Mcp-Protocol-Version'],
    credentials: false,
    maxAge: 600,
  };
}

function jsonRpcError(code: number, message: string) {
  return { jsonrpc: '2.0', error: { code, message }, id: null };
}

/** `WWW-Authenticate` of a 401: where to discover the authorization server, and the scope upper bound. */
function wwwAuthenticate(invalidToken: boolean): string {
  const parts = [`resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`, `scope="${ADVERTISED_SCOPE}"`];
  if (invalidToken) parts.push('error="invalid_token"');
  return `Bearer ${parts.join(', ')}`;
}

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-length', 'upgrade', 'host']);

/** The Fastify request as the web-standard `Request` the SDK serves. */
function webRequest(request: FastifyRequest, signal: AbortSignal): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || HOP_BY_HOP.has(name)) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
  }
  return new Request(new URL(MCP_PATH, appUrl), {
    method: 'POST',
    headers,
    body: JSON.stringify(request.body ?? null),
    signal,
  });
}

function stateOf(ctx: Pick<McpRequestContext, 'authInfo'>): McpRequestState {
  const state = (ctx.authInfo?.extra as { hovod?: McpRequestState } | undefined)?.hovod;
  if (!state) throw new Error('MCP request reached the server without a principal');
  return state;
}

/** Every method, OPTIONS included. */
const ALL_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

/**
 * `MCP_ENABLED=false`: `/mcp` and the paths below it answer a JSON 404 for
 * every method (never the dashboard page, and no CORS headers).
 */
function registerSwitchedOff(app: FastifyInstance): void {
  const notFound = async (_request: FastifyRequest, reply: FastifyReply) => reply.code(404).send({ error: 'Not found' });
  app.route({ method: [...ALL_METHODS], url: MCP_PATH, handler: notFound });
  app.route({ method: [...ALL_METHODS], url: `${MCP_PATH}/*`, handler: notFound });
}

export async function mcpRoutes(app: FastifyInstance): Promise<void> {
  if (!mcpEnabled) {
    registerSwitchedOff(app);
    return;
  }

  const sdkLogger = {
    debug: (...args: unknown[]) => app.log.debug({ mcpSdk: args.map(String).join(' ') }),
    info: (...args: unknown[]) => app.log.debug({ mcpSdk: args.map(String).join(' ') }),
    warn: (...args: unknown[]) => app.log.warn({ mcpSdk: args.map(String).join(' ') }),
    error: (...args: unknown[]) => app.log.error({ mcpSdk: args.map(String).join(' ') }),
  };

  const factory = (ctx: McpRequestContext) => buildMcpServer(stateOf(ctx), ctx.era);

  // 2026-07-28 requests; 2025-era requests are routed to `serveLegacy` below.
  const modern = createMcpHandler(factory, {
    legacy: 'reject',
    responseMode: 'json',
    maxRequestBodySize: LIMITS.BODY_MAX_BYTES,
    logger: sdkLogger,
    onerror: (err) => app.log.debug({ err }, 'MCP request refused'),
  });

  /** One 2025-era request, served statelessly with a JSON response (proxies that buffer SSE are a common self-host problem). */
  async function serveLegacy(request: Request, parsedBody: unknown, authInfo: AuthInfo): Promise<Response> {
    const server = factory({ era: 'legacy', authInfo, requestInfo: request });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { parsedBody, authInfo });
    } finally {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    }
  }

  const limiter = (options: Parameters<typeof app.createRateLimit>[0]) => {
    const check = app.createRateLimit(options);
    return async (request: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
      let result;
      try {
        result = await check(request);
      } catch {
        return false; // never fail a request because the limiter store misbehaved
      }
      if (result.isAllowed || !result.isExceeded) return false;
      reply.header('retry-after', String(Math.max(1, Math.ceil((result.ttl ?? 60_000) / 1000))));
      await reply.code(429).send({ error: 'Too many requests — slow down and try again shortly' });
      return true;
    };
  };

  const connectionOf = new WeakMap<FastifyRequest, string>();
  // A rejected token is throttled hard; a request with no token is how every
  // assistant discovers sign-in, and hosted assistants share a few IPs.
  const authFailures = limiter({
    max: LIMITS.AUTH_FAILURES_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (request) => `mcp-authfail:${request.ip}`,
  });
  const discoveryProbes = limiter({
    max: LIMITS.DISCOVERY_PROBES_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (request) => `mcp-discovery:${request.ip}`,
  });
  const perConnection = limiter({
    max: LIMITS.REQUESTS_PER_CONNECTION_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (request) => `mcp-conn:${connectionOf.get(request) ?? request.ip}`,
  });

  // Errors of this scope answer in JSON-RPC terms; zod 4 validation is a bad request, never a 500.
  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: unknown }).statusCode;
    if (error instanceof z.ZodError) return reply.code(400).send(jsonRpcError(-32602, 'Invalid params'));
    if (status === 413) return reply.header('connection', 'close').code(413).send(jsonRpcError(-32600, 'Request body too large'));
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send(jsonRpcError(status === 415 || status === 400 ? -32700 : -32600, (error as Error).message || 'Bad request'));
    }
    request.log.error({ err: error }, 'MCP endpoint failed');
    return reply.code(500).send(jsonRpcError(-32603, 'Internal error'));
  });

  const methodNotAllowed = async (_request: FastifyRequest, reply: FastifyReply) =>
    reply.code(405).header('allow', 'POST').send(jsonRpcError(-32000, 'Method not allowed.'));
  app.route({ method: ['GET', 'PUT', 'PATCH', 'DELETE'], url: MCP_PATH, handler: methodNotAllowed });
  // Allowed origins get their preflight answered by the CORS hook; any other reaches this route.
  app.options(MCP_PATH, async (_request, reply) => reply.code(403).send(jsonRpcError(-32000, 'Origin not allowed')));

  app.post(MCP_PATH, { bodyLimit: LIMITS.BODY_MAX_BYTES }, async (request, reply) => {
    // Spec MUST: refuse browser origins that are not ours (DNS rebinding). Server-side clients send none.
    const origin = request.headers.origin;
    if (typeof origin === 'string' && !originAllowed(origin)) {
      return reply.code(403).send(jsonRpcError(-32000, 'Origin not allowed'));
    }

    const token = mcpCredential(request);
    const principal = token ? await resolvePrincipal(token) : null;
    if (!principal) {
      if (await (token ? authFailures : discoveryProbes)(request, reply)) return reply;
      reply.header('www-authenticate', wwwAuthenticate(!!token));
      return reply.code(401).send({
        error: token
          ? 'This connection is no longer valid — reconnect Hovod in your assistant'
          : 'Unauthorized — sign in to Hovod from your assistant, or send an API key as a Bearer token',
        code: token ? 'invalid_token' : 'unauthorized',
      });
    }
    connectionOf.set(request, principal.connectionId);
    if (await perConnection(request, reply)) return reply;

    const abort = new AbortController();
    reply.raw.once('close', () => {
      if (!reply.raw.writableFinished) abort.abort();
    });
    const state: McpRequestState = { app, principal, remoteAddress: request.ip, log: request.log, signal: abort.signal };
    const authInfo: AuthInfo = {
      token: principal.connectionId,
      clientId: principal.clientName,
      scopes: [principal.access],
      extra: { hovod: state },
    };
    const webReq = webRequest(request, abort.signal);
    const response = (await isLegacyRequest(webReq, request.body))
      ? await serveLegacy(webReq, request.body, authInfo)
      : await modern.fetch(webReq, { parsedBody: request.body, authInfo });

    reply.code(response.status);
    response.headers.forEach((value, name) => {
      if (!HOP_BY_HOP.has(name)) reply.header(name, value);
    });
    return reply.send(await response.text());
  });

  app.addHook('onClose', async () => {
    await modern.close();
  });
}
