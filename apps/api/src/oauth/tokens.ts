import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import {
  oauthClients,
  oauthCodes,
  oauthGrantOrgs,
  oauthGrants,
  oauthTokens,
  orgMembers,
  organizations,
  users,
  OAUTH_ID_LENGTH,
  OAUTH_TOKEN_KIND,
  OAUTH_TTL,
  type OAuthAccess,
  type OAuthClientKind,
  type OAuthScope,
} from '@hovod/db';
import { db } from '../db.js';
import { sessionInvalidationCount } from '../middleware/auth.js';
import { hmacHex, randomToken, verifyPkceS256 } from './crypto.js';
import { isCanonicalResource, tokenPepper } from './config.js';
import { invalidGrant, invalidRequest, invalidTarget, type OAuthError } from './errors.js';
import { effectiveAccess, scopesForAccess } from './levels.js';
import { touchClient } from './clients.js';
import { retryOnDeadlock } from './retry.js';

export const ACCESS_TOKEN_PREFIX = 'hvd_at_';
export const REFRESH_TOKEN_PREFIX = 'hvd_rt_';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Db = typeof db | Tx;

/** HMAC of a code or token with the API-key pepper: what the database stores. */
export function hashSecret(raw: string): string {
  return hmacHex(tokenPepper, raw);
}

export function isOAuthAccessToken(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.startsWith(ACCESS_TOKEN_PREFIX);
}

/* ─── Principal cache ────────────────────────────────────── */

/** How long a resolved access token is reused by this process (revocations here clear it at once). */
export const PRINCIPAL_CACHE_TTL_MS = 5_000;
const PRINCIPAL_CACHE_MAX = 10_000;

/** Bumped by every revocation or grant change made in this process. */
let oauthGeneration = 0;
/** grant id → last time its usage timestamps were written by this process. */
const lastBump = new Map<string, number>();
const principalCache = new Map<string, { principal: OAuthPrincipal; expiresAt: number; oauth: number; session: number }>();

/** Drop every cached access-token resolution (after a revocation or a grant change). */
export function clearPrincipalCache(): void {
  oauthGeneration++;
  principalCache.clear();
  // A connection that was ended and started again must record its new first use at once.
  lastBump.clear();
}

/* ─── Authorization codes ────────────────────────────────── */

export interface CodeRequest {
  grantId: string;
  clientPk: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  scope: string;
}

/** Issue a single-use code (256 bits, hash stored, `OAUTH_TTL.AUTHORIZATION_CODE_SECONDS`). */
export async function issueCode(tx: Db, request: CodeRequest, now = new Date()): Promise<string> {
  const code = randomToken(32);
  await tx.insert(oauthCodes).values({
    codeHash: hashSecret(code),
    grantId: request.grantId,
    clientPk: request.clientPk,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
    resource: request.resource,
    scope: request.scope.slice(0, 255),
    expiresAt: new Date(now.getTime() + OAUTH_TTL.AUTHORIZATION_CODE_SECONDS * 1000),
  });
  return code;
}

/* ─── Token issuance ─────────────────────────────────────── */

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function issueTokenPair(tx: Db, grantId: string, familyId: string, access: OAuthAccess, now: Date): Promise<TokenResponse> {
  const accessToken = `${ACCESS_TOKEN_PREFIX}${randomToken(32)}`;
  const refreshToken = `${REFRESH_TOKEN_PREFIX}${randomToken(32)}`;
  await tx.insert(oauthTokens).values([
    {
      id: nanoid(OAUTH_ID_LENGTH.TOKEN),
      grantId,
      kind: OAUTH_TOKEN_KIND.ACCESS,
      tokenHash: hashSecret(accessToken),
      familyId,
      expiresAt: new Date(now.getTime() + OAUTH_TTL.ACCESS_TOKEN_SECONDS * 1000),
      createdAt: now,
    },
    {
      id: nanoid(OAUTH_ID_LENGTH.TOKEN),
      grantId,
      kind: OAUTH_TOKEN_KIND.REFRESH,
      tokenHash: hashSecret(refreshToken),
      familyId,
      expiresAt: new Date(now.getTime() + OAUTH_TTL.REFRESH_TOKEN_IDLE_DAYS * 86_400_000),
      createdAt: now,
    },
  ]);
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: OAUTH_TTL.ACCESS_TOKEN_SECONDS,
    refresh_token: refreshToken,
    scope: scopesForAccess(access).join(' '),
  };
}

