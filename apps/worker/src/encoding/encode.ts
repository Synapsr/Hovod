/** Encodes every rendition of a video: planning, FFmpeg passes, fallbacks and measurements. */
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  renditionDir, VIDEO_CODEC, VIDEO_ENCODER,
  type EncodingSettings, type VideoCodec, type VideoResolution,
} from '@hovod/db';
import { ENCODER_POSITION_ARGS, FfmpegError, runFfmpeg, type FfmpegCapabilities, type SourceProbe } from '../ffmpeg.js';
import { encoderInputFilters, hardwareInputArgs, pickEncoder, type AvailableEncoders } from './encoders.js';
import { buildFilterGraph, type GraphSprite } from './filters.js';
import { buildLadder, CODEC_BITRATE_RATIO, HLS_SEGMENT_SECONDS, outputFrameRate, type FrameRate } from './ladder.js';
import { MAX_NVENC_SESSIONS, planPasses, type EncodePass, type PlannedOutput, type PlanOptions } from './plan.js';
import { measureRendition } from './playlist.js';
import { Semaphore } from './semaphore.js';

export const AUDIO_BITRATE_KBPS = 128;
/** FFmpeg is stopped when its output has not advanced for this long. */
const STALL_TIMEOUT_MS = 10 * 60_000;
/** Last resort against a pass that keeps advancing but would never end. */
const MIN_PASS_TIMEOUT_MS = 24 * 3_600_000;
const PASS_TIMEOUT_PER_SECOND_MS = 100_000;

export interface EncodedRendition {
  quality: VideoResolution;
  codec: VideoCodec;
  /** FFmpeg encoder that produced it. */
  encoder: string;
  width: number;
  height: number;
  frameRate: FrameRate;
  /** Peak video bitrate asked of the encoder, in kbps. */
  bitrateKbps: number;
  hasAudio: boolean;
  /** Playlist path relative to the asset's playback root. */
  playlistPath: string;
  codecTag: string;
  bandwidth: number;
  averageBandwidth: number;
  bytes: number;
}

export interface EncodeJob {
  sourcePath: string;
  source: SourceProbe;
  outputDir: string;
  /** Random id of this run, part of every rendition directory. */
  generation: string;
  settings: EncodingSettings;
  available: AvailableEncoders;
  capabilities: FfmpegCapabilities;
  threads: number;
  memoryBudgetMiB: number;
  /** Scrubber preview drawn along the way, and where to write it. */
  sprite?: { layout: GraphSprite; file: string };
  /** Share of the encoding done, from 0 to 1; may be called often. */
  onProgress?: (fraction: number) => void;
}

/** Shared by the concurrent jobs of this worker: the limit is per card, not per job. */
const nvencSessions = new Semaphore(MAX_NVENC_SESSIONS);

const isHardware = (output: PlannedOutput) => output.encoder.accelerator !== VIDEO_ENCODER.SOFTWARE;
const describe = (output: PlannedOutput) => `${output.rung.quality} ${output.encoder.name}`;

/** Frame rate every output derives from. Interlaced files report their field rate as the nominal one. */
export const sourceFrameRate = (source: SourceProbe): FrameRate =>
  outputFrameRate(source.averageFrameRate, source.interlaced ? source.averageFrameRate : source.nominalFrameRate);

/**
 * Every output to produce. A codec other than H.264 is published complete or
 * not at all: a player that picks it stays within its renditions, and would
 * never see the qualities it lacks.
 */
export function planOutputs(job: Pick<EncodeJob, 'source' | 'settings' | 'available' | 'generation'>): PlannedOutput[] {
  const { source, settings, available, generation } = job;
  const ladder = buildLadder({ width: source.width, height: source.height, frameRate: sourceFrameRate(source) }, settings.maxResolution);
  const outputs: PlannedOutput[] = [];
  for (const codec of settings.codecs) {
    const planned = ladder.map((rung) => ({ rung, encoder: pickEncoder(codec, settings.encoder, rung, available) }));
    if (planned.some((p) => p.encoder === null)) {
      if (codec === VIDEO_CODEC.H264) throw new Error('This FFmpeg build has no working H.264 encoder');
      console.warn(`[encode] ${codec} skipped: no encoder here for every quality of this video`);
      continue;
    }
    for (const { rung, encoder } of planned) {
      outputs.push({
        rung,
        encoder: encoder!,
        maxrateKbps: Math.round(rung.bitrateKbps * CODEC_BITRATE_RATIO[codec]),
        dir: renditionDir(rung.quality, codec, generation),
      });
    }
  }
  return outputs;
}

