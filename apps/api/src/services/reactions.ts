import { createHash } from 'node:crypto';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { nanoid } from 'nanoid';
import { z } from 'zod/v3';
import { ASSET_STATUS, ID_LENGTH, decodeJsonObject, readPublicSettings } from '@hovod/db';
import { pool as defaultPool } from '../db.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';

/** Reaction writes per IP and video, in their own bucket (a click is cheap, a script is not). */
export const REACTION_RATE_LIMIT = {
  max: 60,
  timeWindow: '1 minute',
  // Playback ids are compared case-insensitively, so one video is one bucket whatever the URL's case.
  keyGenerator: (request: { ip: string; params: unknown }) =>
    `reactions:${request.ip}:${((request.params as { playbackId?: string }).playbackId ?? '').toLowerCase()}`,
};

/**
 * A viewer's reaction id: ASCII letters, digits, `_` and `-` only. The
 * reactions table compares it case-insensitively, and so does the toggle
 * lock (see {@link withReactionLock}); characters the collation folds in
 * other ways (accents, trailing spaces) are refused.
 */
export const reactionSessionId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid session id');

export const reactionStateQuery = z.object({
  sessionId: reactionSessionId.optional(),
});

export interface ReactionState {
  counts: Record<string, number>;
  userReactions: string[];
}

export interface ReactionTarget {
  assetId: string;
  playbackId: string;
}

/**
 * The ready asset behind a playback id, if its public interactions are on.
 * Reactions follow the same switch as comments (`publicSettings.showComments`):
 * when the owner turns them off, reading or writing reactions answers 403.
 */
export async function resolveReactionTarget(playbackId: string, pool: Pool = defaultPool): Promise<ReactionTarget> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, playback_id AS playbackId, public_settings AS publicSettings FROM assets WHERE playback_id = ? AND status = ? LIMIT 1',
    [playbackId, ASSET_STATUS.READY],
  );
  const asset = rows[0];
  if (!asset) throw new NotFoundError('Playback not found');
  // A raw row skips the column decoder (MariaDB returns the JSON as text, older
  // releases double-encoded it): decode it with the one the column uses.
  if (!readPublicSettings(decodeJsonObject(asset.publicSettings)).showComments) {
    throw new AppError(403, 'Comments and reactions are turned off for this video', 'interactions_disabled');
  }
  // The stored spelling, not the request's: the lookup ignores case, and every
  // write and lock must name the video the same way whatever URL was used.
  return { assetId: asset.id as string, playbackId: asset.playbackId as string };
}

/** How long a toggle waits for another toggle of the same reaction to finish. */
const TOGGLE_LOCK_TIMEOUT_SEC = 5;

/**
 * Runs `fn` on one connection while holding a named lock for one viewer's
 * reaction. The lock exists whether or not the reaction row does, so two
 * toggles of the same reaction never read the same state. The key is
 * lowercased so two spellings the unique index treats as equal share one lock,
 * then hashed to stay within the 64 characters MySQL and MariaDB allow.
 */
async function withReactionLock<T>(
  pool: Pool,
  key: [playbackId: string, sessionId: string, emoji: string],
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const name = `hovod_reaction_${createHash('sha256').update(JSON.stringify(key).toLowerCase()).digest('hex').slice(0, 40)}`;
  const conn = await pool.getConnection();
  let reusable = true;
  try {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT GET_LOCK(?, ?) AS locked', [name, TOGGLE_LOCK_TIMEOUT_SEC]);
    if (Number(rows[0]?.locked) !== 1) {
      throw new AppError(503, 'This reaction is busy, please try again');
    }
    try {
      return await fn(conn);
    } finally {
      // A connection that may still hold the lock must never go back to the pool.
      await conn.query('SELECT RELEASE_LOCK(?)', [name]).catch(() => { reusable = false; });
    }
  } finally {
    if (reusable) conn.release();
    else conn.destroy();
  }
}

/**
 * Add, remove or toggle one viewer's reaction.
 *
 * - `active: true` adds it in one statement (`INSERT IGNORE` against the
 *   unique (playback, session, emoji) index: repeating it is harmless).
 * - `active: false` removes it in one statement (repeating it is harmless).
 * - no `active`: toggle. The read and the change run under a per-reaction
 *   lock, so concurrent toggles apply one after the other: an even number of
 *   them leaves the reaction as it was, an odd number flips it.
 */
export async function setReaction(
  target: ReactionTarget,
  sessionId: string,
  emoji: string,
  active: boolean | undefined,
  pool: Pool = defaultPool,
): Promise<ReactionState> {
  const remove = (db: Pool | PoolConnection) =>
    db.query<ResultSetHeader>(
      'DELETE FROM reactions WHERE playback_id = ? AND session_id = ? AND emoji = ?',
      [target.playbackId, sessionId, emoji],
    );
  const add = (db: Pool | PoolConnection) =>
    db.query<ResultSetHeader>(
      'INSERT IGNORE INTO reactions (id, asset_id, playback_id, emoji, session_id) VALUES (?, ?, ?, ?, ?)',
      [nanoid(ID_LENGTH.REACTION), target.assetId, target.playbackId, emoji, sessionId],
    );

  if (active === true) {
    await add(pool);
  } else if (active === false) {
    await remove(pool);
  } else {
    await withReactionLock(pool, [target.playbackId, sessionId, emoji], async (conn) => {
      const [removed] = await remove(conn);
      if (removed.affectedRows === 0) await add(conn);
    });
  }
  return getReactionState(target.playbackId, sessionId, pool);
}

/** Counts per emoji for a video, and the emojis this viewer selected. */
export async function getReactionState(
  playbackId: string,
  sessionId: string | undefined,
  pool: Pool = defaultPool,
): Promise<ReactionState> {
  const [countRows] = await pool.query<RowDataPacket[]>(
    'SELECT emoji, COUNT(*) AS n FROM reactions WHERE playback_id = ? GROUP BY emoji',
    [playbackId],
  );
  const counts: Record<string, number> = {};
  for (const row of countRows) counts[row.emoji as string] = Number(row.n);

  let userReactions: string[] = [];
  if (sessionId) {
    const [mine] = await pool.query<RowDataPacket[]>(
      'SELECT emoji FROM reactions WHERE playback_id = ? AND session_id = ? ORDER BY emoji',
      [playbackId, sessionId],
    );
    userReactions = mine.map((row) => row.emoji as string);
  }
  return { counts, userReactions };
}
