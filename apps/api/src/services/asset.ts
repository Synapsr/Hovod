import { eq, and, getTableColumns, sql } from 'drizzle-orm';
import { assets, S3_PATHS } from '@hovod/db';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { db, pool } from '../db.js';
import { env, appUrl } from '../env.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import type { AssetListQuery } from './asset-list.js';

export const sourceArchive = sql<string | null>`JSON_UNQUOTE(JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.status'))`;

// Keep lease tokens and retry bookkeeping out of the public system metadata.
export function publicAsset<T extends { sourceArchive: string | null }>(asset: T) {
  if (!asset.sourceArchive || !('metadata' in asset)) return asset;
  // The metadata column decodes JSON on both engines, so it is an object here.
  const metadata: Record<string, unknown> = { ...asset.metadata as object };
  delete metadata.sourceArchive;
  return { ...asset, metadata };
}

/**
 * Find an asset by ID inside an organization, or throw NotFoundError.
 *
 * `orgId` is mandatory: an optional org scope made it too easy to write an
 * endpoint that reads any tenant's asset by id (the playback-info route did
 * exactly that). A missing org is treated like a missing asset — 404, never a
 * leak of whether the id exists.
 */
export async function findAssetOrFail(
  id: string,
  orgId: string | undefined,
  executor: Pick<MySql2Database, 'select'> = db,
) {
  if (!orgId) throw new NotFoundError('Asset not found');

  const [asset] = await executor
    .select({ ...getTableColumns(assets), sourceArchive })
    .from(assets)
    .where(and(eq(assets.id, id), eq(assets.orgId, orgId)))
    .limit(1);
  if (!asset) throw new NotFoundError('Asset not found');
  return asset;
}

/**
 * Serialize delete, enqueue and file publication across API replicas. A named
 * lock leaves the asset row free for foreign keys (e.g. new playback sessions)
 * during storage calls. Use the same connection for all SQL inside the callback.
 */
export async function withAssetWrite<T>(
  request: { params: { id: string }; orgId?: string },
  write: (asset: typeof assets.$inferSelect, connection: MySql2Database) => Promise<T>,
): Promise<T> {
  // Use the canonical id even when the database collation ignores case.
  const { id } = await findAssetOrFail(request.params.id, request.orgId);
  const name = `hovod:asset:${id}`;
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT GET_LOCK(?, 0) AS acquired', [name]);
    if ((rows as { acquired: number }[])[0].acquired !== 1) {
      throw new AppError(409, 'Another asset operation is in progress. Retry shortly.', 'asset_busy');
    }
    const connection = drizzle(conn);
    const asset = await findAssetOrFail(id, request.orgId, connection);
    return await write(asset, connection);
  } finally {
    try {
      await conn.query('SELECT RELEASE_LOCK(?)', [name]);
      conn.release();
    } catch {
      // Never return a session that may still hold a lock to the pool.
      conn.destroy();
    }
  }
}

export function getThumbnailUrl(assetId: string, status: string, customThumbnailKey?: string | null): string | null {
  // Custom thumbnails use a unique, per-upload S3 key (custom-thumbnail-{token}.{ext}),
  // so the URL changes on every replacement — no extra cache-busting needed.
  if (customThumbnailKey) return `${env.S3_PUBLIC_BASE_URL}/${customThumbnailKey}`;
  if (status !== 'ready') return null;
  return `${env.S3_PUBLIC_BASE_URL}/${S3_PATHS.PLAYBACK_PREFIX}/${assetId}/${S3_PATHS.THUMBNAIL}`;
}

export function getPlaybackUrls(assetId: string, playbackId: string) {
  const baseUrl = `${env.S3_PUBLIC_BASE_URL}/${S3_PATHS.PLAYBACK_PREFIX}/${assetId}`;
  return {
    assetId,
    playbackId,
    manifestUrl: `${baseUrl}/${S3_PATHS.MASTER_PLAYLIST}`,
    thumbnailVttUrl: `${baseUrl}/${S3_PATHS.THUMBNAILS_VTT}`,
    playerUrl: `${appUrl}/embed/${playbackId}`,
  };
}

/**
 * Source object key. A direct upload passes its attempt id so every attempt
 * writes its own file (`input.<attempt>.mp4`); the key committed with the
 * `uploaded` status names the only file the worker will read.
 */
export function getSourceKey(assetId: string, attemptId?: string): string {
  return `${S3_PATHS.SOURCES_PREFIX}/${assetId}/${attemptId ? `input.${attemptId}.mp4` : 'input.mp4'}`;
}

const LOCAL_SOURCE_NAME = /^input(?:\.[A-Za-z0-9_-]{1,32})?\.mp4$/;

/**
 * Name of the direct-upload file on the shared volume: the one recorded in the
 * source key (`input.<attempt>.mp4`, or `input.mp4` for older uploads). Null
 * when the key does not name a direct upload of this asset.
 */
export function localSourceName(assetId: string, sourceKey: string | null): string | null {
  const prefix = `${S3_PATHS.SOURCES_PREFIX}/${assetId}/`;
  if (!sourceKey?.startsWith(prefix)) return null;
  const name = sourceKey.slice(prefix.length);
  return LOCAL_SOURCE_NAME.test(name) ? name : null;
}

/**
 * Where a presigned single-PUT upload lands (`uploads/<asset>/<attempt>.mp4`).
 * The URL can be replayed until it expires, so this object is never the
 * source: `upload-complete` copies it to a fresh {@link getSourceKey} key that
 * no URL can write, and the periodic sweep removes what is left here.
 */
export function getUploadStagingKey(assetId: string, attemptId: string): string {
  return `${S3_PATHS.UPLOADS_PREFIX}/${assetId}/${attemptId}.mp4`;
}

/* ─── Keyset pagination ──────────────────────────────────── */

type Sort = AssetListQuery['sort'];
interface AssetCursor {
  key: string | number | null;
  id: string;
}

/** Preserve the original two-element token for newest-first clients. */
export function encodeCursor({ key, id }: AssetCursor, sort: Sort): string {
  const values = sort === '-created_at' ? [key, id] : [sort, key, id];
  return Buffer.from(JSON.stringify(values)).toString('base64url');
}

export function decodeCursor(token: string, sort: Sort): AssetCursor | null {
  try {
    const bytes = Buffer.from(token, 'base64url');
    if (bytes.toString('base64url') !== token) return null;
    const values: unknown = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(values)) return null;
    if (sort !== '-created_at' && values.shift() !== sort) return null;
    if (values.length !== 2) return null;
    const [key, id] = values;
    if (typeof id !== 'string' || !id || id.length > 36) return null;
    switch (sort) {
      case 'created_at':
      case '-created_at': {
        if (typeof key !== 'string') return null;
        const date = new Date(key);
        const year = date.getUTCFullYear();
        if (year < 1970 || year > 2038 || date.toISOString() !== key) return null;
        break;
      }
      case 'title':
      case '-title':
        if (typeof key !== 'string' || [...key].length > 255) return null;
        break;
      case 'duration':
      case '-duration':
        if (key === null) break;
        if (!Number.isSafeInteger(key) || key < 0) return null;
        break;
    }
    return { key, id };
  } catch {
    return null;
  }
}

/**
 * Escape the wildcards of a user-supplied LIKE needle.
 *
 * `%`, `_` and the escape character itself become literals, so searching for
 * "100%" no longer matches every title.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
