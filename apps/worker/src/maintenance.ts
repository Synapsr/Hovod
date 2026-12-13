/**
 * Periodic housekeeping of the worker, off every request path:
 *
 * - expired `usage_reservations` rows (deleted by primary key in batches, so an
 *   admission never has to range-delete under its org lock);
 * - presigned single-PUT uploads left in the staging prefix (`uploads/`) after
 *   their URL expired without being confirmed — never counted against storage,
 *   so they must not stay;
 * - multipart uploads started under `sources/` and never completed or aborted.
 *
 * Every step is idempotent: several worker replicas may run it at once.
 */
import { AbortMultipartUploadCommand, DeleteObjectsCommand, ListMultipartUploadsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { S3_PATHS, sweepExpiredUsageReservations, type HovodDb } from '@hovod/db';

/** A staging object older than this is abandoned (the upload URL is valid for 1 h; confirm within 6 h). */
export const STAGING_UPLOAD_TTL_MS = 6 * 3_600_000;
/** An unfinished multipart upload older than this is abandoned (parts can be resumed until then). */
export const MULTIPART_UPLOAD_TTL_MS = 7 * 86_400_000;
const MAINTENANCE_EVERY_MS = 3_600_000;
const FIRST_RUN_AFTER_MS = 60_000;

export interface UploadSweep {
  stagingObjects: number;
  multipartUploads: number;
}

/** Delete abandoned staging objects and abort abandoned multipart uploads. */
export async function sweepAbandonedUploads(s3: S3Client, bucket: string, now: Date = new Date()): Promise<UploadSweep> {
  const result: UploadSweep = { stagingObjects: 0, multipartUploads: 0 };

  const stagingCutoff = now.getTime() - STAGING_UPLOAD_TTL_MS;
  let continuationToken: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${S3_PATHS.UPLOADS_PREFIX}/`, ContinuationToken: continuationToken }));
    const stale = (page.Contents ?? [])
      .filter((o) => o.Key && o.LastModified && o.LastModified.getTime() < stagingCutoff)
      .map((o) => ({ Key: o.Key! }));
    if (stale.length > 0) {
      await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: stale, Quiet: true } }));
      result.stagingObjects += stale.length;
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  // Listed without a prefix and filtered here: MinIO only honours a prefix that
  // is a complete object key.
  const multipartCutoff = now.getTime() - MULTIPART_UPLOAD_TTL_MS;
  let keyMarker: string | undefined;
  let uploadIdMarker: string | undefined;
  for (;;) {
    const page = await s3.send(new ListMultipartUploadsCommand({ Bucket: bucket, KeyMarker: keyMarker, UploadIdMarker: uploadIdMarker }));
    for (const upload of page.Uploads ?? []) {
      if (!upload.Key?.startsWith(`${S3_PATHS.SOURCES_PREFIX}/`) || !upload.UploadId) continue;
      if (!upload.Initiated || upload.Initiated.getTime() >= multipartCutoff) continue;
      await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: upload.Key, UploadId: upload.UploadId }))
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
    const swept = await sweepAbandonedUploads(s3, bucket);
    if (swept.stagingObjects || swept.multipartUploads) {
      console.log(`[maintenance] removed ${swept.stagingObjects} abandoned upload(s), aborted ${swept.multipartUploads} multipart upload(s)`);
    }
  } catch (err) {
    console.warn(`[maintenance] upload sweep failed: ${(err as Error).message}`);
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
