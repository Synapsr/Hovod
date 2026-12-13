import type { Pool, ResultSetHeader } from 'mysql2/promise';
import { MCP_ACTIVITY_RETENTION_DAYS, OAUTH_CLIENT_KIND, OAUTH_TOKEN_KIND, OAUTH_TTL } from './constants.js';

/** Rows removed (or connections ended) by one {@link purgeOAuthState} pass. */
export interface OAuthCleanupSummary {
  codes: number;
  tokens: number;
  endedGrants: number;
  deletedGrants: number;
  clients: number;
  activity: number;
}

const BATCH = 10_000;
const DAY_MS = 86_400_000;
/** A rotated refresh token is kept this long so a late reuse still revokes its family. */
const ROTATED_REFRESH_KEEP_DAYS = 14;
/** Revoked connections stay listed in nobody's dashboard but keep their history until it expires. */
const REVOKED_GRANT_KEEP_DAYS = MCP_ACTIVITY_RETENTION_DAYS;
/** Cached CIMD documents of clients without any connection are dropped this long after their last use (anyone can make Hovod fetch one). */
const UNUSED_CIMD_KEEP_HOURS = 24;

type Queryable = Pick<Pool, 'query'>;

async function run(db: Queryable, sql: string, params: unknown[]): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(sql, params);
  return result.affectedRows;
}

/** Repeat a `DELETE … LIMIT` until it removes fewer rows than a batch. */
async function drain(db: Queryable, sql: string, params: unknown[]): Promise<number> {
  let removed = 0;
  for (;;) {
    const count = await run(db, `${sql} LIMIT ${BATCH}`, params);
    removed += count;
    if (count < BATCH) return removed;
  }
}

/**
 * Daily OAuth housekeeping, run by the worker's analytics cleanup job:
 *
 * - expired authorization codes and tokens, revoked tokens, rotated refresh
 *   tokens past their reuse-detection window;
 * - connections whose user signed out everywhere (or changed password) and
 *   connections left without any organization are ended;
 * - revoked connections are deleted once their activity has expired;
 * - dynamic registrations that never led to a connection within
 *   `OAUTH_TTL.DCR_UNUSED_HOURS`, and unused CIMD documents;
 * - assistant activity older than `MCP_ACTIVITY_RETENTION_DAYS`.
 */
export async function purgeOAuthState(db: Queryable, now: Date = new Date()): Promise<OAuthCleanupSummary> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const summary: OAuthCleanupSummary = { codes: 0, tokens: 0, endedGrants: 0, deletedGrants: 0, clients: 0, activity: 0 };

  summary.codes = await drain(db, 'DELETE FROM oauth_codes WHERE expires_at < ?', [ago(DAY_MS)]);

  summary.tokens += await drain(
    db,
    'DELETE FROM oauth_tokens WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)',
    [ago(DAY_MS), ago(DAY_MS)],
  );
  summary.tokens += await drain(
    db,
    'DELETE FROM oauth_tokens WHERE kind = ? AND rotated_at IS NOT NULL AND rotated_at < ?',
    [OAUTH_TOKEN_KIND.REFRESH, ago(ROTATED_REFRESH_KEEP_DAYS * DAY_MS)],
  );

  // Connections that can no longer work: the user's token_version moved on, or
  // every organization was removed from them. Their tokens go with them.
  summary.endedGrants += await run(
    db,
    `UPDATE oauth_grants g JOIN users u ON u.id = g.user_id
        SET g.revoked_at = ?
      WHERE g.revoked_at IS NULL AND g.token_version <> u.token_version`,
    [now],
  );
  summary.endedGrants += await run(
    db,
    `UPDATE oauth_grants g
        SET g.revoked_at = ?
      WHERE g.revoked_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM oauth_grant_orgs o WHERE o.grant_id = g.id)`,
    [now],
  );
  summary.tokens += await run(
    db,
    `UPDATE oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id
        SET t.revoked_at = ?
      WHERE t.revoked_at IS NULL AND g.revoked_at IS NOT NULL`,
    [now],
  );

  summary.deletedGrants = await drain(
    db,
    'DELETE FROM oauth_grants WHERE revoked_at IS NOT NULL AND revoked_at < ?',
    [ago(REVOKED_GRANT_KEEP_DAYS * DAY_MS)],
  );

  summary.clients += await drain(
    db,
    `DELETE FROM oauth_clients
      WHERE kind = ? AND created_at < ?
        AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_pk = oauth_clients.id)`,
    [OAUTH_CLIENT_KIND.DCR, ago(OAUTH_TTL.DCR_UNUSED_HOURS * 3_600_000)],
  );
  summary.clients += await drain(
    db,
    `DELETE FROM oauth_clients
      WHERE kind = ? AND COALESCE(last_used_at, created_at) < ?
        AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_pk = oauth_clients.id)`,
    [OAUTH_CLIENT_KIND.CIMD, ago(UNUSED_CIMD_KEEP_HOURS * 3_600_000)],
  );

  summary.activity = await drain(
    db,
    'DELETE FROM mcp_activity WHERE created_at < ?',
    [ago(MCP_ACTIVITY_RETENTION_DAYS * DAY_MS)],
  );

  return summary;
}
