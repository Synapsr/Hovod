import { eq, and } from 'drizzle-orm';
import { assets, S3_PATHS } from '@hovod/db';
import { db } from '../db.js';
import { env, appUrl } from '../env.js';
import { NotFoundError } from '../middleware/error-handler.js';
import type { AssetListQuery } from './asset-list.js';

/**
 * Find an asset by ID inside an organization, or throw NotFoundError.
 *
 * `orgId` is mandatory: an optional org scope made it too easy to write an
 * endpoint that reads any tenant's asset by id (the playback-info route did
 * exactly that). A missing org is treated like a missing asset — 404, never a
 * leak of whether the id exists.
 */
export async function findAssetOrFail(id: string, orgId: string | undefined) {
  if (!orgId) throw new NotFoundError('Asset not found');

  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, id), eq(assets.orgId, orgId)))
    .limit(1);
  if (!asset) throw new NotFoundError('Asset not found');
  return asset;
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

export function getSourceKey(assetId: string): string {
  return `${S3_PATHS.SOURCES_PREFIX}/${assetId}/input.mp4`;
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
