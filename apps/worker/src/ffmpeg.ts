import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import type { FrameRate } from './encoding/ladder.js';

const capture = promisify(execFile);
// This input option must precede each -i if a command ever takes multiple inputs.
const LOCAL_INPUT = ['-protocol_whitelist', 'file'];

const DEFAULT_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour default
const STDERR_RING_SIZE = 40;
const MAX_ERROR_LENGTH = 900;
const PROGRESS_LOG_INTERVAL_MS = 10_000;
/** Scheduling priority of FFmpeg: below the API, the database and this process. */
const FFMPEG_NICENESS = 10;

export interface FfmpegProgress {
  /** Position reached in the output, in seconds. */
  seconds: number;
}

export interface RunFfmpegOptions {
  timeoutMs?: number;
  /**
   * Kill FFmpeg when its output has not moved for this long. For work whose
   * total duration depends on the machine, where any fixed limit is wrong.
   */
  stallTimeoutMs?: number;
  onProgress?: (progress: FfmpegProgress) => void;
  /** Short label used as log prefix, e.g. "encode 1/2" */
  label?: string;
}

/** FFmpeg ended badly. `signal` is set when something killed it (out of memory, most often). */
export class FfmpegError extends Error {
  constructor(message: string, readonly signal: NodeJS.Signals | null = null, readonly timedOut = false) {
    super(message);
    this.name = 'FfmpegError';
  }
}

/** Lines that carry no diagnostic value when picking an error message. */
function isNoiseLine(line: string): boolean {
  const l = line.trim();
  if (!l) return true;
  if (/^(frame|size|video|audio|Lsize)=/.test(l)) return true;
  if (/^(Press \[q\]|Conversion failed!|Exiting normally)/.test(l)) return true;
  if (/^\s*(configuration|libav|libsw|libpost|built with)/.test(l)) return true;
  if (/^(Input|Output) #\d+/.test(l) || /^\s+(Stream|Metadata|Duration|Program|Side data|encoder|handler_name|title|creation_time|vendor_id|language|major_brand|minor_version|compatible_brands|comment|timecode)/.test(l)) return true;
  // libx264 end-of-encode statistics and muxer chatter
  if (/^\[libx264 @ [^\]]+\] (using|profile|frame [IPB]:|mb [IPB]|8x8 transform|coded y|i16|i8|i4|ref [PB]|Weighted|kb\/s:|consecutive|direct|final ratefactor|Qavg)/.test(l)) return true;
  if (/^Svt\[(info|warn)\]/.test(l) || /^x265 \[info\]/.test(l)) return true;
  if (/^\[(hls|mp4|mov|segment) @ [^\]]+\] (Opening|track \d+: codec frame size is not set)/.test(l)) return true;
  return false;
}

/**
 * Picks the most meaningful diagnostic line from FFmpeg's stderr tail:
 * prefers lines that look like errors, otherwise the last non-noise line.
 */
export function pickErrorLine(lines: string[]): string | null {
  const candidates = lines.filter((l) => !isNoiseLine(l));
  if (candidates.length === 0) return null;
  const errorish = candidates.filter((l) => /error|invalid|failed|unsupported|not found|no such|unable|cannot|could not|denied|too large|corrupt|no space/i.test(l));
  const pick = errorish.length > 0 ? errorish[errorish.length - 1] : candidates[candidates.length - 1];
  return pick.trim().slice(0, MAX_ERROR_LENGTH);
}

/**
 * Makes the encoder of an output write the position of every frame it finishes.
 * FFmpeg's own `-progress` stays silent until every output has started, and the
 * scrubber preview only starts on the last frame. Needs `encoderStats`.
 */
export const ENCODER_POSITION_ARGS = ['-stats_enc_post:v', 'pipe:1', '-stats_enc_post_fmt:v', 'encoded={t}'];

