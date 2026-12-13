import { and, eq } from 'drizzle-orm';
import { apiKeys, comments, orgMembers, ORG_ROLE, type createDb } from '@hovod/db';

type Database = ReturnType<typeof createDb>['db'];

/** Roles allowed to remove viewers' comments. */
export const COMMENT_MODERATOR_ROLES: readonly string[] = [ORG_ROLE.OWNER, ORG_ROLE.ADMIN];

export interface ModerationCaller {
  orgId: string;
  /** Set for a dashboard session (JWT). */
  userId?: string;
  /** Set when the request authenticated with an API key. */
  apiKeyId?: string;
}

async function roleOf(database: Database, orgId: string, userId: string): Promise<string | null> {
  const [member] = await database.select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  return member?.role ?? null;
}

/**
 * Owners and admins moderate comments. A session is checked against the user's
 * current role; an API key against its creator's current role (keys are created
 * by owners and admins). A key without a recorded creator predates members and
 * is an organization-wide credential that may already delete the video itself.
 */
export async function canModerateComments(database: Database, caller: ModerationCaller): Promise<boolean> {
  if (caller.userId) {
    const role = await roleOf(database, caller.orgId, caller.userId);
    return role !== null && COMMENT_MODERATOR_ROLES.includes(role);
  }
  if (caller.apiKeyId) {
    const [key] = await database.select({ createdBy: apiKeys.createdBy })
      .from(apiKeys)
      .where(and(eq(apiKeys.id, caller.apiKeyId), eq(apiKeys.orgId, caller.orgId)))
      .limit(1);
    if (!key) return false;
    if (!key.createdBy) return true;
    const role = await roleOf(database, caller.orgId, key.createdBy);
    return role !== null && COMMENT_MODERATOR_ROLES.includes(role);
  }
  return false;
}

/** Deletes one comment of one asset. False when no such comment belongs to that asset. */
export async function deleteAssetComment(database: Database, assetId: string, commentId: string): Promise<boolean> {
  const [row] = await database.select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.assetId, assetId)))
    .limit(1);
  if (!row) return false;
  await database.delete(comments).where(and(eq(comments.id, commentId), eq(comments.assetId, assetId)));
  return true;
}
