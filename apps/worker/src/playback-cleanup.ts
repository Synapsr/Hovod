/**
 * Removes the renditions a new processing run replaced.
 *
 * Every run writes its own directories (see `@hovod/db` playback-keys), so the
 * previous ones stay until this deletes them: a viewer who opened the video
 * before it was processed again can finish watching. Only directories with a
 * name Hovod gives, of a video of this database, are ever touched.
 */
import { DeleteObjectsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { and, eq, gt, inArray, lt, max } from 'drizzle-orm';
import { assets, ASSET_STATUS, jobs, JOB_STATUS, JOB_TYPE, renditionDirOfKey, renditions, S3_PATHS, type HovodDb } from '@hovod/db';

/** How long replaced renditions remain readable. */
export const REPLACED_RENDITIONS_TTL_MS = 6 * 3_600_000;
/** Finished jobs are looked at until this long after, so a stopped worker catches up. */
const LOOK_BACK_MS = 3 * 86_400_000;

/** Deletes the objects of `playback/{assetId}/` whose rendition directory `stale` accepts. */
async function deleteRenditionDirs(
  s3: S3Client, bucket: string, assetId: string, stale: (dir: string, lastModified: Date | undefined) => boolean,
): Promise<number> {
  let deleted = 0;
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: `${S3_PATHS.PLAYBACK_PREFIX}/${assetId}/`, ContinuationToken: token,
    }));
    const keys = (page.Contents ?? []).filter((o) => {
      const dir = renditionDirOfKey(assetId, o.Key);
      return dir !== null && stale(dir, o.LastModified);
    }).map((o) => ({ Key: o.Key! }));
    if (keys.length > 0) {
      const result = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }));
      deleted += keys.length - (result.Errors?.length ?? 0);
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return deleted;
}

/** Removes what a failed run had already uploaded: no playlist points to it. */
export function deleteGeneration(s3: S3Client, bucket: string, assetId: string, generation: string): Promise<number> {
  return deleteRenditionDirs(s3, bucket, assetId, (dir) => dir.endsWith(`-${generation}`));
}

/** Deletes the renditions replaced more than {@link REPLACED_RENDITIONS_TTL_MS} ago. Idempotent. */
export async function sweepReplacedRenditions(db: HovodDb, s3: S3Client, bucket: string, now: Date = new Date()): Promise<number> {
  const replacedBefore = new Date(now.getTime() - REPLACED_RENDITIONS_TTL_MS);
  // Jobs of earlier runs are kept: only the latest one says when the current files took over.
  const lastRun = max(jobs.updatedAt);
  const finished = await db.select({ assetId: jobs.assetId })
    .from(jobs)
    .innerJoin(assets, eq(assets.id, jobs.assetId))
    .where(and(eq(jobs.type, JOB_TYPE.TRANSCODE), eq(jobs.status, JOB_STATUS.COMPLETED), eq(assets.status, ASSET_STATUS.READY)))
    .groupBy(jobs.assetId)
    .having(and(lt(lastRun, replacedBefore), gt(lastRun, new Date(replacedBefore.getTime() - LOOK_BACK_MS))));
  if (finished.length === 0) return 0;

  const current = new Map<string, Set<string>>();
  for (const row of await db.select({ assetId: renditions.assetId, playlistPath: renditions.playlistPath })
    .from(renditions).where(inArray(renditions.assetId, finished.map((f) => f.assetId)))) {
    const dir = renditionDirOfKey(row.assetId, row.playlistPath);
    if (!dir) continue;
    const dirs = current.get(row.assetId) ?? new Set<string>();
    dirs.add(dir);
    current.set(row.assetId, dirs);
  }

  let deleted = 0;
  // No known rendition (being processed again, or an unexpected path): left alone.
  for (const [assetId, dirs] of current) {
    deleted += await deleteRenditionDirs(s3, bucket, assetId, (dir, lastModified) =>
      !dirs.has(dir) && !!lastModified && lastModified < replacedBefore);
  }
  return deleted;
}
