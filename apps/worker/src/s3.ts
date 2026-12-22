import { createReadStream } from 'node:fs';
import { readdir, lstat } from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from './env.js';

export const s3 = new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
});

const PARALLEL_UPLOADS = 16;
const MAX_RETRIES = 3;

/** MIME types by extension — browsers refuse `<track>` files and Safari refuses HLS manifests served as octet-stream. */
const CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
};

/** MIME type for an uploaded playback file (falls back to octet-stream). */
export function contentTypeFor(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Segments never change once written: each processing run has its own
 * directories. Everything else is written again under the same name.
 */
export function cacheControlFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (path.basename(filePath) === 'download.mp4') return 'public, max-age=300';
  if (ext === '.ts' || ext === '.m4s' || ext === '.mp4') return 'public, max-age=31536000, immutable';
  if (ext === '.m3u8') return 'public, max-age=60';
  if (ext === '.vtt' || ext === '.json') return 'public, max-age=300';
  return 'public, max-age=86400';
}

/**
 * Object ACL applied to playback files. Public-read by default (MinIO / classic
 * S3); disabled with S3_PUBLIC_ACL=false for R2 and ACL-less buckets, where
 * public access must be granted at the bucket level instead.
 */
export const publicAcl: 'public-read' | undefined = env.S3_PUBLIC_ACL ? 'public-read' : undefined;

async function withRetry<T>(fn: () => Promise<T>, retries = MAX_RETRIES): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === retries) throw err;
      const delay = 1000 * Math.pow(2, attempt);
      console.warn(`[s3] Upload failed (attempt ${attempt + 1}/${retries + 1}), retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Unreachable');
}

/** Uploads the listed files under `prefix`, a few at a time. Returns their total size. */
export async function uploadFiles(
  root: string,
  prefix: string,
  entries: string[],
  onProgress?: (fraction: number) => void,
): Promise<number> {
  const resolvedRoot = path.resolve(root) + path.sep;
  const files: { fullPath: string; key: string; size: number }[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(root, entry);

    // Path traversal prevention: ensure file is within root
    if (!fullPath.startsWith(resolvedRoot)) continue;

    // lstat: symlinks are skipped, never followed
    const info = await lstat(fullPath);
    if (!info.isFile()) continue;

    files.push({ fullPath, key: `${prefix}/${entry.replaceAll('\\', '/')}`, size: info.size });
  }

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  let sentBytes = 0;
  let next = 0;
  let failed = false;
  const uploadNext = async (): Promise<void> => {
    while (next < files.length && !failed) {
      const { fullPath, key, size } = files[next++];
      try {
        await withRetry(() => s3.send(new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
          Body: createReadStream(fullPath),
          ContentLength: size,
          ContentType: contentTypeFor(fullPath),
          CacheControl: cacheControlFor(fullPath),
          ...(publicAcl ? { ACL: publicAcl } : {}),
        })));
      } catch (err) {
        failed = true;
        throw err;
      }
      sentBytes += size;
      onProgress?.(totalBytes > 0 ? sentBytes / totalBytes : 1);
    }
  };
  // Settled together: nothing is still uploading when a failure is reported.
  const results = await Promise.allSettled(Array.from({ length: Math.min(PARALLEL_UPLOADS, files.length) }, uploadNext));
  const failure = results.find((r) => r.status === 'rejected');
  if (failure) throw (failure as PromiseRejectedResult).reason;
  return totalBytes;
}

/**
 * Uploads a directory, `last` after everything else: a player that finds the
 * new master playlist always finds what it points to.
 */
export async function uploadDirectory(root: string, prefix: string, last: string, onProgress?: (fraction: number) => void): Promise<void> {
  const entries = (await readdir(root, { recursive: true })).map(String);
  await uploadFiles(root, prefix, entries.filter((e) => e !== last), onProgress);
  await uploadFiles(root, prefix, [last]);
}