/** Revoke every token of a refresh family (reuse detected, or the client asked). */
export async function revokeFamily(tx: Db, familyId: string, now = new Date()): Promise<number> {
  const [result] = await tx.update(oauthTokens)
    .set({ revokedAt: now })
    .where(and(eq(oauthTokens.familyId, familyId), isNull(oauthTokens.revokedAt)));
  return result.affectedRows;
}

/** Revoke every token of a connection. */
export async function revokeGrantTokens(tx: Db, grantId: string, now = new Date()): Promise<void> {
  await tx.update(oauthTokens)
    .set({ revokedAt: now })
    .where(and(eq(oauthTokens.grantId, grantId), isNull(oauthTokens.revokedAt)));
  // Codes not yet exchanged must not mint tokens for the ended connection either.
  await tx.update(oauthCodes)
    .set({ consumedAt: now })
    .where(and(eq(oauthCodes.grantId, grantId), isNull(oauthCodes.consumedAt)));
}

/** End a connection: it leaves every list, and its tokens and pending codes die with it. */
export async function endGrant(tx: Db, grantId: string, now = new Date()): Promise<void> {
  await tx.update(oauthGrants)
    .set({ revokedAt: now })
    .where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)));
  await revokeGrantTokens(tx, grantId, now);
}

/** True while the connection holds a refresh token that can still be used (one per live sign-in). */
export async function hasLiveRefreshToken(tx: Db, grantId: string, now = new Date()): Promise<boolean> {
  const live = await tx.select({ id: oauthTokens.id })
    .from(oauthTokens)
    .where(and(
      eq(oauthTokens.grantId, grantId),
      eq(oauthTokens.kind, OAUTH_TOKEN_KIND.REFRESH),
      isNull(oauthTokens.revokedAt),
      isNull(oauthTokens.rotatedAt),
      gt(oauthTokens.expiresAt, now),
    ))
    .limit(1);
  return live.length > 0;
}

/** End the connection once no sign-in is left. True when it ended. */
export async function endGrantIfNoLiveFamily(tx: Db, grantId: string, now = new Date()): Promise<boolean> {
  if (await hasLiveRefreshToken(tx, grantId, now)) return false;
  await endGrant(tx, grantId, now);
  return true;
}

/* ─── Grant state ────────────────────────────────────────── */

export interface LiveGrant {
  id: string;
  userId: string;
  access: OAuthAccess;
  activeOrgId: string;
  createdAt: Date;
}

/** The grant when it is neither revoked nor outlived by a `token_version` bump (sign out everywhere, password change or reset). */
export async function findLiveGrant(tx: Db, grantId: string): Promise<LiveGrant | null> {
  const [row] = await tx.select({
    id: oauthGrants.id,
    userId: oauthGrants.userId,
    access: oauthGrants.access,
    activeOrgId: oauthGrants.activeOrgId,
    createdAt: oauthGrants.createdAt,
    grantTv: oauthGrants.tokenVersion,
    revokedAt: oauthGrants.revokedAt,
    userTv: users.tokenVersion,
  })
    .from(oauthGrants)
    .innerJoin(users, eq(users.id, oauthGrants.userId))
    .where(eq(oauthGrants.id, grantId))
    .limit(1);
  if (!row || row.revokedAt !== null || row.grantTv !== row.userTv) return null;
  return { id: row.id, userId: row.userId, access: row.access as OAuthAccess, activeOrgId: row.activeOrgId, createdAt: row.createdAt };
}

export interface UsableGrantOrg {
  orgId: string;
  name: string;
  memberId: string;
  role: string;
}

/**
 * Organizations of a grant that still work: the membership each was granted
 * through still exists (removing a member deletes the row; this also guards
 * the few seconds before that). Ordered by name.
 */
export async function usableGrantOrgs(tx: Db, grantId: string, userId: string): Promise<UsableGrantOrg[]> {
  const rows = await tx.select({
    orgId: oauthGrantOrgs.orgId,
    name: organizations.name,
    memberId: orgMembers.id,
    role: orgMembers.role,
    memberUserId: orgMembers.userId,
    memberOrgId: orgMembers.orgId,
  })
    .from(oauthGrantOrgs)
    .innerJoin(orgMembers, eq(orgMembers.id, oauthGrantOrgs.memberId))
    .innerJoin(organizations, eq(organizations.id, oauthGrantOrgs.orgId))
    .where(eq(oauthGrantOrgs.grantId, grantId))
    .orderBy(asc(organizations.name), asc(oauthGrantOrgs.orgId));
  return rows
    .filter((row) => row.memberUserId === userId && row.memberOrgId === row.orgId)
    .map(({ orgId, name, memberId, role }) => ({ orgId, name, memberId, role }));
}

