import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { DrizzleQueryError, and, eq } from 'drizzle-orm';
import { apiKeys, orgMembers, users } from '@hovod/db';
import { env, apiKeySecret } from '../env.js';
import { db } from '../db.js';
import { verifyJwt, hashApiKey, scopesAllowWrite, apiKeyScopesFields, readKeyScopes, type JwtPayload } from '../services/cloud.js';

/* ─── Extend FastifyRequest with auth context ──────────── */

declare module 'fastify' {
  interface FastifyRequest {
    /** Organization ID (always set after auth) */
    orgId?: string;
    /** User ID from JWT (not set for API key auth) */
    userId?: string;
    /** Membership (`org_members.id`) the JWT was issued for (not set for API key auth) */
    memberId?: string;
    /** API key id, when the request authenticated with one */
    apiKeyId?: string;
  }
}

/* ─── Public routes that bypass auth ─────────────────────── */

const PUBLIC_PREFIXES = [
  '/health/',
  '/v1/config',
  '/v1/playback/',
  '/v1/analytics/events',
  '/v1/auth/signup',
  '/v1/auth/login',
  '/v1/auth/forgot-password',
  '/v1/auth/reset-password',
  '/v1/billing/webhook',
  '/v1/invitations/',
  '/v1/settings/public',
];

