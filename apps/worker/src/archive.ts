import { lstat, open, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { and, eq, or, sql } from 'drizzle-orm';
import { ARCHIVE_PENDING, ARCHIVE_RETRY, assets, ASSET_STATUS } from '@hovod/db';
import type { DrizzleInstance } from './types.js';

const ATTEMPT_MINUTES = 10;

export async function archiveSource(s3: S3Client, bucket: string, key: string, file: string) {
  const local = await lstat(file);
  if (!local.isFile() || !local.size) throw new Error('Invalid local original');
  const object = { Bucket: bucket, Key: key };
  const options = { abortSignal: AbortSignal.timeout(ATTEMPT_MINUTES * 60_000) };
  const handle = await open(file, 'r');
  try {
    await s3.send(new PutObjectCommand({
      ...object, Body: handle.createReadStream(), ContentLength: local.size, ContentType: 'video/mp4',
    }), options);
  } finally {
    await handle.close();
  }
  const head = await s3.send(new HeadObjectCommand(object), options);
  if (head.ContentLength !== local.size) {
    throw new Error(`Archive size mismatch: expected ${local.size}, got ${head.ContentLength}`);
  }
  const current = await lstat(file);
  if (current.ino !== local.ino || current.dev !== local.dev || current.size !== local.size || current.mtimeMs !== local.mtimeMs) {
    throw new Error('Local original changed during archival');
  }
}

/** Claim one row at a time. An interrupted attempt becomes eligible again after its S3 deadline. */
export async function retryArchives(db: DrizzleInstance, s3: S3Client, bucket: string, uploadDir: string,
  isLive: (id: string) => Promise<boolean>) {
  const eligible = and(eq(assets.status, ASSET_STATUS.READY), or(
    eq(assets.errorMessage, ARCHIVE_PENDING),
    and(eq(assets.errorMessage, ARCHIVE_RETRY),
      sql`${assets.updatedAt} < DATE_SUB(NOW(), INTERVAL ${ATTEMPT_MINUTES + 1} MINUTE)`),
  ));
  const pending = await db.select({ id: assets.id, key: assets.sourceKey }).from(assets)
    .where(eligible).orderBy(assets.updatedAt, assets.id).limit(5);

  for (const { id, key } of pending) {
    // The post-ready transcription may still be reading the original.
    if (await isLive(id)) continue;
    const [claim] = await db.update(assets).set({ errorMessage: ARCHIVE_RETRY, updatedAt: sql`NOW()` })
      .where(and(eq(assets.id, id), eligible));
    if (!claim.affectedRows) continue;

    const file = path.join(uploadDir, id, 'input.mp4');
    try {
      if (!key) throw new Error('Missing source key');
      await archiveSource(s3, bucket, key, file);
      const [confirmed] = await db.update(assets).set({ errorMessage: null })
        .where(and(eq(assets.id, id), eq(assets.sourceKey, key), eq(assets.errorMessage, ARCHIVE_RETRY)));
      if (!confirmed.affectedRows) continue;
    } catch (err) {
      console.warn(`[worker] Archive pending for ${id}, retaining local original for retry: ${(err as Error).message}`);
      continue;
    }

    try {
      await unlink(file);
      await rmdir(path.dirname(file));
    } catch (err) {
      console.warn(`[worker] Archive verified for ${id}, local cleanup failed: ${(err as Error).message}`);
    }
  }
}