/** The complete FFmpeg command line of one pass. */
export function passArgs(job: EncodeJob, pass: EncodePass, withSprite: boolean): string[] {
  const { source, sourcePath, outputDir, settings, capabilities, available, threads } = job;
  if (source.videoStreamIndex === null) throw new Error('Source has no video stream');
  const { graph, videoLabels, spriteLabel } = buildFilterGraph(
    source, capabilities,
    pass.outputs.map(({ rung, encoder }) => ({
      width: rung.width, height: rung.height, frameRate: rung.frameRate,
      encoderFilters: encoderInputFilters(encoder.accelerator),
    })),
    withSprite && job.sprite ? job.sprite.layout : null,
  );

  const args = [
    '-y',
    ...hardwareInputArgs(new Set(pass.outputs.map((o) => o.encoder.accelerator)), available.vaapiDevice),
    // Decoder threads: they hold one frame each, so never more than the job's share.
    '-threads', String(Math.min(threads, 16)),
    '-i', sourcePath,
    '-filter_complex_threads', String(threads),
    '-filter_complex', graph,
  ];
  pass.outputs.forEach(({ rung, encoder, maxrateKbps, dir }, i) => {
    const root = path.join(outputDir, dir);
    args.push(
      '-map', `[${videoLabels[i]}]`,
      '-c:v', encoder.name, ...encoder.args({ quality: settings.quality, gop: rung.gop, maxrateKbps, threads: pass.threads[i] }),
      ...(source.audioStreamIndex !== null
        ? ['-map', `0:${source.audioStreamIndex}`, '-c:a', 'aac', '-b:a', `${AUDIO_BITRATE_KBPS}k`, '-ac', '2', '-ar', '48000']
        : []),
      // Phones store where a video was filmed: nothing of it goes into public files.
      '-map_metadata', '-1', '-map_chapters', '-1',
      // The outputs advance together: the first one speaks for the pass.
      ...(i === 0 && capabilities.encoderStats ? ENCODER_POSITION_ARGS : []),
      '-f', 'hls', '-hls_time', String(HLS_SEGMENT_SECONDS), '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
      '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_segment_filename', path.join(root, 'segment_%05d.m4s'),
      path.join(root, 'index.m3u8'),
    );
  });
  if (spriteLabel && job.sprite) {
    args.push('-map', `[${spriteLabel}]`, '-frames:v', '1', '-update', '1', '-q:v', '5', job.sprite.file);
  }
  return args;
}

async function runPass(job: EncodeJob, pass: EncodePass, label: string, withSprite: boolean, onProgress: (fraction: number) => void): Promise<void> {
  const { source, capabilities } = job;
  for (const output of pass.outputs) {
    const dir = path.join(job.outputDir, output.dir);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
  }
  console.log(`[encode] ${label}: ${pass.outputs.map((o, i) => `${describe(o)}×${pass.threads[i]}`).join(', ')}`);
  const sessions = pass.outputs.filter((o) => o.encoder.accelerator === VIDEO_ENCODER.NVENC).length;
  const release = await nvencSessions.acquire(sessions);
  try {
    await runFfmpeg(passArgs(job, pass, withSprite), {
      label,
      // Without a position, a long pass would look stalled.
      ...(capabilities.encoderStats ? { stallTimeoutMs: STALL_TIMEOUT_MS } : {}),
      timeoutMs: Math.min(2 ** 31 - 1, Math.max(MIN_PASS_TIMEOUT_MS, source.duration * PASS_TIMEOUT_PER_SECOND_MS)),
      onProgress: ({ seconds }) => onProgress(source.duration > 0 ? Math.min(1, seconds / source.duration) : 0),
    });
  } finally {
    release();
  }
}