/** Path part of a request URL (query strings must never widen the public set). */
function pathOf(url: string): string {
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

export function isPublicRoute(url: string): boolean {
  const path = pathOf(url);
  // API public routes
  if (PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  // Everything outside /v1/ is the dashboard SPA (static assets, SPA routes)
  if (!path.startsWith('/v1/')) return true;
  return false;
}

/** The credential a request carries, if any (used by the rate limiter before auth runs). */
export function extractCredential(request: FastifyRequest): string | undefined {
  const header = request.headers['x-api-key'];
  const apiKey = typeof header === 'string' && header.length > 0 ? header : undefined;
  const auth = request.headers.authorization;
  const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined;
  return apiKey || bearer || undefined;
}

/* ─── Session state cache (token_version + membership) ───── */

/**
 * How long a successful session check is reused by this process. Removing a
 * member or bumping `token_version` clears the entry here at once; other
 * replicas see the change within this window.
 */
export const SESSION_CACHE_TTL_MS = 5_000;
/** Users kept in the cache before expired entries are swept. */
const SESSION_CACHE_MAX_USERS = 10_000;

interface Membership {
  id: string;
  /** The org id as stored (the database compares ids case-insensitively, this cache does not). */
  orgId: string;
  createdAt: Date;
}

interface SessionState {
  /** The user id as stored. */
  userId: string;
  tokenVersion: number;
  /** The user's membership of the org the entry is keyed by, or null. */
  membership: Membership | null;
}

/** userId → orgId → state. Only positive answers (user exists and is a member) are cached. */
const sessionCache = new Map<string, Map<string, { value: SessionState; expiresAt: number }>>();

/**
 * Bumped by every invalidation. A lookup that was already running when an
 * invalidation happened may have read the rows as they were before the change,
 * so its answer is used for that request only and never cached.
 */
let sessionCacheGeneration = 0;

/**
 * Changes whenever a session check is invalidated in this process, so other
 * short-lived caches of credentials (assistant connections) can drop answers
 * computed before a removal or a sign-out.
 */
export function sessionInvalidationCount(): number {
  return sessionCacheGeneration;
}

/** Forget every cached session check of a user (token_version bump, account change). Call after the change is committed. */
export function invalidateTokenVersion(userId: string): void {
  sessionCacheGeneration++;
  sessionCache.delete(userId);
}

/** Forget the cached membership of a user in one org, so its removal takes effect immediately. Call after the change is committed. */
export function invalidateMembership(userId: string, orgId: string): void {
  sessionCacheGeneration++;
  sessionCache.get(userId)?.delete(orgId);
}

function sweepSessionCache(now: number): void {
  for (const [userId, orgs] of sessionCache) {
    for (const [orgId, entry] of orgs) {
      if (entry.expiresAt <= now) orgs.delete(orgId);
    }
    if (orgs.size === 0) sessionCache.delete(userId);
  }
  if (sessionCache.size >= SESSION_CACHE_MAX_USERS) sessionCache.clear();
}

/**
 * `users.token_version` and the user's membership in `orgId`, read together in
 * one indexed lookup. Returns null when the user is gone. `fresh` skips the
 * cached answer (the result still refreshes the cache).
 */
async function sessionState(userId: string, orgId: string, options: { fresh?: boolean } = {}): Promise<SessionState | null> {
  const now = Date.now();
  if (!options.fresh) {
    const cached = sessionCache.get(userId)?.get(orgId);
    if (cached && cached.expiresAt > now) return cached.value;
  }

  const generation = sessionCacheGeneration;
  const [row] = await db
    .select({
      userId: users.id,
      tokenVersion: users.tokenVersion,
      memberId: orgMembers.id,
      memberOrgId: orgMembers.orgId,
      memberCreatedAt: orgMembers.createdAt,
    })
    .from(users)
    .leftJoin(orgMembers, and(eq(orgMembers.userId, users.id), eq(orgMembers.orgId, orgId)))
    .where(eq(users.id, userId))
    .limit(1);

  if (!row) {
    sessionCache.delete(userId);
    return null;
  }
  const value: SessionState = {
    userId: row.userId,
    tokenVersion: row.tokenVersion,
    membership: row.memberId !== null && row.memberOrgId !== null && row.memberCreatedAt !== null
      ? { id: row.memberId, orgId: row.memberOrgId, createdAt: row.memberCreatedAt }
      : null,
  };
  // Cached only under the stored spelling of both ids (so an invalidation,
  // which always uses it, reaches the entry) and only when nothing was
  // invalidated while the row was being read.
  const cacheable = value.membership !== null
    && value.userId === userId
    && value.membership.orgId === orgId
    && generation === sessionCacheGeneration;
  if (cacheable) {
    if (sessionCache.size >= SESSION_CACHE_MAX_USERS) sweepSessionCache(now);
    let orgs = sessionCache.get(userId);
    if (!orgs) {
      orgs = new Map();
      sessionCache.set(userId, orgs);
    }
    orgs.set(orgId, { value, expiresAt: now + SESSION_CACHE_TTL_MS });
  } else {
    sessionCache.get(userId)?.delete(orgId);
  }
  return value;
}

/**
 * The org id, as stored, when the user is currently a member of `orgId` (any
 * spelling the database matches); null otherwise. Same short cache as session
 * checks.
 */
export async function memberOrgId(userId: string, orgId: string): Promise<string | null> {
  return (await sessionState(userId, orgId))?.membership?.orgId ?? null;
}

/* ─── Rate limiters injected from the app ────────────────── */

export type RateLimitCheck = (request: FastifyRequest) => Promise<{ isAllowed: boolean; ttl?: number }>;

export interface AuthLimiters {
  /** Consumed on every rejected credential, keyed by IP. */
  authFailure?: RateLimitCheck;
  /** Consumed after a successful auth, keyed by org. */
  perOrg?: RateLimitCheck;
}

async function tooManyRequests(
  reply: FastifyReply,
  check: RateLimitCheck | undefined,
  request: FastifyRequest,
): Promise<boolean> {
  if (!check) return false;
  let result: { isAllowed: boolean; ttl?: number };
  try {
    result = await check(request);
  } catch {
    return false; // never fail a request because the limiter store misbehaved
  }
  if (result.isAllowed) return false;
  const retryAfter = Math.max(1, Math.ceil((result.ttl ?? 60_000) / 1000));
  reply.header('retry-after', String(retryAfter));
  await reply.code(429).send({ error: 'Too many requests — slow down and try again shortly' });
  return true;
}

/* ─── Register auth middleware ───────────────────────────── */

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

class AuthError extends Error {
  constructor(message: string, public readonly statusCode = 401) {
    super(message);
  }
}

export function registerAuth(app: FastifyInstance, limiters: AuthLimiters = {}) {
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    if (isPublicRoute(request.url)) return;

    const token = extractCredential(request);

    if (!token) {
      if (await tooManyRequests(reply, limiters.authFailure, request)) return;
      return reply.code(401).send({ error: 'Unauthorized — provide an API key or Bearer token' });
    }

    try {
      if (token.startsWith('mk_')) {
        await resolveApiKey(request, token);
      } else {
        await resolveJwt(request, token);
      }
    } catch (err) {
      if (err instanceof DrizzleQueryError) throw err;
      const status = err instanceof AuthError ? err.statusCode : 401;
      // Only rejected *credentials* burn the brute-force budget; a valid but
      // insufficiently scoped key must keep getting its deterministic 403.
      if (status === 401 && (await tooManyRequests(reply, limiters.authFailure, request))) return;
      return reply.code(status).send({ error: (err as Error).message || 'Invalid credentials' });
    }

    if (await tooManyRequests(reply, limiters.perOrg, request)) return;
  });

  // The hook above runs as soon as the headers arrive, and a client can take
  // as long as it likes to send the body. Every request that can write is
  // checked again once its body is in, before its handler runs, so a removal
  // or sign-out made in the meantime is honoured.
  app.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    if (READ_ONLY_METHODS.has(request.method) || isPublicRoute(request.url)) return;
    if (!request.userId && !request.apiKeyId) return;
    try {
      await reverifyCredential(request);
    } catch (err) {
      if (err instanceof DrizzleQueryError) throw err;
      const status = err instanceof AuthError ? err.statusCode : 401;
      return reply.code(status).send({ error: (err as Error).message || 'Invalid credentials' });
    }
  });
}

