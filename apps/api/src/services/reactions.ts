import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { ASSET_STATUS, ID_LENGTH } from '@hovod/db';
import { pool as defaultPool } from '../db.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';

/** Reaction writes per IP and video, in their own bucket (a click is cheap, a script is not). */
export const REACTION_RATE_LIMIT = {
  max: 60,
  timeWindow: '1 minute',
  keyGenerator: (request: { ip: string; params: unknown }) =>
    `reactions:${request.ip}:${(request.params as { playbackId?: string }).playbackId ?? ''}`,
};

export const reactionStateQuery = z.object({
  sessionId: z.string().min(1).max(64).optional(),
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
    'SELECT id, public_settings AS publicSettings FROM assets WHERE playback_id = ? AND status = ? LIMIT 1',
    [playbackId, ASSET_STATUS.READY],
  );
  const asset = rows[0];
  if (!asset) throw new NotFoundError('Playback not found');
  if (readShowComments(asset.publicSettings) === false) {
    throw new AppError(403, 'Comments and reactions are turned off for this video', 'interactions_disabled');
  }
  return { assetId: asset.id as string, playbackId };
}

/** `public_settings` comes back parsed (MySQL JSON) or as text (MariaDB LONGTEXT). */
function readShowComments(raw: unknown): boolean | undefined {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (value && typeof value === 'object' && 'showComments' in value) {
    const flag = (value as { showComments: unknown }).showComments;
    return typeof flag === 'boolean' ? flag : undefined;
  }
  return undefined;
}

/**
 * Add, remove or toggle one viewer's reaction, each in a single statement.
 *
 * - `active: true` adds it (`INSERT IGNORE` against the unique
 *   (playback, session, emoji) index: repeating it is harmless).
 * - `active: false` removes it.
 * - no `active`: toggle. The delete runs first; only when it removed nothing is
 *   the reaction inserted. Two concurrent toggles can therefore never create a
 *   duplicate row, and the counts stay exact.
 */
export async function setReaction(
  target: ReactionTarget,
  sessionId: string,
  emoji: string,
  active: boolean | undefined,
  pool: Pool = defaultPool,
): Promise<ReactionState> {
  const remove = () =>
    pool.query<ResultSetHeader>(
      'DELETE FROM reactions WHERE playback_id = ? AND session_id = ? AND emoji = ?',
      [target.playbackId, sessionId, emoji],
    );
  const add = () =>
    pool.query<ResultSetHeader>(
      'INSERT IGNORE INTO reactions (id, asset_id, playback_id, emoji, session_id) VALUES (?, ?, ?, ?, ?)',
      [nanoid(ID_LENGTH.REACTION), target.assetId, target.playbackId, emoji, sessionId],
    );

  if (active === true) {
    await add();
  } else if (active === false) {
    await remove();
  } else {
    const [removed] = await remove();
    if (removed.affectedRows === 0) await add();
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
