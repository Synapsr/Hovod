/**
 * Encodes a short video with the real FFmpeg, scrubber preview included, and
 * checks that its progress is known while it runs. Skipped without an FFmpeg
 * that has the encoders; `npm run build -w @hovod/worker` first.
 */
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENCODING_DEFAULTS, resolveEncoding } from '@hovod/db';
import { encodeRenditions } from '../dist/encoding/encode.js';
import { getAvailableEncoders } from '../dist/encoding/encoders.js';
import { ffprobe, getFfmpegCapabilities } from '../dist/ffmpeg.js';
import { computeSpriteLayout } from '../dist/thumbnails.js';

const DURATION = 40;
const encoders = await getAvailableEncoders();
const capabilities = await getFfmpegCapabilities();
const missing = !encoders.names.has('libx264') || !encoders.names.has('libsvtav1') || !capabilities.encoderStats;

for (const encoder of ['software', ...(encoders.names.has('h264_nvenc') ? ['nvenc'] : [])]) {
  test(`progress is reported all along the encoding (${encoder})`, { skip: missing && 'needs FFmpeg 6 or later with libx264 and libsvtav1' }, async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'encode-real-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const sourcePath = path.join(dir, 'source.mp4');
    const made = spawnSync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=25:duration=${DURATION}`, '-f', 'lavfi', '-i', `sine=duration=${DURATION}`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', sourcePath,
    ]);
    assert.equal(made.status, 0, made.stderr?.toString());

    const source = await ffprobe(sourcePath);
    const file = path.join(dir, 'sprite.jpg');
    const progress = [];
    const renditions = await encodeRenditions({
      sourcePath, source, outputDir: path.join(dir, 'out'), generation: 'Ab3_x-9z',
      settings: resolveEncoding(ENCODING_DEFAULTS, { encoder }), available: encoders, capabilities,
      threads: 2, memoryBudgetMiB: 4_000,
      sprite: { layout: computeSpriteLayout(source.duration, source.width, source.height), file },
      onProgress: (fraction) => progress.push(fraction),
    });
    assert.deepEqual(renditions.map((r) => `${r.quality} ${r.codec}`), ['360p h264', '360p av1']);
    assert.ok((await stat(file)).size > 0, 'the preview is there');
    assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
    const early = progress.filter((f) => f > 0 && f < 0.5);
    assert.ok(early.length >= 3, `positions in the first half: ${early.length} of ${progress.length}`);
    assert.ok(progress.at(-1) > 0.98, `ends at ${progress.at(-1)}`);
  });
}
