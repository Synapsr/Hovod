import { randomUUID } from 'node:crypto';
import { lstat, open, rm } from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { and, eq, sql } from 'drizzle-orm';
import { assets, ASSET_STATUS, SOURCE_ARCHIVE } from '@hovod/db';
import { localUploadPath } from './source-path.js';
import type { DrizzleInstance } from './types.js';

const MAX_ATTEMPTS = 8;
const LEASE_SECONDS = 180;
const clearArchive = sql`JSON_REMOVE(${assets.metadata}, '$.sourceArchive')`;

export function initialArchiveMetadata(bytes: number | null) {
  if (bytes === null) return clearArchive;
  return sql`JSON_SET(COALESCE(${assets.metadata}, JSON_OBJECT()), '$.sourceArchive',
    JSON_OBJECT('status', ${SOURCE_ARCHIVE.PENDING}, 'bytes', ${bytes}, 'started', UNIX_TIMESTAMP(),
                'attempts', 0, 'due', 0))`;
}

export function archiveTimeoutMs(bytes: number) {
  // Allow ten minutes of overhead plus transfer at 1 MiB/s.
  return 600_000 + Math.ceil(bytes * 1000 / 1024 ** 2);
}

export async function archiveSource(s3: S3Client, bucket: string, key: string, file: string, expectedBytes?: number) {
  const object = { Bucket: bucket, Key: key };
  const local = await lstat(file).catch((err) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (!local) {
    // A previous attempt may have completed before the local volume was lost.
    const head = await s3.send(new HeadObjectCommand(object), { abortSignal: AbortSignal.timeout(30_000) })
      .catch((err) => {
        if (err.$metadata?.httpStatusCode === 404 || err.name === 'NotFound' || err.name === 'NoSuchKey') return null;
        throw err;
      });
    if (!head) return 'missing';
    if (!expectedBytes || head.ContentLength !== expectedBytes) throw new Error('Missing local original and invalid archive size');
    return 'recovered';
  }
  if (!local.isFile() || !local.size || (expectedBytes !== undefined && expectedBytes !== local.size)) {
    throw new Error('Invalid local original');
  }
  const options = { abortSignal: AbortSignal.timeout(archiveTimeoutMs(local.size)) };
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
  return 'uploaded';
}

const pending = and(eq(assets.status, ASSET_STATUS.READY),
  sql`JSON_UNQUOTE(JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.status')) = ${SOURCE_ARCHIVE.PENDING}`);
const due = sql`JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.due') + 0`;
const attempts = sql`JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.attempts') + 0`;
const bytes = sql`JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.bytes') + 0`;

// The due time doubles as a renewable lease. A unique owner fences off stale
// completions even if another replica has reclaimed the same source key.
export async function retryArchives(db: DrizzleInstance, s3: S3Client, bucket: string, uploadDir: string,
  isLive: (id: string) => Promise<boolean>) {
  const [summary] = await db.select({
    count: sql`COUNT(*)`, size: sql`SUM(${bytes})`,
    age: sql`UNIX_TIMESTAMP() - MIN(JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.started') + 0)`,
  }).from(assets).where(pending);
  if (!Number(summary.count)) return;
  console.log(`[worker] Pending source archives: ${summary.count}, oldest ${summary.age}s, ${summary.size} bytes`);

  const eligible = and(pending, sql`${due} <= UNIX_TIMESTAMP()`);
  const candidates = await db.select({ id: assets.id, key: assets.sourceKey, attempts, bytes }).from(assets)
    .where(eligible).orderBy(due, assets.id).limit(5);

  for (const row of candidates) {
    const { id, key } = row;
    // The post-ready transcription may still be reading the original.
    if (await isLive(id)) continue;
    const attempt = Number(row.attempts) + 1;
    const owner = randomUUID();
    const available = and(eq(assets.id, id), eligible, sql`${attempts} = ${attempt - 1}`,
      sql`${assets.sourceKey} <=> ${key}`, sql`${bytes} = ${Number(row.bytes)}`);
    if (attempt > MAX_ATTEMPTS) {
      // The final attempt crashed without recording its result.
      const [expired] = await db.update(assets).set({
        metadata: sql`JSON_SET(${assets.metadata}, '$.sourceArchive.status', ${SOURCE_ARCHIVE.ATTENTION})`,
      }).where(available);
      if (expired.affectedRows) console.error(`[worker] Archive ${id} needs operator attention: final attempt expired`);
      continue;
    }
    const lease = sql`UNIX_TIMESTAMP() + ${LEASE_SECONDS}`;
    const [claim] = await db.update(assets).set({
      metadata: sql`JSON_SET(${assets.metadata}, '$.sourceArchive.owner', ${owner},
        '$.sourceArchive.attempts', ${attempt}, '$.sourceArchive.due', ${lease})`,
    }).where(available);
    if (!claim.affectedRows) continue;

    const owned = and(eq(assets.id, id), pending,
      sql`JSON_UNQUOTE(JSON_EXTRACT(${assets.metadata}, '$.sourceArchive.owner')) = ${owner}`);
    const heartbeat = setInterval(() => {
      db.update(assets).set({ metadata: sql`JSON_SET(${assets.metadata}, '$.sourceArchive.due', ${lease})` })
        .where(owned).catch((err) => console.warn(`[worker] Archive heartbeat failed for ${id}: ${err.message}`));
    }, 60_000);

    // The committed upload file named by the source key (input.<attempt>.mp4)
    const dir = path.join(uploadDir, id);
    const file = localUploadPath(uploadDir, id, key);
    try {
      if (!key || !file) throw new Error('Missing or invalid source key');
      const result = await archiveSource(s3, bucket, key, file, Number(row.bytes));
      const [confirmed] = await db.update(assets).set({ metadata: clearArchive })
        .where(and(owned, eq(assets.sourceKey, key)));
      if (confirmed.affectedRows) {
        if (result === 'missing') console.error(`[worker] Original missing locally and in storage for ${id}`);
        if (result === 'uploaded') {
          // The asset is ready, so no upload can start in this directory: a stray
          // attempt file left behind must not keep it alive forever.
          await rm(dir, { recursive: true, force: true }).catch((err) =>
            console.warn(`[worker] Archive verified for ${id}, local cleanup failed: ${err.message}`));
        }
        continue;
      }
    } catch (err) {
      const delay = Math.min(3600, 60 * 2 ** (attempt - 1));
      const terminal = attempt >= MAX_ATTEMPTS;
      const [failed] = await db.update(assets).set({
        metadata: sql`JSON_SET(JSON_REMOVE(${assets.metadata}, '$.sourceArchive.owner'),
          '$.sourceArchive.status', ${terminal ? SOURCE_ARCHIVE.ATTENTION : SOURCE_ARCHIVE.PENDING},
          '$.sourceArchive.due', UNIX_TIMESTAMP() + ${delay})`,
      }).where(owned);
      if (failed.affectedRows) {
        const message = `[worker] Archive ${id} failed (${attempt}/${MAX_ATTEMPTS}): ${(err as Error).message}`;
        if (terminal) console.error(`${message}. Automatic retries stopped; operator attention required`);
        else console.warn(`${message}. Retaining local original, retry in ${delay}s`);
        continue;
      }
    } finally {
      clearInterval(heartbeat);
    }

    // DELETE can remove the file even between PUT and the final lstat. Losing
    // ownership to another worker or a reprocess must never remove its source.
    const [asset] = await db.select({ id: assets.id }).from(assets).where(eq(assets.id, id));
    if (!asset) {
      await Promise.all([
        rm(dir, { recursive: true, force: true }),
        key && s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })),
      ]).catch((err) => console.error(`[worker] Failed to clean up deleted archive ${id}: ${err.message}`));
    }
  }
}