/** Position, in seconds, given by a line of FFmpeg's standard output; null when it gives none. */
export function parsePosition(line: string): number | null {
  const [, name, value] = /^(encoded|out_time_us)=(\d+(?:\.\d+)?)\s*$/.exec(line) ?? [];
  if (!name) return null;
  return name === 'encoded' ? Number(value) : Number(value) / 1_000_000;
}

export async function runFfmpeg(args: string[], options: RunFfmpegOptions = {}): Promise<void> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const prefix = options.label ? `[ffmpeg:${options.label}]` : '[ffmpeg]';

  return new Promise<void>((resolve, reject) => {
    // Warnings and errors on stderr (kept in the ring buffer for error reporting), progress on stdout
    const proc = spawn('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'warning', '-nostats', '-progress', 'pipe:1', '-stats_period', '1',
      ...LOCAL_INPUT, ...args,
    ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SVT_LOG: '1' } });
    if (proc.pid !== undefined) {
      try {
        os.setPriority(proc.pid, FFMPEG_NICENESS);
      } catch { /* already gone, or not permitted: runs at the default priority */ }
    }

    let killReason: string | null = null;
    let killTimer: NodeJS.Timeout | null = null;
    let stallTimer: NodeJS.Timeout | null = null;
    const ring: string[] = [];
    let partial = '';
    let partialOut = '';
    let position = -1;
    let lastProgressLog = Date.now();

    const kill = (reason: string) => {
      if (killReason) return;
      killReason = reason;
      proc.kill('SIGTERM');
      // Force kill after 5s if SIGTERM doesn't work
      killTimer = setTimeout(() => proc.kill('SIGKILL'), 5000);
    };
    const { stallTimeoutMs } = options;
    const watchStall = () => {
      if (!stallTimeoutMs) return;
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => kill(`made no progress for ${Math.round(stallTimeoutMs / 1000)}s`), stallTimeoutMs);
    };
    const timeout = setTimeout(() => kill(`timed out after ${Math.round(timeoutMs / 1000)}s`), timeoutMs);
    watchStall();
    const clearTimers = () => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      if (stallTimer) clearTimeout(stallTimer);
    };

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      const lines = (partialOut + chunk).split('\n');
      partialOut = lines.pop() ?? '';
      const reached = lines.reduce((max, line) => Math.max(max, parsePosition(line) ?? -1), -1);
      if (reached <= position) return;
      position = reached;
      watchStall();
      options.onProgress?.({ seconds: position });
      const now = Date.now();
      if (now - lastProgressLog >= PROGRESS_LOG_INTERVAL_MS) {
        lastProgressLog = now;
        console.log(`${prefix} at ${position.toFixed(0)}s`);
      }
    });

    const pushLine = (line: string) => {
      const trimmed = line.trimEnd();
      if (!trimmed) return;
      ring.push(trimmed);
      if (ring.length > STDERR_RING_SIZE) ring.shift();
      if (!isNoiseLine(trimmed)) console.log(`${prefix} ${trimmed}`);
    };
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      partial += chunk;
      const parts = partial.split(/\r\n|\r|\n/);
      partial = parts.pop() ?? '';
      for (const part of parts) pushLine(part);
    });

    proc.on('error', (err) => {
      clearTimers();
      reject(new FfmpegError(`Failed to start FFmpeg: ${err.message}`));
    });

    proc.on('close', (code, signal) => {
      clearTimers();
      if (partial) pushLine(partial);
      if (killReason) return reject(new FfmpegError(`FFmpeg ${killReason}`, null, true));
      if (code === 0) return resolve();

      const detail = pickErrorLine(ring);
      const base = code === null ? `FFmpeg was killed by signal ${signal}` : `FFmpeg exited with code ${code}`;
      reject(new FfmpegError(detail ? `${base}: ${detail}`.slice(0, MAX_ERROR_LENGTH) : base, signal));
    });
  });
}

/* ─── ffprobe ────────────────────────────────────────────── */

