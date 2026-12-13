import path from 'node:path';
import { S3_PATHS } from '@hovod/db';

/**
 * The direct-upload file of an asset on the shared volume: the one named by the
 * `source_key` committed with the upload (`input.<attempt>.mp4`, or `input.mp4`
 * for older uploads). Any other file in the directory belongs to an attempt that
 * did not commit and is never read. Null when the key is not a direct upload.
 */
const LOCAL_SOURCE_NAME = /^input(?:\.[A-Za-z0-9_-]{1,32})?\.mp4$/;

export function localUploadPath(uploadDir: string, assetId: string, sourceKey: string | null): string | null {
  const prefix = `${S3_PATHS.SOURCES_PREFIX}/${assetId}/`;
  if (!sourceKey?.startsWith(prefix)) return null;
  const name = sourceKey.slice(prefix.length);
  return LOCAL_SOURCE_NAME.test(name) ? path.join(uploadDir, assetId, name) : null;
}
