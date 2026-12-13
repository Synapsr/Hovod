import { and, asc, desc, eq, inArray, isNull, lt, ne, notInArray, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import {
  mcpActivity,
  oauthClients,
  oauthGrantOrgs,
  oauthGrants,
  orgMembers,
  organizations,
  users,
  OAUTH_ACCESS,
  OAUTH_ID_LENGTH,
  OAUTH_LIMITS,
  OAUTH_TTL,
  ORG_ROLE,
  type OAuthAccess,
  type OAuthClientKind,
} from '@hovod/db';
import { db } from '../db.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { getOrgEntitlement } from '../services/entitlements.js';
import { signPayload, SignedPayloadError, verifySignedPayload } from './crypto.js';
import { OAUTH_ISSUER, requestSigningKey } from './config.js';
import { clientView, findClient, type ClientView } from './clients.js';
import { classifyRedirectUri, matchRedirectUri, redirectDisplayHost, withQuery, type RedirectKind } from './redirect.js';
import { minAccess, requestedAccess, roleMaxAccess } from './levels.js';
import { clearPrincipalCache, findLiveGrant, hasLiveRefreshToken, issueCode, revokeGrantTokens, usableGrantOrgs } from './tokens.js';
import { dbErrno, retryOnDeadlock } from './retry.js';

/* ─── Pending authorization request (signed, no table) ───── */

/** What `/oauth/authorize` validated, carried to the consent screen and back. */
export interface PendingRequest {
  v: 1;
  /** client_id */
  cid: string;
  /** redirect_uri, exactly as requested */
  ru: string;
  /** PKCE S256 challenge */
  cc: string;
  /** requested scopes */
  sc: string[];
  /** resource (canonical MCP URL) */
  rs: string;
  /** state, echoed back */
  st: string | null;
  exp: number;
}

export function signPendingRequest(request: Omit<PendingRequest, 'v' | 'exp'>, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + OAUTH_TTL.PENDING_REQUEST_SECONDS;
  return signPayload({ v: 1, ...request, exp }, requestSigningKey);
}

/** Verify a pending request; throws an {@link AppError} 400 (`oauth_request_invalid` / `oauth_request_expired`). */
export function readPendingRequest(blob: unknown, now = Date.now()): PendingRequest {
  let request: PendingRequest;
  try {
    request = verifySignedPayload<PendingRequest>(blob, requestSigningKey, now);
  } catch (err) {
    if (err instanceof SignedPayloadError && err.reason === 'expired') {
      throw new AppError(400, 'This sign-in request has expired — start again from your assistant', 'oauth_request_expired');
    }
    throw new AppError(400, 'This sign-in request is invalid — start again from your assistant', 'oauth_request_invalid');
  }
  if (request.v !== 1 || typeof request.cid !== 'string' || typeof request.ru !== 'string' || typeof request.cc !== 'string'
    || !Array.isArray(request.sc) || typeof request.rs !== 'string') {
    throw new AppError(400, 'This sign-in request is invalid — start again from your assistant', 'oauth_request_invalid');
  }
  return request;
}

/** The request's client, still registered and still accepting the request's redirect URI. */
async function requestClient(request: PendingRequest) {
  const client = await findClient(request.cid);
  if (!client || !matchRedirectUri(request.ru, client.redirectUris)) {
    throw new AppError(400, 'This app is no longer registered with Hovod — start again from your assistant', 'oauth_client_unknown');
  }
  return client;
}

/* ─── Consent screen API ─────────────────────────────────── */

export interface ConsentOrganization {
  id: string;
  name: string;
  role: string;
  /** Entitlement mode (cloud): `pending` and `readonly` orgs can be connected for reading. */
  entitlement: string;
  /** Highest level this role allows: `admin` for owners and admins, `write` for members. */
  maxAccess: OAuthAccess;
}

export interface ExistingGrant {
  id: string;
  access: OAuthAccess;
  orgIds: string[];
  activeOrgId: string;
  createdAt: Date;
}

export interface ConsentPreview {
  client: ClientView;
  redirect: { uri: string; host: string; kind: RedirectKind };
  /** Upper bound the app asked for (scope); the screen offers nothing above it. */
  requestedAccess: OAuthAccess;
  /** Preselected level: View and edit, unless the app asked for less. */
  defaultAccess: OAuthAccess;
  expiresAt: Date;
  user: { id: string; name: string | null; email: string };
  /** Organization of the dashboard session: preselected. */
  currentOrgId: string;
  organizations: ConsentOrganization[];
  /** This user's live connection with the same app, if any (its organizations can be preselected). */
  existingGrant: ExistingGrant | null;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function userMemberships(userId: string, executor: typeof db | Tx = db) {
  return executor.select({ orgId: orgMembers.orgId, memberId: orgMembers.id, role: orgMembers.role, name: organizations.name })
    .from(orgMembers)
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(eq(orgMembers.userId, userId))
    .orderBy(asc(organizations.name), asc(orgMembers.orgId));
}

async function existingGrantOf(userId: string, clientPk: string): Promise<ExistingGrant | null> {
  const [row] = await db.select({ id: oauthGrants.id })
    .from(oauthGrants)
    .where(and(eq(oauthGrants.userId, userId), eq(oauthGrants.clientPk, clientPk)))
    .limit(1);
  if (!row) return null;
  const grant = await findLiveGrant(db, row.id);
  if (!grant) return null;
  const orgs = await usableGrantOrgs(db, grant.id, userId);
  // Same rule as the decision: a connection without organization or live sign-in starts over.
  if (orgs.length === 0 || !(await hasLiveRefreshToken(db, grant.id))) return null;
  return { id: grant.id, access: grant.access, orgIds: orgs.map((org) => org.orgId), activeOrgId: grant.activeOrgId, createdAt: grant.createdAt };
}

export async function previewConsent(userId: string, currentOrgId: string, blob: unknown): Promise<ConsentPreview> {
  const request = readPendingRequest(blob);
  const client = await requestClient(request);
  const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AppError(401, 'Account not found');

  const memberships = await userMemberships(userId);
  const organizationsList = await Promise.all(memberships.map(async (m): Promise<ConsentOrganization> => ({
    id: m.orgId,
    name: m.name,
    role: m.role,
    entitlement: (await getOrgEntitlement(m.orgId)).mode,
    maxAccess: roleMaxAccess(m.role),
  })));

  const asked = requestedAccess(request.sc);
  const kind = classifyRedirectUri(request.ru);
  return {
    client: clientView(client, request.ru),
    redirect: { uri: request.ru, host: redirectDisplayHost(request.ru), kind: kind.ok ? kind.kind : 'https' },
    requestedAccess: asked,
    defaultAccess: minAccess(OAUTH_ACCESS.WRITE, asked),
    expiresAt: new Date(request.exp * 1000),
    user,
    currentOrgId,
    organizations: organizationsList,
    existingGrant: await existingGrantOf(userId, client.pk),
  };
}

/**
 * A refusal needs no organization: `orgIds` may be empty or absent, and is
 * checked only when the user allows (`oauth_orgs_required`).
 */
export const consentDecisionBody = z.object({
  request: z.string().min(1).max(16_384),
  allow: z.boolean(),
  orgIds: z.array(z.string().min(1).max(36)).max(100).optional(),
  activeOrgId: z.string().min(1).max(36).optional(),
  access: z.enum([OAUTH_ACCESS.READ, OAUTH_ACCESS.WRITE, OAUTH_ACCESS.ADMIN]).optional(),
});

export type ConsentDecision = z.infer<typeof consentDecisionBody>;

/**
 * Record the user's answer. On Allow: re-check every selected membership, cap
 * the level by the role (Full control needs owner or admin in every selected
 * organization) and by what the app asked for, upsert the connection (one per
 * user and app), issue a code and return the redirect carrying `code`, `state`
 * and `iss`. On Cancel: the redirect carries `error=access_denied`.
 */
export async function decideConsent(userId: string, decision: ConsentDecision, now = new Date()): Promise<{ redirectTo: string }> {
  const request = readPendingRequest(decision.request, now.getTime());
  const client = await requestClient(request);

  if (!decision.allow) {
    return {
      redirectTo: withQuery(request.ru, {
        error: 'access_denied',
        error_description: 'The user denied access',
        state: request.st,
        iss: OAUTH_ISSUER,
      }),
    };
  }

  if (!decision.orgIds || decision.orgIds.length === 0) {
    throw new AppError(400, 'Choose at least one organization', 'oauth_orgs_required');
  }
  if (!decision.access) throw new AppError(400, 'Choose an access level', 'oauth_access_required');
  const requested = decision.access;

  let code: string;
  try {
    code = await retryOnDeadlock(() => db.transaction(async (tx) => {
      const [user] = await tx.select({ tokenVersion: users.tokenVersion }).from(users).where(eq(users.id, userId)).limit(1);
      if (!user) throw new AppError(401, 'Account not found');

      // Memberships and roles are read in the transaction that records the answer.
      const memberships = await userMemberships(userId, tx);
      const selected = [...new Set(decision.orgIds)].map((id) => memberships.find((m) => m.orgId === id) ?? memberships.find((m) => m.orgId.toLowerCase() === id.toLowerCase()));
      if (selected.some((m) => m === undefined)) {
        throw new AppError(403, 'You are not a member of every selected organization', 'oauth_org_forbidden');
      }
      const orgs = selected as NonNullable<(typeof selected)[number]>[];
      const uniqueOrgs = orgs.filter((org, index) => orgs.findIndex((other) => other.orgId === org.orgId) === index);
      if (requested === OAUTH_ACCESS.ADMIN && uniqueOrgs.some((org) => roleMaxAccess(org.role) !== OAUTH_ACCESS.ADMIN)) {
        throw new AppError(403, 'Full control needs the owner or admin role in every selected organization', 'oauth_access_exceeds_role');
      }
      const access = minAccess(requested, requestedAccess(request.sc));

      const activeRequested = decision.activeOrgId ?? uniqueOrgs[0]!.orgId;
      const active = uniqueOrgs.find((org) => org.orgId === activeRequested) ?? uniqueOrgs.find((org) => org.orgId.toLowerCase() === activeRequested.toLowerCase());
      if (!active) throw new AppError(400, 'The active organization must be one of the selected organizations', 'oauth_active_org_invalid');

      const [existing] = await tx.select({ id: oauthGrants.id, revokedAt: oauthGrants.revokedAt, tokenVersion: oauthGrants.tokenVersion })
        .from(oauthGrants)
        .where(and(eq(oauthGrants.userId, userId), eq(oauthGrants.clientPk, client.pk)))
        .limit(1)
        .for('update');
      // Still the same connection only while nothing ended it: not revoked, no sign-out since,
      // at least one organization it was granted through, and a sign-in that can still refresh.
      // Otherwise it starts over, and none of its earlier tokens may come back to life.
      const live = existing !== undefined && existing.revokedAt === null && existing.tokenVersion === user.tokenVersion
        && (await usableGrantOrgs(tx, existing.id, userId)).length > 0
        && await hasLiveRefreshToken(tx, existing.id, now);

      if (!live) {
        const [count] = await tx.select({ count: sql<number>`COUNT(*)` })
          .from(oauthGrants)
          .where(and(
            eq(oauthGrants.userId, userId),
            isNull(oauthGrants.revokedAt),
            eq(oauthGrants.tokenVersion, user.tokenVersion),
            existing ? ne(oauthGrants.id, existing.id) : undefined,
            sql`EXISTS (SELECT 1 FROM ${oauthGrantOrgs} WHERE ${oauthGrantOrgs.grantId} = ${oauthGrants.id})`,
          ));
        if (Number(count?.count ?? 0) >= OAUTH_LIMITS.GRANTS_PER_USER) {
          throw new AppError(409, `You already have ${OAUTH_LIMITS.GRANTS_PER_USER} connected assistants — disconnect one first`, 'oauth_grant_limit');
        }
      }

      let grantId: string;
      if (existing) {
        grantId = existing.id;
        if (!live) await revokeGrantTokens(tx, grantId, now);
        await tx.update(oauthGrants).set({
          access,
          activeOrgId: active.orgId,
          tokenVersion: user.tokenVersion,
          revokedAt: null,
          ...(live ? {} : { createdAt: now, firstUsedAt: null, lastUsedAt: null }),
        }).where(eq(oauthGrants.id, grantId));
      } else {
        grantId = nanoid(OAUTH_ID_LENGTH.GRANT);
        await tx.insert(oauthGrants).values({
          id: grantId,
          userId,
          clientPk: client.pk,
          access,
          activeOrgId: active.orgId,
          tokenVersion: user.tokenVersion,
          createdAt: now,
        });
      }

      await tx.delete(oauthGrantOrgs).where(and(
        eq(oauthGrantOrgs.grantId, grantId),
        notInArray(oauthGrantOrgs.orgId, uniqueOrgs.map((org) => org.orgId)),
      ));
      for (const org of uniqueOrgs) {
        await tx.insert(oauthGrantOrgs)
          .values({ grantId, orgId: org.orgId, memberId: org.memberId, createdAt: now })
          .onDuplicateKeyUpdate({ set: { memberId: org.memberId } });
      }

      return issueCode(tx, {
        grantId,
        clientPk: client.pk,
        redirectUri: request.ru,
        codeChallenge: request.cc,
        resource: request.rs,
        scope: request.sc.join(' '),
      }, now);
    }));
  } catch (err) {
    // A membership removed while the answer was being recorded (foreign key), or a concurrent answer for the same app.
    const errno = dbErrno(err);
    if (errno === 1452) throw new AppError(403, 'You are not a member of every selected organization', 'oauth_org_forbidden');
    if (errno === 1062 || errno === 1213 || errno === 1205) throw new AppError(409, 'This connection was changed at the same time — try again', 'oauth_conflict');
    throw err;
  }
  clearPrincipalCache();

  return { redirectTo: withQuery(request.ru, { code, state: request.st, iss: OAUTH_ISSUER }) };
}

/* ─── Connected assistants ───────────────────────────────── */

export interface GrantView {
  id: string;
  client: ClientView;
  access: OAuthAccess;
  /** The organization assistants act on. Organization view: null while another organization is active. */
  activeOrgId: string | null;
  /** Organizations of the connection (for an organization view, only that organization). */
  organizations: { id: string; name: string; role: string; active: boolean }[];
  /** Organization view only: whose connection it is. */
  user?: { id: string; name: string | null; email: string };
  createdAt: Date;
  /** Set on the assistant's first request with a token: "connected". */
  firstUsedAt: Date | null;
  lastUsedAt: Date | null;
}

async function grantViews(where: ReturnType<typeof and>, onlyOrgId: string | null, withUser: boolean): Promise<GrantView[]> {
  const rows = await db.select({
    id: oauthGrants.id,
    access: oauthGrants.access,
    activeOrgId: oauthGrants.activeOrgId,
    createdAt: oauthGrants.createdAt,
    firstUsedAt: oauthGrants.firstUsedAt,
    lastUsedAt: oauthGrants.lastUsedAt,
    userId: users.id,
    userName: users.name,
    userEmail: users.email,
    clientId: oauthClients.clientId,
    clientKind: oauthClients.kind,
    clientName: oauthClients.name,
    redirectUris: oauthClients.redirectUris,
  })
    .from(oauthGrants)
    .innerJoin(users, eq(users.id, oauthGrants.userId))
    .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientPk))
    .where(and(where, isNull(oauthGrants.revokedAt), eq(oauthGrants.tokenVersion, users.tokenVersion)))
    .orderBy(desc(oauthGrants.createdAt), asc(oauthGrants.id));
  if (rows.length === 0) return [];

  const orgRows = await db.select({
    grantId: oauthGrantOrgs.grantId,
    orgId: oauthGrantOrgs.orgId,
    name: organizations.name,
    role: orgMembers.role,
    memberUserId: orgMembers.userId,
  })
    .from(oauthGrantOrgs)
    .innerJoin(orgMembers, eq(orgMembers.id, oauthGrantOrgs.memberId))
    .innerJoin(organizations, eq(organizations.id, oauthGrantOrgs.orgId))
    .where(inArray(oauthGrantOrgs.grantId, rows.map((row) => row.id)))
    .orderBy(asc(oauthGrantOrgs.createdAt), asc(oauthGrantOrgs.orgId));

  const views: GrantView[] = [];
  for (const row of rows) {
    const orgs = orgRows
      .filter((org) => org.grantId === row.id && org.memberUserId === row.userId)
      .filter((org) => onlyOrgId === null || org.orgId === onlyOrgId)
      .map((org) => ({ id: org.orgId, name: org.name, role: org.role, active: org.orgId === row.activeOrgId }));
    if (orgs.length === 0) continue;
    views.push({
      id: row.id,
      client: clientView({ clientId: row.clientId, kind: row.clientKind as OAuthClientKind, name: row.clientName ?? row.clientId, redirectUris: row.redirectUris }),
      access: row.access as OAuthAccess,
      // An organization view never names the connection's other organizations.
      activeOrgId: onlyOrgId === null || row.activeOrgId === onlyOrgId ? row.activeOrgId : null,
      organizations: orgs,
      ...(withUser ? { user: { id: row.userId, name: row.userName, email: row.userEmail } } : {}),
      createdAt: row.createdAt,
      firstUsedAt: row.firstUsedAt,
      lastUsedAt: row.lastUsedAt,
    });
  }
  return views;
}

