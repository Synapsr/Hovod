/**
 * Periodic housekeeping of the worker, off every request path:
 *
 * - expired `usage_reservations` rows (deleted by primary key in batches, so an
 *   admission never has to range-delete under its org lock);
 * - renditions replaced by a later processing run (see playback-cleanup.ts);
 * - upload objects of this installation's assets that nothing needs any more:
 *   presigned staging objects (`uploads/{asset}/{attempt}.mp4`) and unfinished
 *   multipart uploads (`sources/{asset}/input.{attempt}.mp4`).
 *
 * The bucket may be shared (with another application, or another Hovod
 * installation), so the upload sweep only ever deletes a key that has exactly
 * one of those shapes (see `@hovod/db` upload-keys) and whose asset is a row of
 * this database; everything else it lists is left alone. Asset ids are random,
 * so another installation's uploads never name one of ours. A staging object or
 * multipart upload is no longer needed once its asset has a source, or once a
 * newer upload attempt replaced it; the attempt the asset still waits for is
 * kept until its TTL. Nothing younger than an upload URL's validity is touched.
 *
 * Every step is idempotent: several worker replicas may run it at once.
 */
import { AbortMultipartUploadCommand, DeleteObjectsCommand, ListMultipartUploadsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { inArray } from 'drizzle-orm';
import { assets, ASSET_STATUS, S3_PATHS, sourceKeyAsset, stagingKeyAsset, sweepExpiredUsageReservations, type HovodDb } from '@hovod/db';
import { sweepReplacedRenditions } from './playback-cleanup.js';

/** Validity of the presigned URLs the API signs: no younger object is ever touched. */
export const UPLOAD_URL_TTL_MS = 3_600_000;
/** The staging object an asset still waits for is abandoned after this (URL valid 1 h; confirm within 6 h). */
export const STAGING_UPLOAD_TTL_MS = 6 * 3_600_000;
/** The multipart upload an asset still waits for is abandoned after this (parts can be resumed until then). */
export const MULTIPART_UPLOAD_TTL_MS = 7 * 86_400_000;
const MAINTENANCE_EVERY_MS = 3_600_000;
const FIRST_RUN_AFTER_MS = 60_000;

export interface UploadSweep {
  stagingObjects: number;
  multipartUploads: number;
}

type AssetUploadState = { status: string; sourceKey: string | null };

/** Status and recorded upload key of those of `ids` that are assets of this database. */
async function assetsOf(db: HovodDb, ids: string[]): Promise<Map<string, AssetUploadState>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.select({ id: assets.id, status: assets.status, sourceKey: assets.sourceKey })
    .from(assets)
    .where(inArray(assets.id, unique));
  return new Map(rows.map((r) => [r.id, { status: r.status, sourceKey: r.sourceKey }]));
}

/**
 * Whether an upload object of an asset of this database may go: never before
 * {@link UPLOAD_URL_TTL_MS}; right after when its asset has a source or records
 * another upload attempt; after `ttlMs` when it is the attempt the asset waits for.
 */
function abandoned(asset: AssetUploadState, key: string, ageMs: number, ttlMs: number): boolean {
  if (ageMs < UPLOAD_URL_TTL_MS) return false;
  const current = asset.status === ASSET_STATUS.CREATED && asset.sourceKey === key;
  return !current || ageMs >= ttlMs;
}

/** Delete abandoned staging objects and abort abandoned multipart uploads of this database's assets. */
export async function sweepAbandonedUploads(db: HovodDb, s3: S3Client, bucket: string, now: Date = new Date()): Promise<UploadSweep> {
  const result: UploadSweep = { stagingObjects: 0, multipartUploads: 0 };

  let continuationToken: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${S3_PATHS.UPLOADS_PREFIX}/`, ContinuationToken: continuationToken }));
    const candidates = (page.Contents ?? []).flatMap((o) => {
      const assetId = stagingKeyAsset(o.Key);
      return assetId && o.LastModified ? [{ key: o.Key!, assetId, ageMs: now.getTime() - o.LastModified.getTime() }] : [];
    });
    const owners = await assetsOf(db, candidates.map((c) => c.assetId));
    const stale = candidates.filter((c) => {
      const asset = owners.get(c.assetId);
      return !!asset && abandoned(asset, c.key, c.ageMs, STAGING_UPLOAD_TTL_MS);
    });
    if (stale.length > 0) {
      const deleted = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: stale.map((c) => ({ Key: c.key })), Quiet: true } }));
      result.stagingObjects += stale.length - (deleted.Errors?.length ?? 0);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  // Listed without a prefix and filtered here: MinIO only honours a prefix that
  // is a complete object key.
  let keyMarker: string | undefined;
  let uploadIdMarker: string | undefined;
  for (;;) {
    const page = await s3.send(new ListMultipartUploadsCommand({ Bucket: bucket, KeyMarker: keyMarker, UploadIdMarker: uploadIdMarker }));
    const candidates = (page.Uploads ?? []).flatMap((u) => {
      const assetId = sourceKeyAsset(u.Key);
      return assetId && u.UploadId && u.Initiated ? [{ key: u.Key!, uploadId: u.UploadId, assetId, ageMs: now.getTime() - u.Initiated.getTime() }] : [];
    });
    const owners = await assetsOf(db, candidates.map((c) => c.assetId));
    for (const c of candidates) {
      const asset = owners.get(c.assetId);
      if (!asset || !abandoned(asset, c.key, c.ageMs, MULTIPART_UPLOAD_TTL_MS)) continue;
      await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: c.key, UploadId: c.uploadId }))
        .then(() => { result.multipartUploads += 1; })
        .catch(() => { /* finished or aborted meanwhile */ });
    }
    if (!page.IsTruncated) break;
    keyMarker = page.NextKeyMarker;
    uploadIdMarker = page.NextUploadIdMarker;
  }

  return result;
}

/** One maintenance pass; failures are logged, never thrown. */
export async function runMaintenance(db: HovodDb, s3: S3Client, bucket: string): Promise<void> {
  try {
    const removed = await sweepExpiredUsageReservations(db);
    if (removed > 0) console.log(`[maintenance] removed ${removed} expired usage reservation(s)`);
  } catch (err) {
    console.warn(`[maintenance] usage reservation sweep failed: ${(err as Error).message}`);
  }
  try {
    const swept = await sweepAbandonedUploads(db, s3, bucket);
    if (swept.stagingObjects || swept.multipartUploads) {
      console.log(`[maintenance] removed ${swept.stagingObjects} abandoned upload(s), aborted ${swept.multipartUploads} multipart upload(s)`);
    }
  } catch (err) {
    console.warn(`[maintenance] upload sweep failed: ${(err as Error).message}`);
  }
  try {
    const removed = await sweepReplacedRenditions(db, s3, bucket);
    if (removed > 0) console.log(`[maintenance] removed ${removed} file(s) of replaced renditions`);
  } catch (err) {
    console.warn(`[maintenance] replaced renditions sweep failed: ${(err as Error).message}`);
  }
}

/** Run {@link runMaintenance} shortly after boot, then every hour (never overlapping). */
export function startMaintenance(db: HovodDb, s3: S3Client, bucket: string): { stop: () => void } {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runMaintenance(db, s3, bucket);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, FIRST_RUN_AFTER_MS);
  const every = setInterval(tick, MAINTENANCE_EVERY_MS);
  first.unref();
  every.unref();
  return { stop: () => { clearTimeout(first); clearInterval(every); } };
}