/**
 * Keep the active organization usable: when it is not, the next usable one of
 * the connection becomes active. Null when none is left: the connection is
 * then over and must be ended, never revived.
 */
async function settleActiveOrg(tx: Db, grant: LiveGrant): Promise<{ moved: boolean } | null> {
  const orgs = await usableGrantOrgs(tx, grant.id, grant.userId);
  const next = orgs[0];
  if (!next) return null;
  if (orgs.some((org) => org.orgId === grant.activeOrgId)) return { moved: false };
  await tx.update(oauthGrants).set({ activeOrgId: next.orgId }).where(eq(oauthGrants.id, grant.id));
  return { moved: true };
}

const NO_ORGANIZATION_LEFT = 'this connection no longer covers any organization you belong to — connect again';

/* ─── Token endpoint: authorization_code ─────────────────── */

export interface CodeExchange {
  code?: unknown;
  clientId?: unknown;
  redirectUri?: unknown;
  codeVerifier?: unknown;
  resource?: unknown;
}

/**
 * Exchange a code for a token pair. The code row is locked, so a second
 * presentation waits for the first and then finds it consumed: a code that
 * obtained tokens has leaked, so that reuse ends the whole connection, every
 * sign-in included (RFC 6749 §4.1.2). A code that fails a check is consumed
 * too. A connection left without any organization is ended, never served.
 */
export async function exchangeCode(params: CodeExchange, now = new Date()): Promise<TokenResponse> {
  if (typeof params.code !== 'string' || !params.code) throw invalidRequest('code is required');
  if (typeof params.clientId !== 'string' || !params.clientId) throw invalidRequest('client_id is required');
  if (typeof params.codeVerifier !== 'string' || !params.codeVerifier) throw invalidRequest('code_verifier is required (PKCE)');
  if (typeof params.redirectUri !== 'string' || !params.redirectUri) throw invalidRequest('redirect_uri is required');
  if (params.resource !== undefined && (typeof params.resource !== 'string' || !isCanonicalResource(params.resource))) {
    throw invalidTarget();
  }
  const codeHash = hashSecret(params.code);
  const { clientId, redirectUri, codeVerifier } = params;

  const outcome = await retryOnDeadlock(() => db.transaction(async (tx): Promise<{ tokens: TokenResponse; clientPk: string; moved: boolean } | { error: OAuthError; revoked: boolean }> => {
    // Only the code row is locked: the client row is shared by every user of the same app.
    const [code] = await tx.select({
      grantId: oauthCodes.grantId,
      clientPk: oauthCodes.clientPk,
      redirectUri: oauthCodes.redirectUri,
      codeChallenge: oauthCodes.codeChallenge,
      resource: oauthCodes.resource,
      familyId: oauthCodes.familyId,
      expiresAt: oauthCodes.expiresAt,
      consumedAt: oauthCodes.consumedAt,
    })
      .from(oauthCodes)
      .where(eq(oauthCodes.codeHash, codeHash))
      .limit(1)
      .for('update');

    const refused = invalidGrant('authorization code is invalid, expired or already used');
    if (!code) return { error: refused, revoked: false };
    const [client] = await tx.select({ clientId: oauthClients.clientId }).from(oauthClients).where(eq(oauthClients.id, code.clientPk)).limit(1);
    if (code.consumedAt !== null) {
      // Tokens still alive from this code: it was presented twice. (Tokens already revoked
      // belong to a connection that has since ended and started again: left alone.)
      const revoked = code.familyId ? (await revokeFamily(tx, code.familyId, now)) > 0 : false;
      if (revoked) await endGrant(tx, code.grantId, now);
      return { error: refused, revoked };
    }

    const familyId = nanoid(OAUTH_ID_LENGTH.FAMILY);
    await tx.update(oauthCodes).set({ consumedAt: now, familyId }).where(eq(oauthCodes.codeHash, codeHash));

    if (code.expiresAt <= now) return { error: refused, revoked: false };
    if (client?.clientId !== clientId) return { error: invalidGrant('authorization code was issued to another client'), revoked: false };
    if (code.redirectUri !== redirectUri) return { error: invalidGrant('redirect_uri does not match the authorization request'), revoked: false };
    if (!verifyPkceS256(codeVerifier, code.codeChallenge)) return { error: invalidGrant('PKCE verification failed'), revoked: false };
    if (!isCanonicalResource(code.resource)) return { error: invalidTarget(), revoked: false };

    const grant = await findLiveGrant(tx, code.grantId);
    if (!grant) return { error: invalidGrant('this connection has ended — connect again'), revoked: false };
    const active = await settleActiveOrg(tx, grant);
    if (!active) {
      await endGrant(tx, grant.id, now);
      return { error: invalidGrant(NO_ORGANIZATION_LEFT), revoked: true };
    }

    return { tokens: await issueTokenPair(tx, grant.id, familyId, grant.access, now), clientPk: code.clientPk, moved: active.moved };
  }));

  if ('error' in outcome) {
    if (outcome.revoked) clearPrincipalCache();
    throw outcome.error;
  }
  if (outcome.moved) clearPrincipalCache();
  touchClient(outcome.clientPk);
  return outcome.tokens;
}