export interface SourceProbe {
  /** Display width after applying rotation and pixel shape metadata (0 when no video stream) */
  width: number;
  /** Display height after applying rotation metadata (0 when no video stream) */
  height: number;
  duration: number;
  /** Average frame rate of the chosen video stream, as an exact fraction */
  averageFrameRate: FrameRate | null;
  /** Rate its timestamps are written for: the same on a constant-rate file, unreliable on a variable one */
  nominalFrameRate: FrameRate | null;
  /** Absolute stream index of the chosen video stream, or null when none */
  videoStreamIndex: number | null;
  /** Absolute stream index of the first audio stream, or null when none */
  audioStreamIndex: number | null;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  audioChannels: number;
  pixFmt: string | null;
  colorSpace: string | null;
  colorTransfer: string | null;
  colorPrimaries: string | null;
  /** True when color_transfer is PQ (smpte2084) or HLG (arib-std-b67) */
  isHdr: boolean;
  /** Rotation in degrees from stream side data / tags (0, 90, 180, 270) */
  rotation: number;
  /** Fields instead of full frames (DVD, broadcast, some cameras) */
  interlaced: boolean;
}

interface FfprobeStream {
  index?: number;
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  pix_fmt?: string;
  sample_aspect_ratio?: string;
  field_order?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  channels?: number;
  disposition?: { attached_pic?: number };
  side_data_list?: { side_data_type?: string; rotation?: number }[];
  tags?: { rotate?: string };
}

/** `30000/1001` or `4:3` as a fraction; null when missing or zero. */
function parseFraction(value: string | undefined): FrameRate | null {
  const [num, den] = (value ?? '').split(/[/:]/).map(Number);
  return Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0 ? { num, den } : null;
}

function parseRotation(stream: FfprobeStream): number {
  let rotation = 0;
  const sideData = stream.side_data_list?.find((s) => typeof s.rotation === 'number');
  if (sideData && typeof sideData.rotation === 'number') rotation = sideData.rotation;
  else if (stream.tags?.rotate) rotation = Number(stream.tags.rotate) || 0;
  rotation = Math.round(rotation) % 360;
  if (rotation < 0) rotation += 360;
  return rotation;
}

// execFile caps each pipe independently and waits for close after killing the child.
export async function runProbe(cmd: string, args: string[], timeoutMs = 30_000): Promise<string> {
  try {
    const { stdout } = await capture(cmd, args, {
      timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, killSignal: 'SIGKILL',
    });
    return stdout;
  } catch (err) {
    const error = err as { code?: string | number; killed?: boolean; stderr?: string };
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error(`${cmd} output limit exceeded`);
    if (error.killed) throw new Error(`${cmd} timed out after ${timeoutMs}ms`);
    const detail = error.stderr?.trim().split('\n').pop()?.slice(0, 300);
    throw new Error(`${cmd} failed (${error.code})${detail ? `: ${detail}` : ''}`);
  }
}

async function runFfprobe(args: string[]): Promise<Record<string, unknown>> {
  const stdout = await runProbe('ffprobe', ['-v', 'error', '-of', 'json', ...LOCAL_INPUT, ...args]);
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error('Failed to parse ffprobe output');
  }
}

/**
 * Probes every stream of the source and picks the first real video stream
 * (skipping embedded cover art / attached pictures) plus the first audio stream.
 */
