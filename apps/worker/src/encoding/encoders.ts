/**
 * The FFmpeg encoders Hovod knows how to drive, and which of them work on
 * this machine. An encoder is only used once it has encoded a short test
 * clip with the very options it will be given: a listed encoder proves
 * nothing (no graphics card, no driver, a card without AV1…).
 */
import { readdirSync } from 'node:fs';
import {
  VIDEO_CODEC, VIDEO_ENCODER, VIDEO_QUALITY,
  type VideoCodec, type VideoEncoder, type VideoQuality,
} from '@hovod/db';
import { runProbe } from '../ffmpeg.js';

export type Accelerator = Exclude<VideoEncoder, 'auto'>;

export interface EncodeParams {
  quality: VideoQuality;
  /** Frames between keyframes. */
  gop: number;
  maxrateKbps: number;
  /** CPU threads this encoder may keep busy (software only). */
  threads: number;
}

export interface EncoderSpec {
  /** FFmpeg's name for it; recorded on the rendition. */
  name: string;
  codec: VideoCodec;
  accelerator: Accelerator;
  /** Largest and smallest side it accepts. */
  maxSide: number;
  minSide: number;
  /** CPU work per pixel, relative to x264 `fast` at the same setting (0 on a graphics card). */
  cpuCost: Record<VideoQuality, number>;
  args: (params: EncodeParams) => string[];
}

/** Rate control shared by every encoder: constant quality, capped for streaming. */
const cap = ({ maxrateKbps }: EncodeParams) => ['-maxrate', `${maxrateKbps}k`, '-bufsize', `${maxrateKbps * 2}k`];

/** SVT-AV1 takes a level of parallelism (1–6), not a thread count. */
export function svtParallelism(threads: number): number {
  if (threads <= 2) return Math.max(1, threads);
  if (threads <= 4) return 3;
  if (threads <= 8) return 4;
  if (threads <= 16) return 5;
  return 6;
}

const X264 = { fast: ['veryfast', 21], balanced: ['fast', 23], high: ['slow', 21] } as const;
const X265 = { fast: ['superfast', 24], balanced: ['fast', 24], high: ['medium', 22] } as const;
const SVT = { fast: [10, 33], balanced: [8, 35], high: [6, 30] } as const;

const nvenc = (preset: Record<VideoQuality, string>, cq: Record<VideoQuality, number>, extra: string[] = []) =>
  (p: EncodeParams): string[] => [
    '-preset', preset[p.quality], '-tune', 'hq', '-rc', 'vbr', '-cq', String(cq[p.quality]), '-b:v', '0', ...cap(p),
    '-multipass', 'qres', '-rc-lookahead', '16', '-spatial-aq', '1', '-temporal-aq', '1',
    '-bf', '3', '-b_ref_mode', 'middle',
    '-g', String(p.gop), '-no-scenecut', '1', ...extra,
  ];

/** Average bitrate asked of VAAPI drivers, whose constant-quality modes differ from one card to the next. */
const VAAPI_AVERAGE_SHARE: Record<VideoQuality, number> = { fast: 0.65, balanced: 0.65, high: 0.8 };
const vaapi = (extra: string[] = []) => (p: EncodeParams): string[] => [
  '-rc_mode', 'VBR', '-b:v', `${Math.round(p.maxrateKbps * VAAPI_AVERAGE_SHARE[p.quality])}k`, ...cap(p),
  '-g', String(p.gop), ...extra,
];

const NO_CPU = { fast: 0, balanced: 0, high: 0 };

export const ENCODERS: readonly EncoderSpec[] = [
  {
    name: 'libx264', codec: VIDEO_CODEC.H264, accelerator: VIDEO_ENCODER.SOFTWARE,
    maxSide: 16_384, minSide: 2, cpuCost: { fast: 0.65, balanced: 1, high: 1.6 },
    args: (p) => [
      '-preset', X264[p.quality][0], '-crf', String(X264[p.quality][1]), ...cap(p), '-profile:v', 'high',
      '-g', String(p.gop), '-keyint_min', String(p.gop), '-sc_threshold', '0', '-threads:v', String(p.threads),
    ],
  },
  {
    name: 'libsvtav1', codec: VIDEO_CODEC.AV1, accelerator: VIDEO_ENCODER.SOFTWARE,
    maxSide: 16_384, minSide: 64, cpuCost: { fast: 0.5, balanced: 0.8, high: 1.8 },
    args: (p) => [
      '-preset', String(SVT[p.quality][0]), '-crf', String(SVT[p.quality][1]), ...cap(p),
      '-g', String(p.gop), '-svtav1-params', `scd=0:lp=${svtParallelism(p.threads)}`,
    ],
  },
  {
    name: 'libx265', codec: VIDEO_CODEC.HEVC, accelerator: VIDEO_ENCODER.SOFTWARE,
    maxSide: 8_192, minSide: 64, cpuCost: { fast: 0.9, balanced: 2.2, high: 3.2 },
    args: (p) => [
      '-preset', X265[p.quality][0], '-crf', String(X265[p.quality][1]), ...cap(p), '-tag:v', 'hvc1',
      '-x265-params', `keyint=${p.gop}:min-keyint=${p.gop}:scenecut=0:open-gop=0:pools=${p.threads}:log-level=error`,
    ],
  },
  {
    name: 'h264_nvenc', codec: VIDEO_CODEC.H264, accelerator: VIDEO_ENCODER.NVENC,
    maxSide: 4_096, minSide: 160, cpuCost: NO_CPU,
    args: nvenc({ fast: 'p2', balanced: 'p5', high: 'p7' }, { fast: 29, balanced: 28, high: 24 }, ['-profile:v', 'high']),
  },
  {
    name: 'hevc_nvenc', codec: VIDEO_CODEC.HEVC, accelerator: VIDEO_ENCODER.NVENC,
    maxSide: 8_192, minSide: 160, cpuCost: NO_CPU,
    args: nvenc({ fast: 'p2', balanced: 'p5', high: 'p7' }, { fast: 30, balanced: 29, high: 26 }, ['-tag:v', 'hvc1']),
  },
  {
    name: 'av1_nvenc', codec: VIDEO_CODEC.AV1, accelerator: VIDEO_ENCODER.NVENC,
    maxSide: 8_192, minSide: 192, cpuCost: NO_CPU,
    args: nvenc({ fast: 'p2', balanced: 'p5', high: 'p7' }, { fast: 38, balanced: 38, high: 33 }),
  },
  {
    name: 'h264_vaapi', codec: VIDEO_CODEC.H264, accelerator: VIDEO_ENCODER.VAAPI,
    maxSide: 4_096, minSide: 160, cpuCost: NO_CPU,
    args: vaapi(['-profile:v', 'high']),
  },
  {
    name: 'hevc_vaapi', codec: VIDEO_CODEC.HEVC, accelerator: VIDEO_ENCODER.VAAPI,
    maxSide: 8_192, minSide: 160, cpuCost: NO_CPU,
    args: vaapi(['-tag:v', 'hvc1']),
  },
  {
    name: 'av1_vaapi', codec: VIDEO_CODEC.AV1, accelerator: VIDEO_ENCODER.VAAPI,
    maxSide: 8_192, minSide: 192, cpuCost: NO_CPU,
    args: vaapi(),
  },
];

