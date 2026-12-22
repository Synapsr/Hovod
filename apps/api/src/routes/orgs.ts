import type { FastifyInstance, FastifyRequest } from 'fastify';
import { eq, and, gt, inArray, isNull, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod/v3';
import {
  organizations,
  orgMembers,
  orgInvitations,
  apiKeys,
  settings,
  users,
  ID_LENGTH,
  ORG_ROLE,
  PLAN,
  TOKEN_TTL,
  assertPublicHttpUrl,
  withDeadlockRetry,
  countLimitReached,
  BlockedUrlError,
  type Plan,
} from '@hovod/db';
import { db } from '../db.js';
import { generateApiKey, signJwt, API_KEY_SCOPES, apiKeyScopesFields, readKeyScopes } from '../services/cloud.js';
import { invalidateMembership } from '../middleware/auth.js';
import { env, apiKeySecret, isCloud, appUrl } from '../env.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { startCheckout } from '../services/billing.js';
import { canMutate, getOrgEntitlement, isReadOnlyKey, LimitError, lockOrgEntitlement, type Entitlement } from '../services/entitlements.js';
import { getUsageSummary, countLimitMessage } from '../services/usage.js';
import { sendEmail, invitationTemplate } from '../services/email.js';
import { hashToken, newRawToken, tokenVersionOf, uniqueSlug } from './auth.js';

const ADMINS = [ORG_ROLE.OWNER, ORG_ROLE.ADMIN];

const createKeyBody = z.object({
  name: z.string().min(1).max(255),
  /** `['read']` = GET only. Omitted or `['read','write']` = full access. */
  scopes: z.array(z.enum([API_KEY_SCOPES.READ, API_KEY_SCOPES.WRITE])).min(1).max(2).optional(),
  /** ISO timestamp; must be in the future. */
  expiresAt: z.string().datetime().pipe(z.coerce.date()
      .refine(date => date.getTime() > Date.now(), 'expiresAt must be in the future')
      .refine(date => date.getTime() <= 2_147_483_647_000, 'expiresAt must be on or before 2038-01-19 03:14:07 UTC'))
    .optional(),
});
const createOrgBody = z.object({
  name: z.string().min(1).max(255),
  /** Cloud only: every org has its own subscription. */
  plan: z.enum([PLAN.PRO, PLAN.BUSINESS]).optional(),
});
const updateOrgBody = z.object({
  name: z.string().min(1).max(255).optional(),
  webhookUrl: z.string().url().max(2048).nullable().optional(),
});

/** Ensure the user is a member of the org. */
async function assertMembership(userId: string | undefined, orgId: string) {
  if (!userId) throw new AppError(401, 'Authentication required');
  const [member] = await db.select({ id: orgMembers.id })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  if (!member) throw new NotFoundError('Organization not found');
}

/** Ensure the user has the required role. Returns the user's role. */
async function assertRole(userId: string | undefined, orgId: string, allowedRoles: string[]): Promise<string> {
  if (!userId) throw new AppError(401, 'Authentication required');
  const [member] = await db.select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  if (!member) throw new NotFoundError('Organization not found');
  if (!allowedRoles.includes(member.role)) {
    throw new AppError(403, 'Insufficient permissions');
  }
  return member.role;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Lock the caller's membership of `orgId` until `tx` ends, and return it when
 * it still grants one of `allowedRoles`. The row is locked by primary key, the
 * order a removal takes its locks in (see `endMembership`), so the two queue up
 * instead of deadlocking: a removal running at the same time either waits and
 * then undoes what `tx` wrote, or has already ended the membership. In the org
 * the session was issued for, it must also be that very membership, not a
 * later one (the caller was removed and invited back while the request was in
 * flight).
 */
async function lockOwnMembership(tx: Tx, request: FastifyRequest, orgId: string, allowedRoles: string[]) {
  if (!request.userId) throw new AppError(401, 'Authentication required');
  const [current] = await tx.select({ id: orgMembers.id })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, request.userId)))
    .limit(1);
  const [member] = current
    ? await tx.select({ id: orgMembers.id, orgId: orgMembers.orgId, role: orgMembers.role })
      .from(orgMembers)
      .where(eq(orgMembers.id, current.id))
      .limit(1)
      .for('update')
    : [];
  if (!member) throw new NotFoundError('Organization not found');
  if (member.orgId === request.orgId && member.id !== request.memberId) {
    throw new AppError(401, 'You are no longer a member of this organization — please sign in again');
  }
  if (!allowedRoles.includes(member.role)) throw new AppError(403, 'Insufficient permissions');
  return member;
}

