import { setTimeout as delay } from 'node:timers/promises';
import {
  AbortMultipartUploadCommand, DeleteObjectsCommand, ListMultipartUploadsCommand,
  ListObjectsV2Command, type S3Client,
} from '@aws-sdk/client-s3';

const MAX_ATTEMPTS = 3;

export interface DeleteFailure {
  key: string;
  code?: string;
  message?: string;
}

/** One S3 listing page fits in a single DeleteObjects request (at most 1,000 keys). */
export async function deleteObjects(client: S3Client, bucket: string, prefixes: string[]): Promise<DeleteFailure[]> {
  const failures: DeleteFailure[] = [];
  for (const prefix of prefixes) {
    let token: string | undefined;
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: bucket, Prefix: prefix, ContinuationToken: token, MaxKeys: 1000,
      }));
      let pending = new Set((page.Contents ?? []).map(({ Key }) => {
        if (!Key?.startsWith(prefix)) throw new Error('Invalid object key in storage listing');
        return Key;
      }));

      for (let attempt = 1; attempt <= MAX_ATTEMPTS && pending.size; attempt++) {
        const { Errors = [] } = await client.send(new DeleteObjectsCommand({
          Bucket: bucket, Delete: { Objects: Array.from(pending, Key => ({ Key })), Quiet: true },
        }));
        if (!Errors.length) break;

        const retry = new Set<string>();
        for (const { Key, Code, Message } of Errors) {
          if (!Key || !pending.has(Key)) throw new Error('Unknown key in storage deletion errors');
          if (attempt === MAX_ATTEMPTS) failures.push({ key: Key, code: Code, message: Message });
          else retry.add(Key);
        }
        pending = retry;
        if (pending.size) await delay(100 * 2 ** (attempt - 1));
      }

      if (!page.IsTruncated) break;
      if (!page.NextContinuationToken || page.NextContinuationToken === token) {
        throw new Error('Incomplete storage listing');
      }
      token = page.NextContinuationToken;
    } while (token);
  }
  return failures;
}

/** Prefix matching alone would also abort uploads for keys such as input.mp4.bak. */
export async function abortSourceUploads(client: S3Client, bucket: string, key: string, warn: (err: Error) => void): Promise<void> {
  let keyMarker: string | undefined;
  let uploadMarker: string | undefined;
  for (;;) {
    const page = await client.send(new ListMultipartUploadsCommand({
      Bucket: bucket, Prefix: key, KeyMarker: keyMarker, UploadIdMarker: uploadMarker,
    })).catch((err: unknown) => {
      if (!(err instanceof Error && ['AccessDenied', 'NotImplemented'].includes(err.name))) throw err;
      warn(err);
      return null;
    });
    if (!page) return;
    for (const upload of page.Uploads ?? []) {
      if (upload.Key !== key) continue;
      if (!upload.UploadId) throw new Error('Missing multipart upload id');
      try {
        await client.send(new AbortMultipartUploadCommand({
          Bucket: bucket, Key: key, UploadId: upload.UploadId,
        }));
      } catch (err) {
        if (!(err instanceof Error && err.name === 'NoSuchUpload')) throw err;
      }
    }
    if (!page.IsTruncated) return;
    if (!page.NextKeyMarker || (page.NextKeyMarker === keyMarker && page.NextUploadIdMarker === uploadMarker)) {
      throw new Error('Incomplete multipart upload listing');
    }
    keyMarker = page.NextKeyMarker;
    uploadMarker = page.NextUploadIdMarker;
  }
}