/**
 * Encodes everything and returns the renditions, H.264 first, smallest first.
 *
 * A pass that fails is tried again in a safer way: on the CPU when it used a
 * graphics card, then one output at a time (the usual cause being memory). An
 * optional codec that still fails is dropped; only H.264 fails the video.
 */
export async function encodeRenditions(job: EncodeJob): Promise<EncodedRendition[]> {
  const planOptions: PlanOptions = {
    source: job.source, quality: job.settings.quality, threads: job.threads, memoryBudgetMiB: job.memoryBudgetMiB,
  };
  const outputs = planOutputs(job);
  const dropped = new Set<VideoCodec>();
  let spriteDone = !job.sprite;
  let done = 0;

  const drop = async (codec: VideoCodec, reason: string) => {
    console.warn(`[encode] ${codec} dropped, the video is published without it: ${reason}`);
    dropped.add(codec);
    for (const output of outputs) {
      if (output.encoder.codec === codec) await rm(path.join(job.outputDir, output.dir), { recursive: true, force: true });
    }
  };

  const attempt = async (pass: EncodePass, label: string): Promise<void> => {
    const wanted = { ...pass, outputs: pass.outputs.filter((o) => !dropped.has(o.encoder.codec)) };
    if (wanted.outputs.length === 0) return;
    if (wanted.outputs.length !== pass.outputs.length) wanted.threads = wanted.outputs.map((o) => pass.threads[pass.outputs.indexOf(o)]);
    try {
      await runPass(job, wanted, label, !spriteDone, (f) => job.onProgress?.(Math.min(1, done + f * pass.weight)));
      spriteDone = true;
    } catch (err) {
      if (!(err instanceof FfmpegError)) throw err;
      if (wanted.outputs.some(isHardware)) {
        console.warn(`[encode] ${label} failed on the graphics card, trying again on the CPU: ${err.message}`);
        const onCpu = wanted.outputs.flatMap((o) => {
          const encoder = pickEncoder(o.encoder.codec, VIDEO_ENCODER.SOFTWARE, o.rung, job.available);
          return encoder ? [{ ...o, encoder }] : [];
        });
        for (const o of wanted.outputs) {
          if (onCpu.some((c) => c.dir === o.dir) || dropped.has(o.encoder.codec)) continue;
          if (o.encoder.codec === VIDEO_CODEC.H264) throw err;
          await drop(o.encoder.codec, err.message);
        }
        for (const o of onCpu) outputs[outputs.findIndex((x) => x.dir === o.dir)] = o;
        const passes = planPasses(onCpu, planOptions);
        for (const [i, p] of passes.entries()) await attempt({ ...p, weight: 0 }, `${label} cpu ${i + 1}/${passes.length}`);
      } else if (wanted.outputs.length > 1) {
        console.warn(`[encode] ${label} failed, trying its outputs one at a time: ${err.message}`);
        for (const output of wanted.outputs) {
          await attempt({ outputs: [output], threads: [job.threads], weight: 0 }, describe(output));
        }
      } else {
        const { codec } = wanted.outputs[0].encoder;
        if (codec === VIDEO_CODEC.H264) throw err;
        await drop(codec, err.message);
      }
    }
  };

  const passes = planPasses(outputs, planOptions);
  for (const [i, pass] of passes.entries()) {
    await attempt(pass, passes.length === 1 ? 'encode' : `encode ${i + 1}/${passes.length}`);
    done += pass.weight;
    job.onProgress?.(Math.min(1, done));
  }

  const renditions: EncodedRendition[] = [];
  for (const { rung, encoder, maxrateKbps, dir } of outputs) {
    if (dropped.has(encoder.codec)) continue;
    const { duration: _duration, ...measured } = await measureRendition(path.join(job.outputDir, dir), encoder.codec);
    renditions.push({
      quality: rung.quality, codec: encoder.codec, encoder: encoder.name,
      width: rung.width, height: rung.height, frameRate: rung.frameRate,
      bitrateKbps: maxrateKbps, hasAudio: job.source.audioStreamIndex !== null,
      playlistPath: `${dir}/index.m3u8`, ...measured,
    });
  }
  return renditions;
}
