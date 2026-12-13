import type { Pool, ResultSetHeader } from 'mysql2/promise';

/**
 * Single-use confirmations of high-impact AI-assistant actions (MCP).
 *
 * The API inserts a confirmation's nonce when it is redeemed, right before
 * the action runs. The primary key decides which redemption is first, on
 * every API replica, and the row outlives restarts of the API and of Redis.
 */

type Queryable = Pick<Pool, 'query'>;

/** Longest id accepted by `mcp_confirmations.id`. */
export const MCP_CONFIRMATION_ID_MAX = 32;

const BATCH = 10_000;
/** Rows outlive their expiry by this much, so a replica whose clock runs late never sees a used confirmation as new. */
const KEEP_AFTER_EXPIRY_MS = 3_600_000;

/**
 * Record a redeemed confirmation. Answers true for the first redemption of
 * `id`, false when it was already recorded; any other database error is
 * thrown, so the caller can refuse to act without knowing.
 */
export async function claimMcpConfirmation(db: Queryable, id: string, expiresAt: Date): Promise<boolean> {
  if (id.length === 0 || id.length > MCP_CONFIRMATION_ID_MAX) throw new RangeError('Invalid confirmation id');
  try {
    await db.query('INSERT INTO mcp_confirmations (id, expires_at) VALUES (?, ?)', [id, expiresAt]);
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ER_DUP_ENTRY') return false;
    throw error;
  }
}

/** Delete confirmations expired for more than an hour (daily cleanup job). Returns the rows removed. */
export async function purgeMcpConfirmations(db: Queryable, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - KEEP_AFTER_EXPIRY_MS);
  let removed = 0;
  for (;;) {
    const [result] = await db.query<ResultSetHeader>(`DELETE FROM mcp_confirmations WHERE expires_at < ? LIMIT ${BATCH}`, [cutoff]);
    removed += result.affectedRows;
    if (result.affectedRows < BATCH) return removed;
  }
}