/** The user's live connections. */
export function listUserGrants(userId: string): Promise<GrantView[]> {
  return grantViews(and(eq(oauthGrants.userId, userId)), null, false);
}

/** Every live connection that covers `orgId`, with its user (owners and admins). */
export function listOrgGrants(orgId: string): Promise<GrantView[]> {
  return grantViews(
    and(sql`EXISTS (SELECT 1 FROM ${oauthGrantOrgs} WHERE ${oauthGrantOrgs.grantId} = ${oauthGrants.id} AND ${oauthGrantOrgs.orgId} = ${orgId})`),
    orgId,
    true,
  );
}

async function roleIn(userId: string, orgId: string): Promise<string | null> {
  const [row] = await db.select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.userId, userId), eq(orgMembers.orgId, orgId)))
    .limit(1);
  return row?.role ?? null;
}

export async function isOrgAdmin(userId: string, orgId: string): Promise<boolean> {
  const role = await roleIn(userId, orgId);
  return role === ORG_ROLE.OWNER || role === ORG_ROLE.ADMIN;
}

/**
 * Disconnect. The connection's owner ends all of it; an owner or admin of the
 * viewer's current organization removes only that organization from someone
 * else's connection (which ends when no organization is left).
 */
export async function deleteGrant(grantId: string, viewer: { userId: string; orgId: string }, now = new Date()) {
  const [grant] = await db.select({ id: oauthGrants.id, userId: oauthGrants.userId })
    .from(oauthGrants)
    .where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)))
    .limit(1);
  if (!grant) throw new NotFoundError('Connection not found');

  if (grant.userId === viewer.userId) {
    await db.transaction(async (tx) => {
      await tx.update(oauthGrants).set({ revokedAt: now }).where(eq(oauthGrants.id, grant.id));
      await revokeGrantTokens(tx, grant.id, now);
    });
    clearPrincipalCache();
    return { id: grant.id, revoked: true, removedOrgId: null };
  }

  if (!(await isOrgAdmin(viewer.userId, viewer.orgId))) throw new NotFoundError('Connection not found');
  const revoked = await db.transaction(async (tx) => {
    const [removed] = await tx.delete(oauthGrantOrgs)
      .where(and(eq(oauthGrantOrgs.grantId, grant.id), eq(oauthGrantOrgs.orgId, viewer.orgId)));
    if (removed.affectedRows === 0) return null;
    const [left] = await tx.select({ count: sql<number>`COUNT(*)` }).from(oauthGrantOrgs).where(eq(oauthGrantOrgs.grantId, grant.id));
    if (Number(left?.count ?? 0) > 0) return false;
    await tx.update(oauthGrants).set({ revokedAt: now }).where(eq(oauthGrants.id, grant.id));
    await revokeGrantTokens(tx, grant.id, now);
    return true;
  });
  if (revoked === null) throw new NotFoundError('Connection not found');
  clearPrincipalCache();
  return { id: grant.id, revoked, removedOrgId: viewer.orgId };
}

