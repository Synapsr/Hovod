import path from 'node:path';
import { runFfmpeg } from '../ffmpeg.js';

/**
 * One downloadable `download.mp4`, repackaged from the given rendition without
 * encoding again (give it the best H.264 one, which every device opens).
 */
export async function createDownloadableMp4(outputDir: string, playlistPath: string, durationSec: number): Promise<void> {
  await runFfmpeg([
    '-y',
    '-i', path.join(outputDir, playlistPath),
    '-map', '0:v:0', '-map', '0:a:0?',
    '-c', 'copy',
    '-map_metadata', '-1',
    '-movflags', '+faststart',
    path.join(outputDir, 'download.mp4'),
  ], { timeoutMs: Math.max(10 * 60_000, durationSec * 1_000), label: 'download' });
}