/**
 * End one membership of an org: the membership row and every API key its user
 * created for that org go in one transaction, so a failure part-way can never
 * leave their keys working. The row is locked and re-checked first, so a late
 * request cannot end a newer membership of the same user. Their sessions for
 * the org stop at once in this process (other replicas within the short
 * session cache window). Returns the number of revoked API keys, or null when
 * the membership no longer exists.
 */
async function endMembership(orgId: string, memberId: string): Promise<number | null> {
  const ended = await db.transaction(async (tx) => {
    const [member] = await tx.select({ userId: orgMembers.userId, orgId: orgMembers.orgId, role: orgMembers.role })
      .from(orgMembers)
      .where(and(eq(orgMembers.id, memberId), eq(orgMembers.orgId, orgId)))
      .limit(1)
      .for('update');
    if (!member) return null;
    if (member.role === ORG_ROLE.OWNER) throw new AppError(403, 'Cannot remove the org owner');
    await tx.delete(orgMembers).where(eq(orgMembers.id, memberId));
    const [revoked] = await tx.delete(apiKeys)
      .where(and(eq(apiKeys.orgId, member.orgId), eq(apiKeys.createdBy, member.userId)));
    return { userId: member.userId, orgId: member.orgId, revokedApiKeys: revoked.affectedRows };
  });
  if (!ended) return null;
  // After the commit, with the ids as stored (the cache's keys).
  invalidateMembership(ended.userId, ended.orgId);
  return ended.revokedApiKeys;
}

type Executor = Pick<typeof db, 'select'>;

async function countRows(table: typeof apiKeys | typeof orgMembers, orgId: string, exec: Executor = db): Promise<number> {
  const [row] = await exec.select({ count: sql<number>`COUNT(*)` }).from(table).where(eq(table.orgId, orgId));
  return Number(row?.count ?? 0);
}

/** Keys that can still authenticate: expired keys do not count against the plan limit. */
async function countUsableApiKeys(orgId: string, exec: Executor = db): Promise<number> {
  const [row] = await exec.select({ count: sql<number>`COUNT(*)` })
    .from(apiKeys)
    .where(and(eq(apiKeys.orgId, orgId), sql`(${apiKeys.expiresAt} IS NULL OR ${apiKeys.expiresAt} > ${new Date()})`));
  return Number(row?.count ?? 0);
}

async function countPendingInvitations(orgId: string, exec: Executor = db): Promise<number> {
  const [row] = await exec.select({ count: sql<number>`COUNT(*)` })
    .from(orgInvitations)
    .where(and(eq(orgInvitations.orgId, orgId), isNull(orgInvitations.acceptedAt), gt(orgInvitations.expiresAt, new Date())));
  return Number(row?.count ?? 0);
}

/**
 * Run `fn` in a transaction holding the organization row lock, so a limit
 * check (count) and the insert it guards cannot interleave with another
 * request doing the same: parallel creates cannot overshoot a plan limit.
 * `fn` gets the entitlement read from the locked row (not the cache), so the
 * limits it checks are the plan's as it is now, on every attempt.
 * Inside, read with plain selects (the lock already serialises the org) and
 * write by primary key, so no gap lock is shared with other organizations.
 * `fn` must only touch the database: a deadlock runs it again.
 */
export async function withOrgLock<T>(
  orgId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], locked: Entitlement) => Promise<T>,
): Promise<T> {
  return withDeadlockRetry(() => db.transaction(async (tx) => fn(tx, await lockOrgEntitlement(tx, orgId))));
}

/** Org projection shared by the list / detail endpoints (no Stripe ids, no webhook secret). */
const ORG_COLUMNS = {
  id: organizations.id,
  name: organizations.name,
  slug: organizations.slug,
  ownerId: organizations.ownerId,
  plan: organizations.plan,
  subscriptionStatus: organizations.subscriptionStatus,
  currentPeriodEnd: organizations.currentPeriodEnd,
  cancelAtPeriodEnd: organizations.cancelAtPeriodEnd,
  graceUntil: organizations.graceUntil,
  activatedAt: organizations.activatedAt,
  webhookUrl: organizations.webhookUrl,
  createdAt: organizations.createdAt,
  updatedAt: organizations.updatedAt,
};

