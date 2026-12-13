import { and, eq } from 'drizzle-orm';
import { apiKeys, orgMembers, ORG_ROLE, type createDb } from '@hovod/db';

type Database = ReturnType<typeof createDb>['db'];

/** Roles that may change the organization's branding, logo and AI defaults. */
const SETTINGS_MANAGERS: readonly string[] = [ORG_ROLE.OWNER, ORG_ROLE.ADMIN];

/** The 403 message when someone else tries to change them. */
export const SETTINGS_FORBIDDEN_MESSAGE = 'Only organization owners and admins can change these settings';

/** Who sent the request: a signed-in user, or an API key (judged by the user who created it). */
export interface SettingsActor {
  orgId?: string | null;
  userId?: string;
  apiKeyId?: string;
}

/**
 * Whether the actor may change the organization's settings. A user needs the
 * owner or admin role in the org. An API key may when the user who created it
 * is an owner or admin of the org now; a key without a known creator may not.
 */
export async function canManageSettings(database: Database, actor: SettingsActor): Promise<boolean> {
  if (!actor.orgId) return false;

  let userId = actor.userId;
  if (!userId && actor.apiKeyId) {
    const [key] = await database
      .select({ createdBy: apiKeys.createdBy })
      .from(apiKeys)
      .where(and(eq(apiKeys.id, actor.apiKeyId), eq(apiKeys.orgId, actor.orgId)))
      .limit(1);
    userId = key?.createdBy ?? undefined;
  }
  if (!userId) return false;

  const [member] = await database
    .select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, actor.orgId), eq(orgMembers.userId, userId)))
    .limit(1);
  return !!member && SETTINGS_MANAGERS.includes(member.role);
}
