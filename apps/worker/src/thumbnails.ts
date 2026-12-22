import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runFfmpeg, type SourceProbe, type FfmpegCapabilities } from './ffmpeg.js';
import { sharedFilters } from './encoding/filters.js';

/** Base interval between scrubber thumbnails (seconds) */
const BASE_INTERVAL_SEC = 5;
/** Upper bound on the number of tiles in a sprite (the interval grows with duration) */
const MAX_TILES = 400;
const THUMB_WIDTH = 160;
const COLS = 5;
/** JPEG hard limit is 65535 px per dimension — keep a safety margin */
const MAX_SPRITE_DIMENSION = 65_000;

export interface SpriteLayout {
  interval: number;
  count: number;
  cols: number;
  rows: number;
  thumbWidth: number;
  thumbHeight: number;
}

function formatVttTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

/**
 * Computes a sprite layout bounded to MAX_TILES tiles and the JPEG dimension
 * limit. The thumbnail interval scales with duration so very long videos still
 * produce a single, valid sprite.
 */
export function computeSpriteLayout(durationSec: number, srcWidth: number, srcHeight: number): SpriteLayout {
  const duration = Math.max(0, durationSec);

  let thumbHeight = Math.round((THUMB_WIDTH / (srcWidth || 1)) * (srcHeight || 0));
  if (thumbHeight % 2 !== 0) thumbHeight += 1;
  if (thumbHeight <= 0) thumbHeight = 90;
  if (thumbHeight > MAX_SPRITE_DIMENSION) throw new Error('Source aspect ratio is too extreme for a thumbnail sprite');

  const maxRows = Math.max(1, Math.floor(MAX_SPRITE_DIMENSION / thumbHeight));
  const maxTiles = Math.min(MAX_TILES, maxRows * COLS);

  let interval = BASE_INTERVAL_SEC;
  let count = Math.max(1, Math.ceil(duration / interval));
  if (count > maxTiles) {
    interval = Math.ceil(duration / maxTiles);
    count = Math.max(1, Math.ceil(duration / interval));
  }

  return { interval, count, cols: COLS, rows: Math.ceil(count / COLS), thumbWidth: THUMB_WIDTH, thumbHeight };
}

/** Where the sprite of a video is written, relative to its playback root. */
export const spritePath = (outputDir: string) => path.join(outputDir, 'thumbnails', 'sprite.jpg');

/** Writes thumbnails/thumbnails.vtt, the map from times to the tiles of sprite.jpg. */
export async function writeSpriteVtt(outputDir: string, layout: SpriteLayout, durationSec: number): Promise<void> {
  const { interval, count, cols, thumbWidth, thumbHeight } = layout;
  let vtt = 'WEBVTT\n\n';
  for (let i = 0; i < count; i++) {
    const start = i * interval;
    const end = Math.min((i + 1) * interval, durationSec);
    if (end <= start) break;
    const x = (i % cols) * thumbWidth;
    const y = Math.floor(i / cols) * thumbHeight;
    vtt += `${formatVttTime(start)} --> ${formatVttTime(end)}\n`;
    vtt += `sprite.jpg#xywh=${x},${y},${thumbWidth},${thumbHeight}\n\n`;
  }
  await mkdir(path.join(outputDir, 'thumbnails'), { recursive: true });
  await writeFile(path.join(outputDir, 'thumbnails', 'thumbnails.vtt'), vtt, 'utf-8');
}

const POSTER_WIDTH = 640;

/** Poster frame (thumbnail.jpg), taken a quarter of the way in, or at the start when `atStart`. */
export async function extractPoster(
  sourcePath: string,
  outputDir: string,
  source: SourceProbe,
  capabilities: FfmpegCapabilities,
  atStart = false,
): Promise<void> {
  if (source.videoStreamIndex === null) throw new Error('Source has no video stream');
  const position = atStart ? 0 : Math.max(0, Math.floor(source.duration * 0.25));
  const width = Math.min(POSTER_WIDTH, source.width);
  const size = { width, height: Math.max(1, Math.round((width * source.height) / source.width)) };
  await runFfmpeg([
    '-y',
    // Before -i: jumps to the keyframe instead of decoding everything up to it
    '-ss', String(position),
    '-i', sourcePath,
    '-map', `0:${source.videoStreamIndex}`,
    '-an',
    '-frames:v', '1',
    '-vf', sharedFilters(source, capabilities, size, null).join(','),
    '-map_metadata', '-1',
    '-q:v', '2',
    '-update', '1',
    path.join(outputDir, 'thumbnail.jpg'),
  ], { timeoutMs: 2 * 60_000, label: 'poster' });
}
