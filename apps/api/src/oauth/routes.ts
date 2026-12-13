import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { OAUTH_LIMITS } from '@hovod/db';
import { env } from '../env.js';
import { assistantsEnabled } from '../assistants.js';
import { extractCredential } from '../middleware/auth.js';
import { AppError } from '../middleware/error-handler.js';
import { verifyJwt } from '../services/cloud.js';
import { OAUTH_ISSUER, OAUTH_PATHS, MCP_RESOURCE, dcrEnabled, isCanonicalResource } from './config.js';
import { isValidCodeChallenge } from './crypto.js';
import { OAuthError, invalidRequest, invalidTarget } from './errors.js';
import { authorizationServerMetadata, protectedResourceMetadata } from './metadata.js';
import { matchRedirectUri, withQuery } from './redirect.js';
import { parseScope } from './levels.js';
import {
  RegistrationLimitError,
  checkRegistrationBudget,
  registerClient,
  resolveClient,
  validateRegistration,
} from './clients.js';
import { exchangeCode, refreshTokens, revokeToken } from './tokens.js';
import {
  consentDecisionBody,
  decideConsent,
  deleteGrant,
  isOrgAdmin,
  listGrantActivity,
  listOrgGrants,
  listUserGrants,
  previewConsent,
  signPendingRequest,
} from './grants.js';

/* ─── CORS ───────────────────────────────────────────────── */

const OAUTH_CORS_PATHS = new Set<string>([
  OAUTH_PATHS.PROTECTED_RESOURCE_METADATA,
  `${OAUTH_PATHS.PROTECTED_RESOURCE_METADATA}/mcp`,
  OAUTH_PATHS.AUTHORIZATION_SERVER_METADATA,
  OAUTH_PATHS.TOKEN,
  OAUTH_PATHS.REGISTER,
  OAUTH_PATHS.REVOKE,
]);

/**
 * CORS for the discovery documents and the token, registration and revocation
 * endpoints: any origin, never with credentials (they take no cookie, so this
 * is safe), so browser-based MCP clients can sign in. Null for every other path,
 * and for every path when assistants are switched off.
 */
export function oauthCorsOptions(url: string) {
  if (!assistantsEnabled()) return null;
  const q = url.indexOf('?');
  const path = q === -1 ? url : url.slice(0, q);
  if (!OAUTH_CORS_PATHS.has(path)) return null;
  return {
    origin: '*',
    credentials: false,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'MCP-Protocol-Version'],
  };
}

/* ─── Helpers ────────────────────────────────────────────── */

const rate = (max: number, prefix: string) => ({
  rateLimit: { max, timeWindow: '1 minute', keyGenerator: (request: { ip: string }) => `${prefix}:${request.ip}` },
});

/** One query or form parameter: undefined when absent, null when repeated or not text (RFC 6749 §3.1). */
function param(source: unknown, key: string): string | undefined | null {
  if (!source || typeof source !== 'object') return undefined;
  const value = (source as Record<string, unknown>)[key];
  if (value === undefined) return undefined;
  return typeof value === 'string' ? value : null;
}

function formParams(body: unknown, keys: string[]): Record<string, string | undefined> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidRequest('Send the parameters as application/x-www-form-urlencoded');
  const out: Record<string, string | undefined> = {};
  for (const key of keys) {
    const value = param(body, key);
    if (value === null) throw invalidRequest(`${key} must be given once, as text`);
    out[key] = value === '' ? undefined : value;
  }
  return out;
}

/** client_id from `Authorization: Basic` (some public clients send an empty secret that way). */
function basicClientId(header: string | undefined): string | undefined {
  if (!header || !header.startsWith('Basic ')) return undefined;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const user = decoded.split(':')[0];
  try {
    return user ? decodeURIComponent(user) : undefined;
  } catch {
    return undefined;
  }
}