export async function ffprobe(filePath: string): Promise<SourceProbe> {
  const data = await runFfprobe([
    '-show_entries', [
      'format=duration',
      'stream=index,codec_type,codec_name,width,height,duration,avg_frame_rate,r_frame_rate,channels,pix_fmt,sample_aspect_ratio,field_order,color_space,color_transfer,color_primaries',
      'stream_disposition=attached_pic', 'stream_tags=rotate', 'stream_side_data=rotation',
    ].join(':'),
    filePath,
  ]) as {
    streams?: FfprobeStream[];
    format?: { duration?: string };
  };
  const streams = data.streams ?? [];

  const video = streams.find((s) => s.codec_type === 'video' && !(s.disposition?.attached_pic === 1));
  const audio = streams.find((s) => s.codec_type === 'audio');

  const durationCandidates = [video?.duration, data.format?.duration, audio?.duration]
    .map((d) => parseFloat(d ?? ''))
    .filter((d) => Number.isFinite(d) && d > 0);
  const duration = durationCandidates[0] ?? 0;

  const rotation = video ? parseRotation(video) : 0;
  const swap = rotation === 90 || rotation === 270;
  // Anamorphic files (DVD, HDV) store narrower or wider pixels: encode square ones.
  const pixelShape = parseFraction(video?.sample_aspect_ratio);
  const rawWidth = Math.round((video?.width ?? 0) * (pixelShape ? pixelShape.num / pixelShape.den : 1));
  const rawHeight = video?.height ?? 0;
  const colorTransfer = video?.color_transfer ?? null;

  return {
    width: swap ? rawHeight : rawWidth,
    height: swap ? rawWidth : rawHeight,
    duration,
    averageFrameRate: parseFraction(video?.avg_frame_rate),
    nominalFrameRate: parseFraction(video?.r_frame_rate),
    videoStreamIndex: typeof video?.index === 'number' ? video.index : null,
    audioStreamIndex: typeof audio?.index === 'number' ? audio.index : null,
    hasAudio: !!audio,
    videoCodec: video?.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    audioChannels: audio?.channels ?? 0,
    pixFmt: video?.pix_fmt ?? null,
    colorSpace: video?.color_space ?? null,
    colorTransfer,
    colorPrimaries: video?.color_primaries ?? null,
    isHdr: colorTransfer === 'smpte2084' || colorTransfer === 'arib-std-b67',
    rotation,
    interlaced: ['tt', 'bb', 'tb', 'bt'].includes(video?.field_order ?? ''),
  };
}

/** Probes the duration (seconds) of a media file, 0 when unknown. */
export async function probeDuration(filePath: string): Promise<number> {
  const data = await runFfprobe(['-show_entries', 'format=duration', filePath]) as { format?: { duration?: string } };
  const d = parseFloat(data.format?.duration ?? '');
  return Number.isFinite(d) && d > 0 ? d : 0;
}

/* ─── Runtime capability probe ───────────────────────────── */

export interface FfmpegCapabilities {
  /** One-step vectorised HDR conversion (jellyfin-ffmpeg) */
  tonemapx: boolean;
  /** True when the full HDR → SDR tone-mapping chain can be used */
  hdrToneMapping: boolean;
  /** Encoders can report their position (`ENCODER_POSITION_ARGS`): FFmpeg 6 and later */
  encoderStats: boolean;
  version: string;
}

let capabilitiesPromise: Promise<FfmpegCapabilities> | null = null;

/**
 * Detects which filters the runtime FFmpeg build provides. Runs once and is
 * cached for the lifetime of the process.
 */
export function getFfmpegCapabilities(): Promise<FfmpegCapabilities> {
  if (!capabilitiesPromise) {
    capabilitiesPromise = (async () => {
      let filters = '';
      let version = 'unknown';
      try {
        filters = await runProbe('ffmpeg', ['-hide_banner', '-filters'], 5_000);
      } catch (err) {
        console.warn(`[ffmpeg] Capability probe failed: ${(err as Error).message}`);
      }
      try {
        const v = await runProbe('ffmpeg', ['-version'], 5_000);
        version = v.match(/ffmpeg version (\S+)/)?.[1] ?? 'unknown';
      } catch { /* ignore */ }

      const hasFilter = (name: string) => new RegExp(`^\\s*[.A-Z]{2,3}\\s+${name}\\s`, 'm').test(filters);
      const tonemapx = hasFilter('tonemapx');
      return {
        tonemapx,
        hdrToneMapping: tonemapx || (hasFilter('zscale') && hasFilter('tonemap')),
        encoderStats: !/^n?[0-5]\./.test(version),
        version,
      };
    })();
  }
  return capabilitiesPromise;
}