/* ─── Organizations of a connection (for the MCP layer) ──── */

/** The connection's organizations that still work, with the user's role and which is active. */
export async function grantOrganizations(grantId: string) {
  const grant = await findLiveGrant(db, grantId);
  if (!grant) return null;
  const orgs = await usableGrantOrgs(db, grantId, grant.userId);
  return {
    activeOrgId: grant.activeOrgId,
    organizations: orgs.map((org) => ({ id: org.orgId, name: org.name, role: org.role, active: org.orgId === grant.activeOrgId })),
  };
}

/** Make another of the connection's organizations the active one (every chat of the connection follows). Null when not allowed. */
export async function switchActiveOrg(grantId: string, orgId: string): Promise<{ id: string; name: string } | null> {
  const grant = await findLiveGrant(db, grantId);
  if (!grant) return null;
  const target = (await usableGrantOrgs(db, grantId, grant.userId)).find((org) => org.orgId === orgId);
  if (!target) return null;
  await db.update(oauthGrants).set({ activeOrgId: target.orgId }).where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)));
  clearPrincipalCache();
  return { id: target.orgId, name: target.name };
}

/* ─── Activity (read side) ───────────────────────────────── */

export interface ActivityView {
  id: string;
  tool: string;
  targetId: string | null;
  targetTitle: string | null;
  outcome: string;
  errorCode: string | null;
  organization: { id: string; name: string };
  createdAt: Date;
}