/* ─── Token endpoint: refresh_token ──────────────────────── */

export interface RefreshRequest {
  refreshToken?: unknown;
  clientId?: unknown;
  resource?: unknown;
}

/**
 * Rotate a refresh token: the presented one is spent and a new pair is issued
 * in the same family. A spent token presented again within
 * `OAUTH_TTL.REFRESH_REUSE_GRACE_SECONDS` (two refreshes racing) is refused
 * without consequence; later, it has leaked, and the whole connection ends,
 * every sign-in included. When the active organization is no longer usable,
 * the connection moves to the next granted organization that is; with none
 * left the connection ends.
 */
export async function refreshTokens(params: RefreshRequest, now = new Date()): Promise<TokenResponse> {
  if (typeof params.refreshToken !== 'string' || !params.refreshToken) throw invalidRequest('refresh_token is required');
  if (typeof params.clientId !== 'string' || !params.clientId) throw invalidRequest('client_id is required');
  if (params.resource !== undefined && (typeof params.resource !== 'string' || !isCanonicalResource(params.resource))) {
    throw invalidTarget();
  }
  const tokenHash = hashSecret(params.refreshToken);
  const clientId = params.clientId;

  const outcome = await retryOnDeadlock(() => db.transaction(async (tx): Promise<{ tokens: TokenResponse; clientPk: string; moved: boolean } | { error: OAuthError; revoked: boolean }> => {
    // Only the token row is locked: the client row is shared by every user of the same app.
    const [token] = await tx.select({
      id: oauthTokens.id,
      kind: oauthTokens.kind,
      grantId: oauthTokens.grantId,
      familyId: oauthTokens.familyId,
      expiresAt: oauthTokens.expiresAt,
      rotatedAt: oauthTokens.rotatedAt,
      revokedAt: oauthTokens.revokedAt,
    })
      .from(oauthTokens)
      .where(eq(oauthTokens.tokenHash, tokenHash))
      .limit(1)
      .for('update');

    const refused = invalidGrant('refresh token is invalid, expired or revoked');
    if (!token || token.kind !== OAUTH_TOKEN_KIND.REFRESH) return { error: refused, revoked: false };
    const [owner] = await tx.select({ clientPk: oauthClients.id, clientId: oauthClients.clientId })
      .from(oauthGrants)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientPk))
      .where(eq(oauthGrants.id, token.grantId))
      .limit(1);
    if (!owner || owner.clientId !== clientId) return { error: invalidGrant('refresh token was issued to another client'), revoked: false };
    if (token.revokedAt !== null) return { error: refused, revoked: false };
    if (token.rotatedAt !== null) {
      const sinceRotation = now.getTime() - token.rotatedAt.getTime();
      if (sinceRotation <= OAUTH_TTL.REFRESH_REUSE_GRACE_SECONDS * 1000) {
        return { error: invalidGrant('refresh token was just used — use the newest one'), revoked: false };
      }
      await endGrant(tx, token.grantId, now);
      return { error: invalidGrant('refresh token was already used — this connection has been revoked'), revoked: true };
    }
    if (token.expiresAt <= now) return { error: refused, revoked: false };

    const grant = await findLiveGrant(tx, token.grantId);
    if (!grant) return { error: invalidGrant('this connection has ended — connect again'), revoked: false };

    const active = await settleActiveOrg(tx, grant);
    if (!active) {
      await endGrant(tx, grant.id, now);
      return { error: invalidGrant(NO_ORGANIZATION_LEFT), revoked: true };
    }

    await tx.update(oauthTokens).set({ rotatedAt: now }).where(eq(oauthTokens.id, token.id));
    return { tokens: await issueTokenPair(tx, grant.id, token.familyId, grant.access, now), clientPk: owner.clientPk, moved: active.moved };
  }));

  if ('error' in outcome) {
    if (outcome.revoked) clearPrincipalCache();
    throw outcome.error;
  }
  if (outcome.moved) clearPrincipalCache();
  touchClient(outcome.clientPk);
  return outcome.tokens;
}