export async function orgRoutes(app: FastifyInstance) {
  /* ─── List my orgs ───────────────────────────────────────── */
  app.get('/v1/orgs', async (request) => {
    if (!request.userId) throw new AppError(401, 'Authentication required');

    const rows = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        plan: organizations.plan,
        subscriptionStatus: organizations.subscriptionStatus,
        role: orgMembers.role,
      })
      .from(orgMembers)
      .innerJoin(organizations, eq(orgMembers.orgId, organizations.id))
      .where(eq(orgMembers.userId, request.userId));

    const logos = new Map<string | null, string>();
    if (rows.length > 0) {
      const branding = await db.select({ orgId: settings.orgId, logoKey: settings.logoKey })
        .from(settings).where(inArray(settings.orgId, rows.map((row) => row.id)));
      for (const { orgId, logoKey } of branding) if (logoKey) logos.set(orgId, `${env.S3_PUBLIC_BASE_URL}/${logoKey}`);
    }

    const data = await Promise.all(rows.map(async (row) => ({
      ...row,
      logoUrl: logos.get(row.id) ?? null,
      entitlement: (await getOrgEntitlement(row.id)).mode,
    })));

    return { data };
  });

  /* ─── Create organization ────────────────────────────────── */
  app.post('/v1/orgs', async (request, reply) => {
    if (!request.userId) throw new AppError(401, 'Authentication required');
    const body = createOrgBody.parse(request.body);

    const plan: Plan | null = isCloud ? (body.plan ?? null) : null;
    if (isCloud && !plan) throw new AppError(400, 'Choose a plan (pro or business) for the new organization');

    const orgId = nanoid(ID_LENGTH.ORG);
    const memberId = nanoid(ID_LENGTH.MEMBER);

    // Generate slug from org name
    const slug = await uniqueSlug(
      body.name
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80),
    );

    await db.transaction(async (tx) => {
      await tx.insert(organizations).values({
        id: orgId,
        name: body.name,
        slug,
        ownerId: request.userId!,
        plan,
      });
      await tx.insert(orgMembers).values({
        id: memberId,
        orgId,
        userId: request.userId!,
        role: ORG_ROLE.OWNER,
      });
    });

    // Return a new JWT scoped to the new org so the user switches automatically
    const token = signJwt({ sub: request.userId, org: orgId, mid: memberId, tv: await tokenVersionOf(request.userId) }, env.JWT_SECRET);

    if (!isCloud) {
      reply.code(201);
      return { data: { id: orgId, name: body.name, slug, token } };
    }

    const [me] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, request.userId)).limit(1);
    if (!me) throw new AppError(401, 'Account not found');
    const checkout = await startCheckout(
      { id: orgId, name: body.name, stripeCustomerId: null, ownerId: request.userId },
      plan!,
      { email: me.email, name: me.name, userId: request.userId },
    );

    reply.code(201);
    return { data: { id: orgId, name: body.name, slug, token, checkoutUrl: checkout.url, trial: checkout.trial } };
  });

  /* ─── Update organization ──────────────────────────────── */
  app.patch<{ Params: { orgId: string } }>('/v1/orgs/:orgId', async (request) => {
    // Renaming an org (and pointing its webhook somewhere) is an admin action.
    await assertRole(request.userId, request.params.orgId, ADMINS);
    const body = updateOrgBody.parse(request.body);

    const updates: Partial<typeof organizations.$inferInsert> = {};
    if (body.name) updates.name = body.name;
    if (body.webhookUrl !== undefined) {
      if (body.webhookUrl === null) {
        updates.webhookUrl = null;
      } else {
        // The API POSTs to this URL from inside the network — same SSRF rules as
        // an imported source, plus https so the payload is not sent in the clear.
        try {
          await assertPublicHttpUrl(body.webhookUrl, { requireHttps: true });
        } catch (err) {
          if (err instanceof BlockedUrlError) throw new AppError(400, err.message);
          throw err;
        }
        updates.webhookUrl = body.webhookUrl;
      }
    }

    if (Object.keys(updates).length > 0) {
      await db.update(organizations).set(updates).where(eq(organizations.id, request.params.orgId));
    }

    const [org] = await db.select(ORG_COLUMNS).from(organizations).where(eq(organizations.id, request.params.orgId)).limit(1);
    if (!org) throw new NotFoundError('Organization not found');

    return { data: org };
  });

  /* ─── Get org details ────────────────────────────────────── */
  app.get<{ Params: { orgId: string } }>('/v1/orgs/:orgId', async (request) => {
    await assertMembership(request.userId, request.params.orgId);

    const [org] = await db.select(ORG_COLUMNS).from(organizations).where(eq(organizations.id, request.params.orgId)).limit(1);
    if (!org) throw new NotFoundError('Organization not found');

    const entitlement = await getOrgEntitlement(org.id);
    const usage = await getUsageSummary(org.id, entitlement);

    return { data: { ...org, cancelAtPeriodEnd: !!org.cancelAtPeriodEnd, usage, limits: entitlement.limits, entitlement: entitlement.mode, trial: entitlement.trial } };
  });

  /* ─── Get org usage ──────────────────────────────────────── */
  app.get<{ Params: { orgId: string } }>('/v1/orgs/:orgId/usage', async (request) => {
    await assertMembership(request.userId, request.params.orgId);

    const entitlement = await getOrgEntitlement(request.params.orgId);
    const [usage, apiKeyCount, memberCount, invitationCount] = await Promise.all([
      getUsageSummary(request.params.orgId, entitlement),
      countUsableApiKeys(request.params.orgId),
      countRows(orgMembers, request.params.orgId),
      countPendingInvitations(request.params.orgId),
    ]);

    return {
      data: {
        usage: { ...usage, apiKeys: apiKeyCount, members: memberCount, pendingInvitations: invitationCount },
        limits: entitlement.limits,
        plan: entitlement.plan,
        entitlement: entitlement.mode,
        trial: entitlement.trial,
      },
    };
  });

  /* ─── Create API key ─────────────────────────────────────── */
  app.post<{ Params: { orgId: string } }>('/v1/orgs/:orgId/api-keys', async (request, reply) => {
    // An API key is a bearer credential for the whole org — members cannot mint one.
    await assertRole(request.userId, request.params.orgId, ADMINS);
    const parsed = createKeyBody.safeParse(request.body);
    if (!parsed.success) {
      const issue = parsed.error.issues.find(issue => issue.path[0] === 'expiresAt' && issue.code === 'custom');
      if (issue) throw new AppError(400, issue.message);
      throw parsed.error;
    }
    const body = parsed.data;

    const entitlement = await getOrgEntitlement(request.params.orgId);
    // A session can target another organization where the user is an admin.
    if (!canMutate(entitlement) && !isReadOnlyKey(body)) {
      throw new LimitError('subscription_required', 'subscription_required');
    }

    const expiresAt = body.expiresAt ?? null;

    // Stored scopes are normalised: a key that can write can always read.
    const scopes = body.scopes
      ? (body.scopes.includes(API_KEY_SCOPES.WRITE)
        ? [API_KEY_SCOPES.READ, API_KEY_SCOPES.WRITE]
        : [API_KEY_SCOPES.READ])
      : null;

    const { raw, hash, prefix } = generateApiKey(apiKeySecret);
    const id = nanoid(ID_LENGTH.MEMBER);

    // Plan limit (cloud only — self-host is unlimited), counted and inserted
    // under the org lock. The creator's membership is locked and re-checked
    // with the insert: a removal running at the same time either waits and
    // revokes this key with the others, or has already ended the membership
    // and the key is never stored.
    await withOrgLock(request.params.orgId, async (tx, locked) => {
      const creator = await lockOwnMembership(tx, request, request.params.orgId, ADMINS);
      const keyLimit = locked.limits?.apiKeys ?? null;
      if (keyLimit !== null) {
        const existing = await countUsableApiKeys(request.params.orgId, tx);
        if (countLimitReached(existing, keyLimit)) {
          throw new LimitError('api_keys_limit', countLimitMessage('api_keys', locked, keyLimit));
        }
      }
      await tx.insert(apiKeys).values({
        id,
        orgId: creator.orgId,
        name: body.name,
        keyHash: hash,
        keyPrefix: prefix,
        createdBy: request.userId!,
        expiresAt,
        scopes,
      });
    });

    reply.code(201);
    return { data: { id, name: body.name, key: raw, prefix, scopes, expiresAt: expiresAt?.toISOString() ?? null } };
  });

  /* ─── List API keys ──────────────────────────────────────── */
  app.get<{ Params: { orgId: string } }>('/v1/orgs/:orgId/api-keys', async (request) => {
    await assertMembership(request.userId, request.params.orgId);

    const keys = await db
      .select({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        createdBy: apiKeys.createdBy,
        expiresAt: apiKeys.expiresAt,
        ...apiKeyScopesFields,
        lastUsedAt: apiKeys.lastUsedAt,
        createdAt: apiKeys.createdAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.orgId, request.params.orgId));

    return {
      data: keys.map(({ scopes, scopesSqlNull, ...key }) => ({
        ...key,
        scopes: readKeyScopes({ scopes, scopesSqlNull }),
      })),
    };
  });

  /* ─── Revoke API key ─────────────────────────────────────── */
  app.delete<{ Params: { orgId: string; keyId: string } }>('/v1/orgs/:orgId/api-keys/:keyId', async (request) => {
    await assertRole(request.userId, request.params.orgId, ADMINS);

    const result = await db.delete(apiKeys).where(
      and(eq(apiKeys.id, request.params.keyId), eq(apiKeys.orgId, request.params.orgId)),
    );

    if (result[0].affectedRows === 0) throw new NotFoundError('API key not found');

    return { data: { id: request.params.keyId, deleted: true } };
  });

  /* ═══ Member Management ════════════════════════════════════ */

  const inviteBody = z.object({
    email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
    role: z.enum([ORG_ROLE.ADMIN, ORG_ROLE.MEMBER]).default(ORG_ROLE.MEMBER),
  });

  const updateRoleBody = z.object({
    role: z.enum([ORG_ROLE.ADMIN, ORG_ROLE.MEMBER]),
  });

  /* ─── List members ───────────────────────────────────────── */
  app.get<{ Params: { orgId: string } }>('/v1/orgs/:orgId/members', async (request) => {
    await assertMembership(request.userId, request.params.orgId);

    const members = await db
      .select({
        id: orgMembers.id,
        userId: orgMembers.userId,
        role: orgMembers.role,
        email: users.email,
        name: users.name,
        joinedAt: orgMembers.createdAt,
      })
      .from(orgMembers)
      .innerJoin(users, eq(orgMembers.userId, users.id))
      .where(eq(orgMembers.orgId, request.params.orgId));

    return { data: members };
  });

  /* ─── Invite by email ────────────────────────────────────── */
  app.post<{ Params: { orgId: string } }>('/v1/orgs/:orgId/members/invite', async (request, reply) => {
    const callerRole = await assertRole(request.userId, request.params.orgId, ADMINS);
    const body = inviteBody.parse(request.body);
    const orgId = request.params.orgId;

    // Only owners can assign the admin role
    if (body.role === ORG_ROLE.ADMIN && callerRole !== ORG_ROLE.OWNER) {
      throw new AppError(403, 'Only org owners can assign admin roles');
    }

    // Already a member?
    const [member] = await db.select({ id: orgMembers.id })
      .from(orgMembers)
      .innerJoin(users, eq(orgMembers.userId, users.id))
      .where(and(eq(orgMembers.orgId, orgId), eq(users.email, body.email)))
      .limit(1);
    if (member) throw new AppError(409, 'This person is already a member of the organization');

    const raw = newRawToken();
    const id = nanoid(ID_LENGTH.INVITATION);
    const expiresAt = new Date(Date.now() + TOKEN_TTL.INVITATION_DAYS * 86_400_000);

    await withOrgLock(orgId, async (tx, locked) => {
      // As for API keys: the inviter's membership is locked and re-checked
      // with the insert, so an invitation is never issued on behalf of a
      // membership that has ended.
      const membership = await lockOwnMembership(tx, request, orgId, ADMINS);
      if (body.role === ORG_ROLE.ADMIN && membership.role !== ORG_ROLE.OWNER) {
        throw new AppError(403, 'Only org owners can assign admin roles');
      }

      // A fresh invitation replaces any open one for the same address: found with
      // a plain read under the org lock, deleted by primary key only when there is
      // one (a DELETE by org and email would gap-lock the index that every other
      // organization's first invitation is inserted into).
      const replaced = await tx.select({ id: orgInvitations.id })
        .from(orgInvitations)
        .where(and(eq(orgInvitations.orgId, orgId), eq(orgInvitations.email, body.email), isNull(orgInvitations.acceptedAt)));
      if (replaced.length > 0) {
        await tx.delete(orgInvitations).where(inArray(orgInvitations.id, replaced.map((row) => row.id)));
      }

      // Plan limit: members + open invitations (cloud only, unless the plan sets
      // no member limit), under the org lock.
      const memberLimit = locked.limits?.members ?? null;
      if (memberLimit !== null) {
        const members = await countRows(orgMembers, orgId, tx);
        const pending = await countPendingInvitations(orgId, tx);
        if (countLimitReached(members + pending, memberLimit)) {
          throw new LimitError('members_limit', countLimitMessage('members', locked, memberLimit));
        }
      }

      await tx.insert(orgInvitations).values({
        id,
        orgId: membership.orgId,
        email: body.email,
        role: body.role,
        tokenHash: hashToken(raw),
        invitedBy: request.userId ?? null,
        expiresAt,
      });
    });

    const inviteUrl = `${appUrl}/invite/${raw}`;

    const [[org], [inviter]] = await Promise.all([
      db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)).limit(1),
      db.select({ name: users.name }).from(users).where(eq(users.id, request.userId!)).limit(1),
    ]);
    const email = await sendEmail({
      to: body.email,
      ...invitationTemplate({ orgName: org?.name ?? 'your team', inviterName: inviter?.name ?? null, role: body.role, inviteUrl, expiresAt }),
    });

    reply.code(201);
    return { data: { id, email: body.email, role: body.role, inviteUrl, expiresAt, emailSent: email.sent } };
  });

  /* ─── Pending invitations ────────────────────────────────── */
  app.get<{ Params: { orgId: string } }>('/v1/orgs/:orgId/invitations', async (request) => {
    await assertRole(request.userId, request.params.orgId, ADMINS);

    const rows = await db.select({
      id: orgInvitations.id,
      email: orgInvitations.email,
      role: orgInvitations.role,
      invitedBy: orgInvitations.invitedBy,
      expiresAt: orgInvitations.expiresAt,
      createdAt: orgInvitations.createdAt,
    })
      .from(orgInvitations)
      .where(and(eq(orgInvitations.orgId, request.params.orgId), isNull(orgInvitations.acceptedAt), gt(orgInvitations.expiresAt, new Date())))
      .orderBy(orgInvitations.createdAt);

    return { data: rows };
  });

  /* ─── Revoke invitation ──────────────────────────────────── */
  app.delete<{ Params: { orgId: string; invitationId: string } }>('/v1/orgs/:orgId/invitations/:invitationId', async (request) => {
    await assertRole(request.userId, request.params.orgId, ADMINS);

    const [result] = await db.delete(orgInvitations).where(
      and(eq(orgInvitations.id, request.params.invitationId), eq(orgInvitations.orgId, request.params.orgId), isNull(orgInvitations.acceptedAt)),
    );
    if (result.affectedRows === 0) throw new NotFoundError('Invitation not found');

    return { data: { id: request.params.invitationId, revoked: true } };
  });

  /* ─── Change member role ─────────────────────────────────── */
  app.patch<{ Params: { orgId: string; memberId: string } }>('/v1/orgs/:orgId/members/:memberId', async (request) => {
    const callerRole = await assertRole(request.userId, request.params.orgId, ADMINS);
    const body = updateRoleBody.parse(request.body);

    // Same rule as invitations: only the owner grants the admin role — even to
    // a member who already holds it, so an admin never writes it back over a
    // concurrent demotion. (The owner's own role never changes.)
    if (body.role === ORG_ROLE.ADMIN && callerRole !== ORG_ROLE.OWNER) {
      throw new AppError(403, 'Only org owners can assign admin roles');
    }

    const [target] = await db.select({ role: orgMembers.role })
      .from(orgMembers)
      .where(and(eq(orgMembers.id, request.params.memberId), eq(orgMembers.orgId, request.params.orgId)))
      .limit(1);
    if (!target) throw new NotFoundError('Member not found');
    if (target.role === ORG_ROLE.OWNER) throw new AppError(403, 'Cannot change the owner role');

    if (target.role !== body.role) {
      // Only over the role checked above: a change made in the meantime is
      // reported, never silently overwritten.
      const [updated] = await db.update(orgMembers).set({ role: body.role })
        .where(and(
          eq(orgMembers.id, request.params.memberId),
          eq(orgMembers.orgId, request.params.orgId),
          eq(orgMembers.role, target.role),
        ));
      if (updated.affectedRows === 0) throw new AppError(409, 'This member was changed in the meantime — reload and try again');
    }

    return { data: { id: request.params.memberId, role: body.role } };
  });

  /* ─── Remove member ──────────────────────────────────────── */
  app.delete<{ Params: { orgId: string; memberId: string } }>('/v1/orgs/:orgId/members/:memberId', async (request) => {
    await assertRole(request.userId, request.params.orgId, ADMINS);

    // Their API keys outlive the membership otherwise — a removed member would
    // keep full org access through a key they created before leaving.
    const revokedApiKeys = await endMembership(request.params.orgId, request.params.memberId);
    if (revokedApiKeys === null) throw new NotFoundError('Member not found');

    return { data: { id: request.params.memberId, removed: true, revokedApiKeys } };
  });
}