/** True when the connection covers `orgId`, or acted in it (activity outlives a removed organization). */
async function grantTouchesOrg(grantId: string, orgId: string): Promise<boolean> {
  const [covered] = await db.select({ grantId: oauthGrantOrgs.grantId })
    .from(oauthGrantOrgs)
    .where(and(eq(oauthGrantOrgs.grantId, grantId), eq(oauthGrantOrgs.orgId, orgId)))
    .limit(1);
  if (covered) return true;
  const [acted] = await db.select({ id: mcpActivity.id })
    .from(mcpActivity)
    .where(and(eq(mcpActivity.grantId, grantId), eq(mcpActivity.orgId, orgId)))
    .limit(1);
  return acted !== undefined;
}

/**
 * A connection's recorded actions, newest first. Its owner sees all of them;
 * an owner or admin of the viewer's current organization sees those made in
 * that organization, provided the connection covers it or acted in it. Any
 * other viewer gets the same 404 as for a connection that does not exist.
 */
export async function listGrantActivity(
  grantId: string,
  viewer: { userId: string; orgId: string },
  page: { limit: number; cursor?: string },
) {
  const [grant] = await db.select({ id: oauthGrants.id, userId: oauthGrants.userId })
    .from(oauthGrants)
    .where(eq(oauthGrants.id, grantId))
    .limit(1);
  if (!grant) throw new NotFoundError('Connection not found');
  let onlyOrgId: string | null = null;
  if (grant.userId !== viewer.userId) {
    if (!(await isOrgAdmin(viewer.userId, viewer.orgId)) || !(await grantTouchesOrg(grant.id, viewer.orgId))) {
      throw new NotFoundError('Connection not found');
    }
    onlyOrgId = viewer.orgId;
  }

  const cursor = page.cursor !== undefined && /^\d{1,19}$/.test(page.cursor) ? Number(page.cursor) : null;
  if (page.cursor !== undefined && cursor === null) throw new AppError(400, 'Invalid cursor');

  const rows = await db.select({
    id: mcpActivity.id,
    tool: mcpActivity.tool,
    targetId: mcpActivity.targetId,
    targetTitle: mcpActivity.targetTitle,
    outcome: mcpActivity.outcome,
    errorCode: mcpActivity.errorCode,
    orgId: mcpActivity.orgId,
    orgName: organizations.name,
    createdAt: mcpActivity.createdAt,
  })
    .from(mcpActivity)
    .innerJoin(organizations, eq(organizations.id, mcpActivity.orgId))
    .where(and(
      eq(mcpActivity.grantId, grant.id),
      onlyOrgId === null ? undefined : eq(mcpActivity.orgId, onlyOrgId),
      cursor === null ? undefined : lt(mcpActivity.id, cursor),
    ))
    .orderBy(desc(mcpActivity.id))
    .limit(page.limit + 1);

  const hasMore = rows.length > page.limit;
  const items = rows.slice(0, page.limit);
  const data: ActivityView[] = items.map((row) => ({
    id: String(row.id),
    tool: row.tool,
    targetId: row.targetId,
    targetTitle: row.targetTitle,
    outcome: row.outcome,
    errorCode: row.errorCode,
    organization: { id: row.orgId, name: row.orgName },
    createdAt: row.createdAt,
  }));
  return {
    data,
    pagination: { limit: page.limit, hasMore, nextCursor: hasMore ? String(items[items.length - 1]!.id) : null },
  };
}
