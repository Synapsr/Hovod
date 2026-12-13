import type { FastifyInstance, FastifyRequest } from 'fastify';
import { eq, and, isNull } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod/v3';
import { users, organizations, orgMembers, orgInvitations, apiKeys, ID_LENGTH } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';
import { hashPassword, verifyPassword, signJwt } from '../services/cloud.js';
import { extractCredential, verifySession } from '../middleware/auth.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { hashToken, tokenVersionOf, AUTH_RATE_LIMIT } from './auth.js';
import { appLocaleSchema } from '../services/user-locale.js';

/**
 * Public invitation endpoints (the token in the URL is the credential):
 *
 *   GET  /v1/invitations/:token          → { orgName, email, role, requiresSignup, expiresAt }
 *   POST /v1/invitations/:token/accept   → { token, org } (creates the account when needed)
 *
 * Invitations are created/listed/revoked under /v1/orgs/:orgId/… (routes/orgs.ts).
 */

const tokenParam = z.object({ token: z.string().min(16).max(128) });
const acceptBody = z.object({
  password: z.string().min(8).max(128).optional(),
  name: z.string().min(1).max(255).optional(),
  /** Interface language of a new account (ignored for an existing one). */
  locale: appLocaleSchema.optional(),
}).default({});

async function loadInvitation(rawToken: string) {
  const [invite] = await db.select({
    id: orgInvitations.id,
    // The org id as stored, so the new membership and its token use that spelling.
    orgId: organizations.id,
    email: orgInvitations.email,
    role: orgInvitations.role,
    expiresAt: orgInvitations.expiresAt,
    acceptedAt: orgInvitations.acceptedAt,
    orgName: organizations.name,
    orgSlug: organizations.slug,
  })
    .from(orgInvitations)
    .innerJoin(organizations, eq(orgInvitations.orgId, organizations.id))
    .where(eq(orgInvitations.tokenHash, hashToken(rawToken)))
    .limit(1);

  if (!invite) throw new NotFoundError('This invitation does not exist');
  if (invite.acceptedAt) throw new AppError(410, 'This invitation has already been accepted');
  if (invite.expiresAt.getTime() <= Date.now()) throw new AppError(410, 'This invitation has expired');
  return invite;
}

/**
 * The route is public (the auth hook skips it), but an already signed-in user
 * may accept with their session instead of retyping a password. The session
 * gets the same checks as on any authenticated route (current
 * `token_version`, membership of the org the token was issued for — any org,
 * not necessarily the invitation's), read fresh from the database; anything
 * invalid simply means "not signed in".
 */
async function optionalUserId(request: FastifyRequest): Promise<string | null> {
  const credential = extractCredential(request);
  if (!credential || credential.startsWith('mk_')) return null;
  try {
    return (await verifySession(credential, { fresh: true })).userId;
  } catch {
    return null;
  }
}

export async function invitationRoutes(app: FastifyInstance) {
  /* ─── Preview ────────────────────────────────────────────── */
  app.get<{ Params: z.infer<typeof tokenParam> }>('/v1/invitations/:token', async (request) => {
    const { token } = tokenParam.parse(request.params);
    const invite = await loadInvitation(token);

    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, invite.email)).limit(1);

    return {
      data: {
        orgName: invite.orgName,
        email: invite.email,
        role: invite.role,
        requiresSignup: !existing,
        expiresAt: invite.expiresAt,
      },
    };
  });

  /* ─── Accept ─────────────────────────────────────────────── */
  app.post<{ Params: z.infer<typeof tokenParam> }>('/v1/invitations/:token/accept', { config: AUTH_RATE_LIMIT }, async (request, reply) => {
    const { token } = tokenParam.parse(request.params);
    const body = acceptBody.parse(request.body ?? {});
    const invite = await loadInvitation(token);

    const [existing] = await db.select({ id: users.id, passwordHash: users.passwordHash })
      .from(users).where(eq(users.email, invite.email)).limit(1);

    let userId: string;

    if (existing) {
      // The invite link is also shown to the inviter, so possessing it must not
      // be enough to act as an existing account: require that account's session
      // or its password.
      const sessionUser = await optionalUserId(request);
      const viaSession = sessionUser === existing.id;
      const viaPassword = !!body.password && verifyPassword(body.password, existing.passwordHash);
      if (!viaSession && !viaPassword) {
        throw new AppError(401, 'Sign in as the invited account (or provide its password) to accept this invitation', 'password_required');
      }
      userId = existing.id;
    } else {
      if (!body.password) throw new AppError(400, 'Choose a password to create your account', 'password_required');
      userId = nanoid(ID_LENGTH.USER);
      await db.insert(users).values({
        id: userId,
        email: invite.email,
        passwordHash: hashPassword(body.password),
        name: body.name?.trim() || invite.email.split('@')[0] || null,
        locale: body.locale ?? null,
        // The invitation was delivered to this address.
        emailVerifiedAt: new Date(),
      });
    }

    // Join (idempotent when a membership already exists) and burn the invitation.
    const memberId = await db.transaction(async (tx) => {
      const [member] = await tx.select({ id: orgMembers.id })
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, invite.orgId), eq(orgMembers.userId, userId)))
        .limit(1);
      let id = member?.id;
      if (!id) {
        // Keys the user created during an earlier membership of this org stay
        // revoked: a new membership must not bring them back.
        await tx.delete(apiKeys)
          .where(and(eq(apiKeys.orgId, invite.orgId), eq(apiKeys.createdBy, userId)));
        id = nanoid(ID_LENGTH.MEMBER);
        await tx.insert(orgMembers).values({
          id,
          orgId: invite.orgId,
          userId,
          role: invite.role,
        });
      }
      const [claimed] = await tx.update(orgInvitations)
        .set({ acceptedAt: new Date() })
        .where(and(eq(orgInvitations.id, invite.id), isNull(orgInvitations.acceptedAt)));
      if (claimed.affectedRows === 0) throw new AppError(410, 'This invitation has already been accepted');
      return id;
    });

    const jwt = signJwt({ sub: userId, org: invite.orgId, mid: memberId, tv: await tokenVersionOf(userId) }, env.JWT_SECRET);

    reply.code(existing ? 200 : 201);
    return {
      data: {
        token: jwt,
        created: !existing,
        org: { id: invite.orgId, name: invite.orgName, slug: invite.orgSlug, role: invite.role },
      },
    };
  });
}