/* ─── Revocation (RFC 7009) ──────────────────────────────── */

/**
 * Revoke an access token, or a refresh token's whole family. Unknown tokens,
 * and tokens of another client, are ignored (the endpoint always answers 200).
 * When the last live refresh family of a connection goes, the connection ends.
 */
export async function revokeToken(params: { token?: unknown; clientId?: unknown }, now = new Date()): Promise<void> {
  if (typeof params.token !== 'string' || !params.token) throw invalidRequest('token is required');
  const tokenHash = hashSecret(params.token);
  const [token] = await db.select({
    id: oauthTokens.id,
    kind: oauthTokens.kind,
    grantId: oauthTokens.grantId,
    familyId: oauthTokens.familyId,
    clientId: oauthClients.clientId,
  })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
    .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientPk))
    .where(eq(oauthTokens.tokenHash, tokenHash))
    .limit(1);
  if (!token) return;
  if (typeof params.clientId === 'string' && params.clientId && params.clientId !== token.clientId) return;

  if (token.kind === OAUTH_TOKEN_KIND.ACCESS) {
    await db.update(oauthTokens).set({ revokedAt: now }).where(and(eq(oauthTokens.id, token.id), isNull(oauthTokens.revokedAt)));
    clearPrincipalCache();
    return;
  }

  await retryOnDeadlock(() => db.transaction(async (tx) => {
    await revokeFamily(tx, token.familyId, now);
    await endGrantIfNoLiveFamily(tx, token.grantId, now);
  }));
  clearPrincipalCache();
}

/* ─── Access-token resolution (used by /mcp) ─────────────── */

/** Who an assistant acts for, resolved from an `hvd_at_` access token. */
export interface OAuthPrincipal {
  kind: 'oauth';
  grantId: string;
  tokenId: string;
  familyId: string;
  userId: string;
  /** `users.token_version`, for the internal session the MCP layer mints. */
  tokenVersion: number;
  /** Membership (`org_members.id`) in the active organization. */
  memberId: string;
  /** The user's current role in the active organization. */
  role: string;
  /** Level chosen at consent. */
  access: OAuthAccess;
  /** min(access, role): what the connection may do right now. */
  effectiveAccess: OAuthAccess;
  /** Level scopes of `effectiveAccess` (`read`, `write`, `admin`). */
  scopes: OAuthScope[];
  activeOrg: { id: string; name: string };
  /** Every organization of the connection (switch_organization targets); use `usableGrantOrgs` for the live list. */
  orgIds: string[];
  client: { id: string; name: string; kind: OAuthClientKind };
  expiresAt: Date;
}

/**
 * Resolve a bearer token presented to `/mcp`. Returns null unless it is a live
 * access token (not expired or revoked) of a live connection (not revoked, the
 * user's `token_version` unchanged) whose active organization still has the
 * membership it was granted through. One indexed join, cached
 * {@link PRINCIPAL_CACHE_TTL_MS} per process; revocations, removals and
 * sign-outs made in this process clear the cache at once.
 */