function sendOAuthError(request: FastifyRequest, reply: FastifyReply, err: unknown) {
  reply.header('cache-control', 'no-store');
  if (err instanceof OAuthError) {
    if (err instanceof RegistrationLimitError) reply.header('retry-after', String(err.retryAfterSec));
    return reply.code(err.status).send(err.toJSON());
  }
  request.log.error({ err }, 'oauth endpoint failed');
  return reply.code(500).send({ error: 'server_error', error_description: 'The authorization server had an internal error' });
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** Shown instead of redirecting when the client or its redirect URI cannot be trusted (never an open redirect). */
function errorPage(reply: FastifyReply, message: string) {
  return reply
    .code(400)
    .header('cache-control', 'no-store')
    .type('text/html; charset=utf-8')
    .send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Sign-in error · Hovod</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f6f7f9;color:#14161a}main{max-width:32rem;margin:15vh auto;padding:0 16px}h1{font-size:1.25rem}p{color:#4a4f57}@media (prefers-color-scheme:dark){body{background:#101215;color:#eef0f3}p{color:#a9afb8}}</style>
</head><body><main><h1>This sign-in link can't be used</h1><p>${escapeHtml(message)}</p>
<p>Go back to the app you came from and start connecting Hovod again.</p></main></body></html>`);
}

/* ─── Dashboard-only guard ───────────────────────────────── */

/** Dashboard sessions last 24 h; the short-lived sessions minted for assistant calls never reach these routes. */
const DASHBOARD_SESSION_MIN_LIFETIME_SEC = 3_600;

/**
 * The signed-in dashboard user. API keys, internal requests made on an
 * assistant's behalf, and anything but a regular dashboard session are refused,
 * so an assistant can never approve or manage connections.
 */
function dashboardViewer(request: FastifyRequest): { userId: string; orgId: string } {
  const refuse = () => new AppError(403, 'AI assistant connections are managed from the Hovod dashboard', 'oauth_dashboard_only');
  if (!request.userId || !request.orgId || request.apiKeyId) throw refuse();
  if (request.headers['x-hovod-internal'] !== undefined) throw refuse();
  const token = extractCredential(request);
  if (!token) throw refuse();
  try {
    const payload = verifyJwt(token, env.JWT_SECRET, { ignoreExpiration: true });
    if (typeof payload.iat !== 'number' || payload.exp - payload.iat < DASHBOARD_SESSION_MIN_LIFETIME_SEC) throw refuse();
  } catch {
    throw refuse();
  }
  return { userId: request.userId, orgId: request.orgId };
}

/**
 * Validate dashboard-API input. Refusals are answered here as
 * `400 { error, code: "oauth_invalid_input" }` instead of being left to the
 * global handler, so they stay 400 whichever zod major the schemas come from.
 */
interface InputSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

function parseInput<T>(schema: InputSchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue && issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ` : '';
  throw new AppError(400, `Invalid request — ${where}${issue?.message ?? 'validation failed'}`, 'oauth_invalid_input');
}

const previewBody = z.object({ request: z.string().min(1).max(16_384) });
const grantParams = z.object({ id: z.string().min(1).max(36) });
const grantsQuery = z.object({ org: z.enum(['current']).optional() });
const activityQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(20).optional(),
});

/* ─── Routes ─────────────────────────────────────────────── */

/**
 * OAuth 2.1 authorization server for AI assistants, mounted in self-host and
 * Cloud alike: discovery documents, `/oauth/authorize|token|register|revoke`,
 * and the dashboard API behind the consent screen and the connection list.
 * Nothing is mounted when assistants are switched off (`MCP_ENABLED=false`).
 */