/**
 * Check the credential of an authenticated request again, as things stand now:
 * the session must still be valid for the same membership, the API key must
 * still be usable. Throws an error with a 401 (or 403) `statusCode` otherwise.
 * Runs for every request that can write once its body has arrived; routes that
 * read a streamed body themselves call it again after reading it.
 */
export async function reverifyCredential(request: FastifyRequest): Promise<void> {
  const token = extractCredential(request);
  if (!token) throw new AuthError('Unauthorized — provide an API key or Bearer token');
  if (request.apiKeyId !== undefined) {
    const key = await checkApiKey(token, request.method);
    if (key.keyId !== request.apiKeyId || key.orgId !== request.orgId) throw new AuthError('API key has been revoked');
    return;
  }
  // Expiry was checked when the request started; this second check is about
  // revocation, so a long upload is not thrown away because the session reached
  // its end while the body was arriving.
  let session: { userId: string; orgId: string; memberId: string };
  try {
    session = await verifySession(token, { ignoreExpiration: true });
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError((err as Error).message || 'Invalid credentials');
  }
  if (session.userId !== request.userId || session.orgId !== request.orgId || session.memberId !== request.memberId) {
    throw new AuthError('You are no longer a member of this organization — please sign in again');
  }
}

/* ─── Auth resolvers ─────────────────────────────────────── */

/**
 * How long after a membership began a token without `mid` must have been
 * issued to count as issued for it. `created_at` only keeps whole seconds and
 * the issuing replica's clock may run ahead, so a token issued just before a
 * removal could otherwise pass for one of the next membership.
 */
const LEGACY_TOKEN_MIN_LEAD_MS = 60_000;

/**
 * Whether a token was issued for this membership rather than for an earlier
 * one that has since ended (the user was removed, then joined again). Tokens
 * name their membership; tokens minted before that claim existed are accepted
 * only when issued clearly after the membership began.
 */
function issuedForMembership(payload: JwtPayload, membership: Membership): boolean {
  if (payload.mid !== undefined) return payload.mid === membership.id;
  return typeof payload.iat === 'number'
    && payload.iat * 1000 >= membership.createdAt.getTime() + LEGACY_TOKEN_MIN_LEAD_MS;
}

/**
 * Verify a dashboard session token: signature and expiry, the account's current
 * `token_version`, and that the membership the token was issued for still
 * exists. Throws an {@link AuthError} (401) otherwise.
 *
 * Also used outside the auth hook (public playback's `canEdit`, invitation
 * acceptance), so every place that trusts a JWT applies the same checks.
 * `fresh` reads the account and membership from the database instead of the
 * short session cache.
 */
