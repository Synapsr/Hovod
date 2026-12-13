import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Socket } from 'node:net';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { env } from '../env.js';
import { signJwt } from '../services/cloud.js';
import { ACCESS, accessAtLeast, type AccessLevel } from './bridge.js';
import { LIMITS } from './config.js';
import type { McpPrincipal } from './principal.js';

/**
 * `callApi()` is the only way a tool reaches Hovod: an in-process REST request
 * through `app.inject()`, so every route check (credential, membership, role,
 * subscription, plan limits, validation, webhooks) runs exactly as it does for
 * the dashboard.
 */

/* ─── Internal marker ─────────────────────────────────────── */

/**
 * Header carried by every in-process call. Its value is random per process and
 * never leaves it, so only `callApi()` can set it. The `/v1` per-IP limiter
 * skips these calls (assistant traffic arrives from a few vendor IPs and must
 * not share one bucket); the per-organization limiter still counts them.
 */
export const INTERNAL_HEADER = 'x-hovod-internal';
const INTERNAL_MARKER = randomBytes(32).toString('base64url');

/** Fixed-length digest, so any given value compares in constant time without a length check. */
const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();
const INTERNAL_DIGEST = digest(INTERNAL_MARKER);

/** A request that came in over a socket, as opposed to `app.inject()` in this process. */
function fromNetwork(request: FastifyRequest): boolean {
  return request.raw?.socket instanceof Socket;
}

/**
 * Remove the internal header from requests that came over the network, so
 * outside callers can never present it. Registered as the first `onRequest`
 * hook of the API.
 */
export function stripInternalMarker(request: FastifyRequest): void {
  if (request.raw?.headers && INTERNAL_HEADER in request.raw.headers && fromNetwork(request)) {
    delete request.raw.headers[INTERNAL_HEADER];
  }
}

/**
 * True for a request made by `callApi()` in this process. Anything else (no
 * header, a repeated header, a malformed or wrong value, a network request)
 * is treated as an ordinary request; this never throws.
 */
export function isInternalRequest(request: FastifyRequest): boolean {
  try {
    if (fromNetwork(request)) return false;
    const value = request.headers[INTERNAL_HEADER];
    if (typeof value !== 'string' || value.length === 0 || value.length > 256) return false;
    return timingSafeEqual(digest(value), INTERNAL_DIGEST);
  } catch {
    return false;
  }
}

/* ─── Errors ──────────────────────────────────────────────── */

/** A REST answer outside 2xx (or a call the guard refused), as a tool sees it. */
export class ApiCallError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly retryAfterSec?: number,
    /** The REST path, for hints ("which video"). */
    readonly path?: string,
  ) {
    super(message);
    this.name = 'ApiCallError';
  }
}

/** Machine codes the guard itself answers with (403). */
export const GUARD_CODE = {
  /** The connection's level is below what the call needs. */
  ACCESS: 'insufficient_access',
  /** Not reachable through assistants at all. */
  NOT_ALLOWED: 'not_allowed',
} as const;

/* ─── Central scope guard ─────────────────────────────────── */

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface Rule {
  methods: Method[];
  pattern: RegExp;
  /** Validates the JSON body of the call, when the route accepts more than tools may send. */
  body?: (body: unknown) => boolean;
}

const SEG = '[^/]+';
const rx = (source: string) => new RegExp(`^${source}$`);

/**
 * The REST routes assistants may reach. Anything else (sign-in and account
 * routes, billing, invitations acceptance, OAuth consent, exports, API-key
 * creation, organization creation, webhook settings) is refused whatever the
 * connection's level.
 */
const RULES: Rule[] = [
  { methods: ['GET'], pattern: rx('/v1/config') },
  { methods: ['GET', 'POST'], pattern: rx('/v1/assets') },
  { methods: ['GET', 'PATCH', 'DELETE'], pattern: rx(`/v1/assets/${SEG}`) },
  { methods: ['GET'], pattern: rx(`/v1/assets/${SEG}/(?:playback|download|transcript|chapters|analytics)`) },
  { methods: ['POST'], pattern: rx(`/v1/assets/${SEG}/(?:upload-url|upload-complete|import|process)`) },
  { methods: ['PATCH'], pattern: rx(`/v1/assets/${SEG}/(?:transcript|chapters)`) },
  { methods: ['PUT', 'DELETE'], pattern: rx(`/v1/assets/${SEG}/thumbnail`) },
  { methods: ['DELETE'], pattern: rx(`/v1/assets/${SEG}/comments/${SEG}`) },
  { methods: ['GET'], pattern: rx('/v1/analytics/overview') },
  { methods: ['GET'], pattern: rx(`/v1/playback/${SEG}(?:/comments)?`) },
  { methods: ['GET', 'PATCH'], pattern: rx('/v1/settings') },
  { methods: ['PUT', 'DELETE'], pattern: rx('/v1/settings/logo') },
  { methods: ['GET'], pattern: rx('/v1/orgs') },
  { methods: ['GET'], pattern: rx(`/v1/orgs/${SEG}(?:/(?:usage|members|invitations|api-keys))?`) },
  // Renaming only: a webhook URL would redirect every event to a third party.
  {
    methods: ['PATCH'],
    pattern: rx(`/v1/orgs/${SEG}`),
    body: (body) => !!body && typeof body === 'object' && !Array.isArray(body)
      && Object.keys(body).length > 0 && Object.keys(body).every((key) => key === 'name'),
  },
  { methods: ['POST'], pattern: rx(`/v1/orgs/${SEG}/members/invite`) },
  { methods: ['PATCH', 'DELETE'], pattern: rx(`/v1/orgs/${SEG}/members/${SEG}`) },
  { methods: ['DELETE'], pattern: rx(`/v1/orgs/${SEG}/(?:invitations|api-keys)/${SEG}`) },
];