export async function oauthRoutes(app: FastifyInstance) {
  if (!assistantsEnabled()) return;

  // Codes, tokens, sign-in requests and connection data are never stored by a
  // browser or a proxy. Only the discovery documents set their own policy.
  app.addHook('onSend', async (_request, reply, payload) => {
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    if (reply.getHeader('cache-control') === 'no-store') reply.header('pragma', 'no-cache');
    return payload;
  });

  // RFC 6749 bodies are form-encoded. Repeated parameters are kept as arrays and refused.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 16_384 }, (_request, body, done) => {
    const out: Record<string, string | string[]> = {};
    for (const [key, value] of new URLSearchParams(body as string)) {
      const previous = out[key];
      out[key] = previous === undefined ? value : Array.isArray(previous) ? [...previous, value] : [previous, value];
    }
    done(null, out);
  });

  /* ─── Discovery ───────────────────────────────────────── */

  const sendResourceMetadata = async (_request: FastifyRequest, reply: FastifyReply) => {
    reply.header('cache-control', 'public, max-age=300');
    return protectedResourceMetadata();
  };
  app.get(`${OAUTH_PATHS.PROTECTED_RESOURCE_METADATA}/mcp`, { config: rate(300, 'oauth-meta') }, sendResourceMetadata);
  app.get(OAUTH_PATHS.PROTECTED_RESOURCE_METADATA, { config: rate(300, 'oauth-meta') }, sendResourceMetadata);
  app.get(OAUTH_PATHS.AUTHORIZATION_SERVER_METADATA, { config: rate(300, 'oauth-meta') }, async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    return authorizationServerMetadata();
  });

  /* ─── Authorization endpoint ──────────────────────────── */

  app.get(OAUTH_PATHS.AUTHORIZE, { config: rate(60, 'oauth-authorize') }, async (request, reply) => {
    const query = request.query;

    // 1. Client and redirect URI first: until both are trusted, errors are shown here, never redirected.
    const clientId = param(query, 'client_id');
    if (!clientId) return errorPage(reply, 'The request does not name the app (client_id is missing).');
    let client;
    try {
      client = await resolveClient(clientId);
    } catch (err) {
      if (err instanceof OAuthError) return errorPage(reply, err.description);
      throw err;
    }
    // Always required: the token endpoint compares it with the one sent here.
    const requestedRedirect = param(query, 'redirect_uri');
    if (requestedRedirect === null) return errorPage(reply, 'redirect_uri must be given once.');
    if (requestedRedirect === undefined) return errorPage(reply, 'The request does not say where to return (redirect_uri is missing).');
    if (!matchRedirectUri(requestedRedirect, client.redirectUris)) {
      return errorPage(reply, `${client.name} did not register this return address (redirect_uri).`);
    }
    const redirectUri = requestedRedirect;

    // 2. Everything else is reported back to the app.
    const rawState = param(query, 'state');
    const stateValid = rawState === undefined || (typeof rawState === 'string' && rawState.length <= 2_048);
    const fail = (error: string, description: string) => reply.redirect(withQuery(redirectUri, {
      error,
      error_description: description,
      // A refused state is not echoed (an oversized Location header breaks proxies).
      state: stateValid && typeof rawState === 'string' ? rawState : undefined,
      iss: OAUTH_ISSUER,
    }), 302);

    if (!stateValid) return fail('invalid_request', 'state must be given once and stay under 2048 characters');
    const state = rawState as string | undefined;
    const responseType = param(query, 'response_type');
    if (responseType !== 'code') return fail('unsupported_response_type', 'Only response_type=code is supported');
    const challenge = param(query, 'code_challenge');
    if (!isValidCodeChallenge(challenge)) return fail('invalid_request', 'PKCE is required: send a code_challenge (S256)');
    if (param(query, 'code_challenge_method') !== 'S256') return fail('invalid_request', 'code_challenge_method must be S256');
    const scope = param(query, 'scope');
    if (scope === null) return fail('invalid_scope', 'scope must be given once');
    const scopes = parseScope(scope);
    if (!scopes.ok) return fail('invalid_scope', `Unknown scope: ${scopes.unknown.join(' ')}`);
    const resource = param(query, 'resource');
    if (resource === null || (resource !== undefined && !isCanonicalResource(resource))) {
      return fail('invalid_target', `resource must be ${MCP_RESOURCE}`);
    }

    const pending = signPendingRequest({
      cid: client.clientId,
      ru: redirectUri,
      cc: challenge,
      sc: scopes.scopes,
      rs: MCP_RESOURCE,
      st: state ?? null,
    });
    reply.header('cache-control', 'no-store');
    return reply.redirect(`${OAUTH_ISSUER}${OAUTH_PATHS.CONSENT}?request=${encodeURIComponent(pending)}`, 302);
  });

  /* ─── Token endpoint ──────────────────────────────────── */

  app.post(OAUTH_PATHS.TOKEN, { config: rate(300, 'oauth-token') }, async (request, reply) => {
    reply.header('cache-control', 'no-store').header('pragma', 'no-cache');
    try {
      const body = formParams(request.body, ['grant_type', 'code', 'redirect_uri', 'client_id', 'code_verifier', 'refresh_token', 'resource']);
      // An empty resource is not the MCP endpoint (absent is: it defaults to it).
      if (param(request.body, 'resource') === '') throw invalidTarget();
      const clientId = body.client_id ?? basicClientId(request.headers.authorization);
      if (body.grant_type === 'authorization_code') {
        return await exchangeCode({
          code: body.code,
          clientId,
          redirectUri: body.redirect_uri,
          codeVerifier: body.code_verifier,
          resource: body.resource,
        });
      }
      if (body.grant_type === 'refresh_token') {
        return await refreshTokens({ refreshToken: body.refresh_token, clientId, resource: body.resource });
      }
      if (body.grant_type === undefined) throw invalidRequest('grant_type is required');
      throw new OAuthError('unsupported_grant_type', 'Supported grant types: authorization_code, refresh_token');
    } catch (err) {
      return sendOAuthError(request, reply, err);
    }
  });

  /* ─── Dynamic client registration (RFC 7591) ──────────── */

  if (dcrEnabled) {
    app.post(OAUTH_PATHS.REGISTER, { bodyLimit: OAUTH_LIMITS.DCR_MAX_BODY_BYTES, config: rate(30, 'oauth-register') }, async (request, reply) => {
      reply.header('cache-control', 'no-store');
      try {
        await checkRegistrationBudget(request.ip);
        const registration = validateRegistration(request.body);
        return reply.code(201).send(await registerClient(registration));
      } catch (err) {
        return sendOAuthError(request, reply, err);
      }
    });
  }

  /* ─── Revocation (RFC 7009) ───────────────────────────── */

  app.post(OAUTH_PATHS.REVOKE, { config: rate(120, 'oauth-revoke') }, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    try {
      const body = formParams(request.body, ['token', 'token_type_hint', 'client_id']);
      await revokeToken({ token: body.token, clientId: body.client_id ?? basicClientId(request.headers.authorization) });
      return reply.code(200).send({});
    } catch (err) {
      return sendOAuthError(request, reply, err);
    }
  });

  /* ─── Dashboard API: consent screen ───────────────────── */

  app.post('/v1/oauth/consent/preview', async (request) => {
    const viewer = dashboardViewer(request);
    const body = parseInput(previewBody, request.body);
    return { data: await previewConsent(viewer.userId, viewer.orgId, body.request) };
  });

  app.post('/v1/oauth/consent/decision', async (request) => {
    const viewer = dashboardViewer(request);
    const body = parseInput(consentDecisionBody, request.body);
    return { data: await decideConsent(viewer.userId, body) };
  });

  /* ─── Dashboard API: connected assistants ─────────────── */

  app.get('/v1/oauth/grants', async (request) => {
    const viewer = dashboardViewer(request);
    const query = parseInput(grantsQuery, request.query ?? {});
    if (query.org === 'current') {
      if (!(await isOrgAdmin(viewer.userId, viewer.orgId))) {
        throw new AppError(403, 'Only owners and admins can see every connection to this organization');
      }
      return { data: await listOrgGrants(viewer.orgId) };
    }
    return { data: await listUserGrants(viewer.userId) };
  });

  app.delete('/v1/oauth/grants/:id', async (request) => {
    const viewer = dashboardViewer(request);
    const { id } = parseInput(grantParams, request.params);
    return { data: await deleteGrant(id, viewer) };
  });

  app.get('/v1/oauth/grants/:id/activity', async (request) => {
    const viewer = dashboardViewer(request);
    const { id } = parseInput(grantParams, request.params);
    const query = parseInput(activityQuery, request.query ?? {});
    return listGrantActivity(id, viewer, { limit: query.limit, cursor: query.cursor });
  });
}