export async function resolveOAuthAccessToken(raw: string, now = new Date()): Promise<OAuthPrincipal | null> {
  if (!isOAuthAccessToken(raw)) return null;
  const tokenHash = hashSecret(raw);
  const at = now.getTime();

  const cached = principalCache.get(tokenHash);
  if (cached) {
    if (cached.expiresAt > at && cached.oauth === oauthGeneration && cached.session === sessionInvalidationCount()
      && cached.principal.expiresAt.getTime() > at) {
      bumpGrantUsage(cached.principal.grantId);
      return cached.principal;
    }
    principalCache.delete(tokenHash);
  }

  const generation = { oauth: oauthGeneration, session: sessionInvalidationCount() };
  const [row] = await db.select({
    tokenId: oauthTokens.id,
    kind: oauthTokens.kind,
    familyId: oauthTokens.familyId,
    expiresAt: oauthTokens.expiresAt,
    tokenRevokedAt: oauthTokens.revokedAt,
    grantId: oauthGrants.id,
    userId: oauthGrants.userId,
    access: oauthGrants.access,
    activeOrgId: oauthGrants.activeOrgId,
    grantTv: oauthGrants.tokenVersion,
    grantRevokedAt: oauthGrants.revokedAt,
    userTv: users.tokenVersion,
    clientId: oauthClients.clientId,
    clientName: oauthClients.name,
    clientKind: oauthClients.kind,
    memberId: orgMembers.id,
    memberUserId: orgMembers.userId,
    memberOrgId: orgMembers.orgId,
    role: orgMembers.role,
    orgName: organizations.name,
  })
    .from(oauthTokens)
    .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
    .innerJoin(users, eq(users.id, oauthGrants.userId))
    .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientPk))
    .leftJoin(oauthGrantOrgs, and(eq(oauthGrantOrgs.grantId, oauthGrants.id), eq(oauthGrantOrgs.orgId, oauthGrants.activeOrgId)))
    .leftJoin(orgMembers, eq(orgMembers.id, oauthGrantOrgs.memberId))
    .leftJoin(organizations, eq(organizations.id, oauthGrantOrgs.orgId))
    .where(eq(oauthTokens.tokenHash, tokenHash))
    .limit(1);

  if (!row || row.kind !== OAUTH_TOKEN_KIND.ACCESS) return null;
  if (row.tokenRevokedAt !== null || row.expiresAt.getTime() <= at) return null;
  if (row.grantRevokedAt !== null || row.grantTv !== row.userTv) return null;
  if (row.memberId === null || row.role === null || row.orgName === null) return null;
  if (row.memberUserId !== row.userId || row.memberOrgId !== row.activeOrgId) return null;

  const orgRows = await db.select({ orgId: oauthGrantOrgs.orgId })
    .from(oauthGrantOrgs)
    .where(eq(oauthGrantOrgs.grantId, row.grantId))
    .orderBy(asc(oauthGrantOrgs.createdAt), asc(oauthGrantOrgs.orgId));

  const access = row.access as OAuthAccess;
  const effective = effectiveAccess(access, row.role);
  const principal: OAuthPrincipal = {
    kind: 'oauth',
    grantId: row.grantId,
    tokenId: row.tokenId,
    familyId: row.familyId,
    userId: row.userId,
    tokenVersion: row.userTv,
    memberId: row.memberId,
    role: row.role,
    access,
    effectiveAccess: effective,
    scopes: scopesForAccess(effective),
    activeOrg: { id: row.activeOrgId, name: row.orgName },
    orgIds: orgRows.map((org) => org.orgId),
    client: { id: row.clientId, name: row.clientName ?? row.clientId, kind: row.clientKind as OAuthClientKind },
    expiresAt: row.expiresAt,
  };

  if (generation.oauth === oauthGeneration && generation.session === sessionInvalidationCount()) {
    if (principalCache.size >= PRINCIPAL_CACHE_MAX) principalCache.clear();
    principalCache.set(tokenHash, { principal, expiresAt: at + PRINCIPAL_CACHE_TTL_MS, ...generation });
  }
  bumpGrantUsage(principal.grantId);
  return principal;
}

/* ─── Usage timestamps ───────────────────────────────────── */

const USAGE_BUMP_INTERVAL_MS = 60_000;

/**
 * Record that a connection was used (`first_used_at` once, `last_used_at` at
 * most once a minute per process). Fire-and-forget; never throws.
 */
export function bumpGrantUsage(grantId: string, now = new Date()): void {
  const at = now.getTime();
  const previous = lastBump.get(grantId);
  if (previous !== undefined && at - previous < USAGE_BUMP_INTERVAL_MS) return;
  if (lastBump.size >= PRINCIPAL_CACHE_MAX) lastBump.clear();
  lastBump.set(grantId, at);
  db.update(oauthGrants)
    .set({ lastUsedAt: now, firstUsedAt: sql`COALESCE(${oauthGrants.firstUsedAt}, ${now})` })
    .where(eq(oauthGrants.id, grantId))
    .catch(() => lastBump.delete(grantId));
}