/** Order in which `auto` looks for an encoder. */
const AUTO_ORDER: readonly Accelerator[] = [VIDEO_ENCODER.NVENC, VIDEO_ENCODER.VAAPI, VIDEO_ENCODER.SOFTWARE];

/** Encoders that passed their test here, with the VAAPI device the VAAPI ones need. */
export interface AvailableEncoders {
  names: ReadonlySet<string>;
  vaapiDevice: string | null;
}

/** Options placed before `-i`: opens the VAAPI device its encoders upload frames to. */
export function hardwareInputArgs(accelerators: Iterable<Accelerator>, vaapiDevice: string | null): string[] {
  return vaapiDevice !== null && [...accelerators].includes(VIDEO_ENCODER.VAAPI)
    ? ['-init_hw_device', `vaapi=va:${vaapiDevice}`, '-filter_hw_device', 'va']
    : [];
}

/** Filters that hand the frames of one output to its encoder. */
export const encoderInputFilters = (accelerator: Accelerator): string[] =>
  accelerator === VIDEO_ENCODER.VAAPI ? ['format=nv12', 'hwupload'] : [];

/**
 * The encoder of one output: the requested kind when it works here and takes
 * this size, the CPU otherwise. `null` when the codec cannot be produced.
 */
export function pickEncoder(
  codec: VideoCodec,
  requested: VideoEncoder,
  size: { width: number; height: number },
  available: AvailableEncoders,
): EncoderSpec | null {
  const order = requested === VIDEO_ENCODER.AUTO ? AUTO_ORDER : [requested, VIDEO_ENCODER.SOFTWARE];
  for (const accelerator of order) {
    const spec = ENCODERS.find((e) => e.codec === codec && e.accelerator === accelerator);
    if (!spec || !available.names.has(spec.name)) continue;
    if (Math.max(size.width, size.height) > spec.maxSide || Math.min(size.width, size.height) < spec.minSide) continue;
    return spec;
  }
  return null;
}

const TEST_PARAMS: EncodeParams = { quality: VIDEO_QUALITY.BALANCED, gop: 15, maxrateKbps: 1_000, threads: 2 };
const TEST_TIMEOUT_MS = 20_000;

async function encodesTestClip(spec: EncoderSpec, vaapiDevice: string | null): Promise<boolean> {
  try {
    await runProbe('ffmpeg', [
      '-hide_banner', '-nostdin', '-loglevel', 'error', ...hardwareInputArgs([spec.accelerator], vaapiDevice),
      '-f', 'lavfi', '-i', 'color=black:size=640x360:rate=30',
      '-vf', ['format=yuv420p', ...encoderInputFilters(spec.accelerator)].join(','),
      '-frames:v', '30', '-c:v', spec.name, ...spec.args(TEST_PARAMS), '-f', 'null', '-',
    ], TEST_TIMEOUT_MS);
    return true;
  } catch {
    return false;
  }
}

function renderNodes(): string[] {
  try {
    return readdirSync('/dev/dri').filter((f) => f.startsWith('renderD')).sort().map((f) => `/dev/dri/${f}`);
  } catch {
    return [];
  }
}

async function detect(): Promise<AvailableEncoders> {
  const names = new Set<string>();
  const of = (accelerator: Accelerator) => ENCODERS.filter((e) => e.accelerator === accelerator);
  // One at a time: a card may refuse several sessions opened at once.
  for (const spec of [...of(VIDEO_ENCODER.SOFTWARE), ...of(VIDEO_ENCODER.NVENC)]) {
    if (await encodesTestClip(spec, null)) names.add(spec.name);
  }
  for (const device of renderNodes()) {
    for (const spec of of(VIDEO_ENCODER.VAAPI)) {
      if (await encodesTestClip(spec, device)) names.add(spec.name);
    }
    if (of(VIDEO_ENCODER.VAAPI).some((spec) => names.has(spec.name))) return { names, vaapiDevice: device };
  }
  return { names, vaapiDevice: null };
}

let detection: Promise<AvailableEncoders> | null = null;

/** Tested once, at boot; the result is kept for the life of the process. */
export function getAvailableEncoders(): Promise<AvailableEncoders> {
  detection ??= detect();
  return detection;
}
