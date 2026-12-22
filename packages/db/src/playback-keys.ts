/**
 * Names of the rendition directories under `playback/{assetId}/`.
 *
 * Each processing run writes its own generation (`1080p-av1-V1StGXR8/`), so
 * its segments never overwrite the ones of an earlier run: they are served
 * with a one-year immutable cache, and a viewer may still be reading them.
 * Videos processed before generations existed use the bare quality (`1080p/`).
 */
import { VIDEO_CODECS, VIDEO_RESOLUTIONS, type VideoCodec, type VideoResolution } from './encoding.js';
import { S3_PATHS } from './constants.js';

/** Length of the random id shared by the directories of one processing run. */
export const GENERATION_LENGTH = 8;

const RENDITION_DIR = new RegExp(
  `^(?:${VIDEO_RESOLUTIONS.join('|')})(?:-(?:${VIDEO_CODECS.join('|')})-[A-Za-z0-9_-]{${GENERATION_LENGTH}})?$`,
);

export function renditionDir(quality: VideoResolution, codec: VideoCodec, generation: string): string {
  return `${quality}-${codec}-${generation}`;
}

/**
 * The rendition directory an object of `playback/{assetId}/` belongs to, or
 * `null` for anything else (the master playlist, thumbnails, AI outputs…).
 */
export function renditionDirOfKey(assetId: string, key: string | null | undefined): string | null {
  const prefix = `${S3_PATHS.PLAYBACK_PREFIX}/${assetId}/`;
  if (!key?.startsWith(prefix)) return null;
  const rest = key.slice(prefix.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const dir = rest.slice(0, slash);
  return RENDITION_DIR.test(dir) ? dir : null;
}
