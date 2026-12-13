import { desc, eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import { aiJobs, AI_JOB_STATUS, AI_STEP_STATUS, ID_LENGTH } from '@hovod/db';
import type { AssetWriteConnection } from './asset.js';

/** The pool, or the connection an asset write holds. */
type Database = Pick<MySql2Database, 'select' | 'update' | 'insert'>;

export interface TextTrackPaths {
  transcriptPath?: string;
  subtitlesPath?: string;
  chaptersPath?: string;
}

/**
 * Points the asset's newest AI run at text tracks written by hand, so the
 * playback endpoint serves them after a reload. Without a usable run (none, or
 * one that was skipped and is therefore hidden), a completed run is recorded
 * for the tracks that were written; the others are marked skipped.
 */
export async function recordTextTrackPaths(database: Database, assetId: string, paths: TextTrackPaths): Promise<void> {
  const [latest] = await database
    .select({ id: aiJobs.id, status: aiJobs.status })
    .from(aiJobs)
    .where(eq(aiJobs.assetId, assetId))
    .orderBy(desc(aiJobs.createdAt))
    .limit(1);

  if (latest && latest.status !== AI_JOB_STATUS.SKIPPED) {
    await database.update(aiJobs).set(paths).where(eq(aiJobs.id, latest.id));
    return;
  }

  const step = (written: string | undefined) => (written ? AI_STEP_STATUS.COMPLETED : AI_STEP_STATUS.SKIPPED);
  await database.insert(aiJobs).values({
    id: nanoid(ID_LENGTH.AI_JOB),
    assetId,
    status: AI_JOB_STATUS.COMPLETED,
    transcriptionStatus: step(paths.transcriptPath),
    subtitlesStatus: step(paths.subtitlesPath),
    chaptersStatus: step(paths.chaptersPath),
    ...paths,
  });
}

/** A storage ETag as a version string (without its quotes); null when the file does not exist. */
export function etagVersion(etag: string | undefined | null): string | null {
  if (!etag) return null;
  return etag.replace(/^W\//, '').replaceAll('"', '');
}

/**
 * True when a save may go ahead: the caller sent no version (API clients that
 * do not track one), or the version it edited is still the current one
 * (`null` meaning "there was no file").
 */
export function versionMatches(expected: string | null | undefined, current: string | null): boolean {
  if (expected === undefined) return true;
  return expected === current;
}

export class TextTrackLockError extends Error {
  constructor() {
    super('Another save of this video is in progress');
    this.name = 'TextTrackLockError';
  }
}

/**
 * Runs `fn` while holding a per-asset MySQL advisory lock, so the version check
 * and the write of a transcript or chapters file are not interleaved by
 * another save on any replica.
 *
 * `connection` must be a single connection, never the pool: the lock belongs to
 * the session that took it. Pass the one the asset write already holds, so a
 * save never waits for a second pool connection.
 */
export async function withTextTrackLock<T>(
  connection: Pick<AssetWriteConnection, 'execute' | 'discard'>,
  assetId: string,
  fn: () => Promise<T>,
  timeoutSec = 10,
): Promise<T> {
  const name = `hovod_text_track_${assetId}`;
  const [rows] = await connection.execute(sql`SELECT GET_LOCK(${name}, ${timeoutSec}) AS locked`);
  if (Number((rows as unknown as Array<{ locked: number | null }>)[0]?.locked) !== 1) throw new TextTrackLockError();
  try {
    return await fn();
  } finally {
    try {
      const [result] = await connection.execute(sql`SELECT RELEASE_LOCK(${name}) AS released`);
      if (Number((result as unknown as { released: number | null }[])[0]?.released) !== 1) connection.discard();
    } catch {
      connection.discard();
    }
  }
}