const ORG_PATH = rx(`/v1/orgs/(${SEG})(?:/.*)?`);
const ADMIN_PATH = rx(`/v1/orgs/${SEG}/(?:members|invitations|api-keys)(?:/.*)?`);

/**
 * The level a call needs: `GET` needs read, any other method write, and writes
 * to members, invitations and API keys admin. Throws when the call is not
 * reachable through assistants, targets another organization, or exceeds the
 * connection's level. One check for every tool, so a bug in a tool cannot
 * widen a connection.
 */
export function assertCallAllowed(principal: McpPrincipal, method: Method, path: string, body?: unknown): AccessLevel {
  const rule = RULES.find((r) => r.methods.includes(method) && r.pattern.test(path));
  if (!rule || (rule.body && !rule.body(body))) {
    throw new ApiCallError(403, 'This action is not available to AI assistants', GUARD_CODE.NOT_ALLOWED, undefined, path);
  }
  const orgInPath = ORG_PATH.exec(path)?.[1];
  if (orgInPath !== undefined && decodeURIComponent(orgInPath) !== principal.org.id) {
    throw new ApiCallError(403, 'Assistants act on the active organization only', GUARD_CODE.NOT_ALLOWED, undefined, path);
  }
  const needed: AccessLevel = method === 'GET'
    ? ACCESS.READ
    : ADMIN_PATH.test(path) ? ACCESS.ADMIN : ACCESS.WRITE;
  if (!accessAtLeast(principal.access, needed)) {
    throw new ApiCallError(403, `This connection does not have ${needed} access`, GUARD_CODE.ACCESS, undefined, path);
  }
  return needed;
}

/* ─── The call ────────────────────────────────────────────── */

export interface ApiContext {
  app: FastifyInstance;
  principal: McpPrincipal;
  /** IP of the MCP request, so REST's per-IP failure budget stays the caller's own. */
  remoteAddress?: string;
}

export interface ApiCallOptions {
  /** JSON body. */
  body?: unknown;
  /** Binary body (thumbnail, logo). */
  raw?: { data: Buffer; contentType: string };
  query?: Record<string, string | number | boolean | undefined | null>;
}

/** The REST credential of a principal: an internal 60 s session, or the caller's own key. */
function credentialHeaders(principal: McpPrincipal): Record<string, string> {
  if (principal.apiKey) return { 'x-api-key': principal.apiKey.raw };
  if (!principal.user) throw new ApiCallError(401, 'This connection has no user', undefined);
  const token = signJwt(
    { sub: principal.user.id, org: principal.org.id, mid: principal.user.memberId, tv: principal.user.tokenVersion },
    env.JWT_SECRET,
    LIMITS.INTERNAL_JWT_TTL_SEC,
  );
  return { authorization: `Bearer ${token}` };
}

function withQuery(path: string, query: ApiCallOptions['query']): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function retryAfter(header: unknown): number | undefined {
  const value = Number(Array.isArray(header) ? header[0] : header);
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined;
}

/**
 * Call a REST route in process as the principal. Resolves with the parsed JSON
 * body of a 2xx answer; throws {@link ApiCallError} otherwise (including the
 * guard's 403 and a 504 after {@link LIMITS.INJECT_TIMEOUT_MS}).
 */
export async function callApi<T = unknown>(ctx: ApiContext, method: Method, path: string, options: ApiCallOptions = {}): Promise<T> {
  assertCallAllowed(ctx.principal, method, path, options.body);

  const headers: Record<string, string> = {
    ...credentialHeaders(ctx.principal),
    [INTERNAL_HEADER]: INTERNAL_MARKER,
    'user-agent': 'hovod-mcp',
  };
  let payload: string | Buffer | undefined;
  if (options.raw) {
    headers['content-type'] = options.raw.contentType;
    payload = options.raw.data;
  } else if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(options.body);
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ApiCallError(504, 'Hovod took too long to answer', 'timeout', undefined, path)),
      LIMITS.INJECT_TIMEOUT_MS,
    );
  });
  let response;
  try {
    response = await Promise.race([
      ctx.app.inject({
        method,
        url: withQuery(path, options.query),
        headers,
        ...(payload !== undefined ? { payload } : {}),
        ...(ctx.remoteAddress ? { remoteAddress: ctx.remoteAddress } : {}),
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }

  let json: unknown = null;
  if (response.body) {
    try {
      json = JSON.parse(response.body);
    } catch {
      json = null;
    }
  }
  if (response.statusCode >= 200 && response.statusCode < 300) return json as T;

  const body = (json ?? {}) as { error?: unknown; code?: unknown };
  const message = typeof body.error === 'string' && body.error ? body.error : `Request failed with status ${response.statusCode}`;
  const code = typeof body.code === 'string' ? body.code : undefined;
  throw new ApiCallError(response.statusCode, message, code, retryAfter(response.headers['retry-after']), path);
}

/** True when this server serves the route (routes added by later versions answer "not available"). */
export function hasRoute(app: FastifyInstance, method: Method, url: string): boolean {
  return app.hasRoute({ method, url });
}
