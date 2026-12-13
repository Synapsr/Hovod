import { mcpActivity, MCP_ACTIVITY_OUTCOME, type McpActivityOutcome } from '@hovod/db';
import { db } from '../db.js';
import { cleanLabel } from './crypto.js';

export interface ActivityEntry {
  /** The assistant connection (`OAuthPrincipal.grantId`). */
  grantId: string;
  /** Organization the action was made in (`OAuthPrincipal.activeOrg.id`). */
  orgId: string;
  /** MCP tool name, e.g. `delete_video`. */
  tool: string;
  /** Id of the object acted on (video, member, key…), when there is one. */
  targetId?: string | null;
  /** Its title or name at the time, shown in the dashboard as plain text. */
  targetTitle?: string | null;
  outcome: McpActivityOutcome;
  /** Machine code of a failure (`storage_limit`, `not_found`, HTTP status…). */
  errorCode?: string | null;
}

const OUTCOMES = new Set<string>(Object.values(MCP_ACTIVITY_OUTCOME));

function clip(value: string | null | undefined, max: number): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  return value.slice(0, max);
}

/**
 * Record one write action of an assistant (shown under the connection in the
 * dashboard, kept `MCP_ACTIVITY_RETENTION_DAYS`). Never throws and never
 * delays the tool for long: a bookkeeping failure must not fail the action.
 */
export async function recordActivity(entry: ActivityEntry): Promise<void> {
  try {
    if (!entry.grantId || !entry.orgId || !entry.tool || !OUTCOMES.has(entry.outcome)) return;
    await db.insert(mcpActivity).values({
      grantId: entry.grantId,
      orgId: entry.orgId,
      tool: entry.tool.slice(0, 64),
      targetId: clip(entry.targetId, 64),
      targetTitle: cleanLabel(entry.targetTitle, 255),
      outcome: entry.outcome,
      errorCode: clip(entry.errorCode, 64),
    });
  } catch {
    // The connection or organization may have been deleted meanwhile; nothing to record then.
  }
}
