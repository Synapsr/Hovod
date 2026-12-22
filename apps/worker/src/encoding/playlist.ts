/**
 * Reads back what FFmpeg wrote (media playlists, init segments) and writes the
 * master playlist from those measurements.
 */
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VIDEO_CODEC, type VideoCodec } from '@hovod/db';
import { fpsOf, HLS_SEGMENT_SECONDS, type FrameRate } from './ladder.js';

export const AUDIO_CODEC_TAG = 'mp4a.40.2';

export interface MediaPlaylist {
  duration: number;
  /** File name and duration of each segment. */
  segments: { file: string; duration: number }[];
  /** Initialization file of a fragmented MP4 playlist. */
  init: string | null;
}

export function parseMediaPlaylist(content: string): MediaPlaylist {
  const segments: MediaPlaylist['segments'] = [];
  let init: string | null = null;
  let next = 0;
  let duration = 0;
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF:')) {
      const value = parseFloat(line.slice('#EXTINF:'.length));
      next = Number.isFinite(value) ? value : 0;
    } else if (line.startsWith('#EXT-X-MAP:')) {
      init = /URI="([^"]+)"/.exec(line)?.[1] ?? null;
    } else if (line && !line.startsWith('#')) {
      segments.push({ file: line, duration: next });
      duration += next;
      next = 0;
    }
  }
  return { duration, segments, init };
}

/**
 * Peak bitrate as the HLS specification defines it: the highest rate of any
 * run of segments lasting between half and one and a half target durations.
 */
export function peakBandwidth(segments: { bytes: number; duration: number }[], targetDuration = HLS_SEGMENT_SECONDS): number {
  const min = targetDuration * 0.5;
  const max = targetDuration * 1.5;
  let peak = 0;
  for (let i = 0; i < segments.length; i++) {
    let bytes = 0;
    let duration = 0;
    for (let j = i; j < segments.length; j++) {
      bytes += segments[j].bytes;
      duration += segments[j].duration;
      if (duration > max) break;
      if (duration >= min) peak = Math.max(peak, (bytes * 8) / duration);
    }
  }
  if (peak > 0) return Math.round(peak);
  // Shorter than half a segment, or a single very long one: the overall rate.
  const bytes = segments.reduce((sum, s) => sum + s.bytes, 0);
  const duration = segments.reduce((sum, s) => sum + s.duration, 0);
  return duration > 0 ? Math.round((bytes * 8) / duration) : 0;
}

const hex = (byte: number) => byte.toString(16).padStart(2, '0');

/**
 * RFC 6381 codec string read from the decoder configuration in the init
 * segment, so the master playlist states what was really encoded (level
 * included) and never what was asked for.
 */
export function videoCodecTag(init: Buffer, codec: VideoCodec): string | null {
  const box = { [VIDEO_CODEC.H264]: 'avcC', [VIDEO_CODEC.HEVC]: 'hvcC', [VIDEO_CODEC.AV1]: 'av1C' }[codec];
  const at = init.indexOf(box, 0, 'latin1');
  if (at < 0) return null;
  const config = init.subarray(at + 4);

  if (codec === VIDEO_CODEC.H264) {
    if (config.length < 4) return null;
    return `avc1.${hex(config[1])}${hex(config[2])}${hex(config[3])}`;
  }

  if (codec === VIDEO_CODEC.AV1) {
    if (config.length < 3) return null;
    const profile = config[1] >> 5;
    const level = config[1] & 0x1f;
    const tier = config[2] & 0x80 ? 'H' : 'M';
    const depth = config[2] & 0x40 ? (config[2] & 0x20 ? 12 : 10) : 8;
    return `av01.${profile}.${String(level).padStart(2, '0')}${tier}.${String(depth).padStart(2, '0')}`;
  }

  if (config.length < 13) return null;
  const space = ['', 'A', 'B', 'C'][config[1] >> 6];
  const tier = config[1] & 0x20 ? 'H' : 'L';
  let compatibility = config.readUInt32BE(2);
  let reversed = 0;
  for (let i = 0; i < 32; i++) {
    reversed = ((reversed << 1) | (compatibility & 1)) >>> 0;
    compatibility >>>= 1;
  }
  const constraints = [...config.subarray(6, 12)];
  while (constraints.length > 0 && constraints[constraints.length - 1] === 0) constraints.pop();
  return ['hvc1', `${space}${config[1] & 0x1f}`, reversed.toString(16).toUpperCase(), `${tier}${config[12]}`, ...constraints.map((b) => b.toString(16).toUpperCase())].join('.');
}

export interface Measurements {
  duration: number;
  /** Size of the segments and their initialization file. */
  bytes: number;
  bandwidth: number;
  averageBandwidth: number;
  codecTag: string;
}

/** Measures one rendition directory. Throws when FFmpeg left it without a playable stream. */
export async function measureRendition(dir: string, codec: VideoCodec): Promise<Measurements> {
  const playlist = parseMediaPlaylist(await readFile(path.join(dir, 'index.m3u8'), 'utf-8'));
  if (playlist.segments.length === 0 || !playlist.init) throw new Error('FFmpeg produced no segment');
  const init = await readFile(path.join(dir, playlist.init));
  const codecTag = videoCodecTag(init, codec);
  if (!codecTag) throw new Error(`No ${codec} configuration in the initialization segment`);

  const segments = await Promise.all(playlist.segments.map(async ({ file, duration }) => ({
    duration,
    bytes: (await stat(path.join(dir, file))).size,
  })));
  const mediaBytes = segments.reduce((sum, s) => sum + s.bytes, 0);
  return {
    duration: playlist.duration,
    bytes: mediaBytes + init.length,
    bandwidth: peakBandwidth(segments),
    averageBandwidth: playlist.duration > 0 ? Math.round((mediaBytes * 8) / playlist.duration) : 0,
    codecTag,
  };
}

export interface MasterVariant {
  /** Playlist path relative to the master playlist. */
  playlistPath: string;
  codecTag: string;
  hasAudio: boolean;
  width: number;
  height: number;
  frameRate: FrameRate;
  bandwidth: number;
  averageBandwidth: number;
}

/** The master playlist: variants in the order given (players that read only the first must find H.264 there). */
export function renderMasterPlaylist(variants: MasterVariant[]): string {
  // Version 6: EXT-X-MAP in the media playlists.
  let content = '#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-INDEPENDENT-SEGMENTS\n';
  for (const v of variants) {
    content += `#EXT-X-STREAM-INF:${[
      `BANDWIDTH=${Math.max(1, v.bandwidth)}`,
      `AVERAGE-BANDWIDTH=${Math.max(1, v.averageBandwidth)}`,
      `RESOLUTION=${v.width}x${v.height}`,
      `FRAME-RATE=${fpsOf(v.frameRate).toFixed(3)}`,
      `CODECS="${v.hasAudio ? `${v.codecTag},${AUDIO_CODEC_TAG}` : v.codecTag}"`,
    ].join(',')}\n${v.playlistPath}\n`;
  }
  return content;
}

export async function writeMasterPlaylist(file: string, variants: MasterVariant[]): Promise<void> {
  await writeFile(file, renderMasterPlaylist(variants), 'utf-8');
}