export async function verifySession(
  token: string,
  options: { fresh?: boolean; ignoreExpiration?: boolean } = {},
): Promise<{ userId: string; orgId: string; memberId: string }> {
  const payload = verifyJwt(token, env.JWT_SECRET, { ignoreExpiration: options.ignoreExpiration });

  const state = await sessionState(payload.sub, payload.org, options);
  if (!state) throw new AuthError('Account no longer exists');
  // Every token is signed with the ids as stored; another spelling the
  // database would also match is not one of ours.
  if (state.userId !== payload.sub || (state.membership && state.membership.orgId !== payload.org)) {
    throw new AuthError('Invalid session — please sign in again');
  }
  if (state.tokenVersion !== payload.tv) {
    throw new AuthError('Session expired — please sign in again');
  }
  if (!state.membership || !issuedForMembership(payload, state.membership)) {
    throw new AuthError('You are no longer a member of this organization — please sign in again');
  }

  return { userId: state.userId, orgId: state.membership.orgId, memberId: state.membership.id };
}

async function resolveJwt(request: FastifyRequest, token: string): Promise<void> {
  const session = await verifySession(token);
  request.userId = session.userId;
  request.orgId = session.orgId;
  request.memberId = session.memberId;
}

async function resolveApiKey(request: FastifyRequest, rawKey: string): Promise<void> {
  const key = await checkApiKey(rawKey, request.method);
  request.orgId = key.orgId;
  request.apiKeyId = key.keyId;

  markApiKeyUsed(key.keyId);
}

/** Update last_used_at in background (fire-and-forget). */
function markApiKeyUsed(keyId: string): void {
  db.update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, keyId))
    .catch(() => {});
}

/** The org and id of a usable API key for a request of this method; throws an {@link AuthError} otherwise. */
async function checkApiKey(rawKey: string, method: string): Promise<{ orgId: string; keyId: string }> {
  const hash = hashApiKey(rawKey, apiKeySecret);
  const [row] = await db
    .select({
      orgId: apiKeys.orgId,
      keyId: apiKeys.id,
      expiresAt: apiKeys.expiresAt,
      // Only a SQL NULL reads as a legacy key (see apiKeyScopesFields).
      ...apiKeyScopesFields,
      createdBy: apiKeys.createdBy,
      creatorMemberId: orgMembers.id,
    })
    .from(apiKeys)
    .leftJoin(orgMembers, and(eq(orgMembers.orgId, apiKeys.orgId), eq(orgMembers.userId, apiKeys.createdBy)))
    .where(eq(apiKeys.keyHash, hash))
    .limit(1);

  if (!row) throw new AuthError('Invalid API key');
  // Removing a member deletes their keys; refuse any key whose creator is no
  // longer a member anyway (a key minted while the removal was in flight).
  if (row.createdBy !== null && row.creatorMemberId === null) {
    throw new AuthError('API key has been revoked');
  }
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    throw new AuthError('API key has expired');
  }
  if (!READ_ONLY_METHODS.has(method) && !scopesAllowWrite(readKeyScopes(row))) {
    throw new AuthError('This API key is read-only', 403);
  }
  return { orgId: row.orgId, keyId: row.keyId };
}

/**
 * For public routes that show more to the organization owning the content:
 * true when the request carries a usable API key of `orgId`, or a valid
 * dashboard session for a current membership of `orgId`. A missing, invalid or
 * foreign credential is simply `false`; the request is never rejected here.
 * Grants read access only.
 */
export async function hasOrgReadAccess(request: FastifyRequest, orgId: string): Promise<boolean> {
  const token = extractCredential(request);
  if (!token) return false;

  let credentialOrgId: string;
  try {
    if (token.startsWith('mk_')) {
      const key = await checkApiKey(token, 'GET');
      markApiKeyUsed(key.keyId);
      credentialOrgId = key.orgId;
    } else {
      credentialOrgId = (await verifySession(token)).orgId;
    }
  } catch (err) {
    if (err instanceof DrizzleQueryError) throw err;
    return false;
  }
  return credentialOrgId === orgId;
}
