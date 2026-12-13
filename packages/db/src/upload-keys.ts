/**
 * Object keys written by the upload endpoints, and the exact shapes the
 * worker's sweep recognises as its own. Anything else in the bucket (another
 * application, another installation, a file put there by hand) never matches
 * and is never touched.
 *
 * - `uploads/{assetId}/{attempt}.mp4` — the staging object of a presigned
 *   single-PUT upload, copied to a source key once confirmed;
 * - `sources/{assetId}/input.{attempt}.mp4` (or `input.mp4` for uploads made
 *   before attempts existed) — a source, or the key of a multipart upload.
 *
 * Asset and attempt ids are nanoids of the lengths in {@link ID_LENGTH}.
 */
import { ID_LENGTH, S3_PATHS } from './constants.js';

const NANOID = '[A-Za-z0-9_-]';
const ASSET_ID = `${NANOID}{${ID_LENGTH.ASSET}}`;
const ATTEMPT_ID = `${NANOID}{${ID_LENGTH.UPLOAD_ATTEMPT}}`;

const STAGING_KEY = new RegExp(`^${S3_PATHS.UPLOADS_PREFIX}/(${ASSET_ID})/${ATTEMPT_ID}\\.mp4$`);
const SOURCE_KEY = new RegExp(`^${S3_PATHS.SOURCES_PREFIX}/(${ASSET_ID})/input(?:\\.${ATTEMPT_ID})?\\.mp4$`);

/** The asset id of a presigned-upload staging key, or `null` for any other key. */
export function stagingKeyAsset(key: string | null | undefined): string | null {
  return key ? STAGING_KEY.exec(key)?.[1] ?? null : null;
}

/** The asset id of a source (or multipart upload) key, or `null` for any other key. */
export function sourceKeyAsset(key: string | null | undefined): string | null {
  return key ? SOURCE_KEY.exec(key)?.[1] ?? null : null;
}
