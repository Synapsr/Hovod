/**
 * How the outputs of a video are spread over FFmpeg processes. One process
 * decodes the source once for all of its outputs, so the fewer the better;
 * but every encoder it runs keeps its own frames in memory, so a small server
 * gets several smaller passes.
 */
import { VIDEO_CODEC, VIDEO_ENCODER, VIDEO_QUALITY, type VideoQuality } from '@hovod/db';
import { svtParallelism, type EncoderSpec } from './encoders.js';
import { fpsOf, type RungOutput } from './ladder.js';

export interface PlannedOutput {
  rung: RungOutput;
  encoder: EncoderSpec;
  maxrateKbps: number;
  /** Rendition directory, relative to the output root. */
  dir: string;
}

export interface EncodePass {
  outputs: PlannedOutput[];
  /** CPU threads given to each output, in the same order. */
  threads: number[];
  /** Share of the whole job, from 0 to 1. */
  weight: number;
}

/** GPU encoding sessions one process may open; consumer NVIDIA cards refuse more. */
export const MAX_NVENC_SESSIONS = 8;

/** Sum of the threads offered to the encoders, relative to the cores of the job: they rarely all work at once. */
const THREAD_OVERCOMMIT = 1.5;
/** Work of decoding and scaling one pixel, relative to encoding it with x264 `fast`. */
const DECODE_COST = 0.12;
/** Time a graphics card takes to encode one pixel, on the same scale (measured on an RTX 4070, 4K source). */
const CARD_COST = 0.7;

const megapixels = (size: { width: number; height: number }) => (size.width * size.height) / 1_000_000;

/** Memory of SVT-AV1 (MiB) by level of parallelism, measured: fixed part, then per megapixel. */
const SVT_MEMORY: readonly (readonly [number, number])[] = [[70, 175], [110, 220], [160, 260], [220, 340], [280, 420], [360, 520]];
const PRESET_MEMORY: Record<VideoQuality, number> = { fast: 1, balanced: 1, high: 1.5 };

/** Peak memory of one encoder in MiB. Measured on FFmpeg 8.1, x264 164, x265 3.5 and SVT-AV1 4.3. */
export function encoderMemoryMiB(output: Pick<PlannedOutput, 'rung' | 'encoder'>, threads: number, quality: VideoQuality): number {
  const mpx = megapixels(output.rung);
  // Frames waiting for a graphics card stay in system memory.
  if (output.encoder.accelerator !== VIDEO_ENCODER.SOFTWARE) return 100 + 215 * mpx;
  switch (output.encoder.codec) {
    case VIDEO_CODEC.AV1: {
      const [fixed, perMpx] = SVT_MEMORY[svtParallelism(threads) - 1];
      return (fixed + perMpx * mpx) * PRESET_MEMORY[quality];
    }
    case VIDEO_CODEC.HEVC:
      return 50 + (180 + 5 * threads) * mpx * (quality === VIDEO_QUALITY.HIGH ? 1.2 : 1);
    default:
      return 35 + (160 + 7 * threads) * mpx * (quality === VIDEO_QUALITY.HIGH ? 1.35 : 1);
  }
}

/** Memory of the decoder and of the frames on their way through the filters, in MiB. */
export function decoderMemoryMiB(source: { width: number; height: number }, threads: number): number {
  return 60 + (16 + Math.min(threads, 16)) * 3 * megapixels(source);
}

/** CPU work of one output, in arbitrary units. */
const workOf = ({ rung, encoder }: PlannedOutput, quality: VideoQuality) =>
  rung.width * rung.height * fpsOf(rung.frameRate) * encoder.cpuCost[quality];

/** What an output adds to the duration of its pass, in the same units. */
const durationOf = (output: PlannedOutput, quality: VideoQuality) =>
  output.encoder.accelerator === VIDEO_ENCODER.SOFTWARE
    ? workOf(output, quality)
    : output.rung.width * output.rung.height * fpsOf(output.rung.frameRate) * CARD_COST;

/** Threads of each output of a pass, in proportion to its work. */
function shareThreads(outputs: PlannedOutput[], threads: number, quality: VideoQuality): number[] {
  const work = outputs.map((o) => workOf(o, quality));
  const total = work.reduce((a, b) => a + b, 0);
  return work.map((w) => Math.min(threads, Math.max(1, total > 0 ? Math.round((w / total) * threads * THREAD_OVERCOMMIT) : 1)));
}

export interface PlanOptions {
  source: { width: number; height: number };
  quality: VideoQuality;
  threads: number;
  memoryBudgetMiB: number;
}

function passMemory(outputs: PlannedOutput[], { source, quality, threads }: PlanOptions): number {
  const shares = shareThreads(outputs, threads, quality);
  return outputs.reduce((sum, o, i) => sum + encoderMemoryMiB(o, shares[i], quality), decoderMemoryMiB(source, threads));
}

const nvencSessions = (outputs: PlannedOutput[]) =>
  outputs.filter((o) => o.encoder.accelerator === VIDEO_ENCODER.NVENC).length;

/**
 * Groups the outputs into as few passes as the memory budget allows. The
 * heaviest are placed first, each in the first pass it fits in. An output that
 * exceeds the budget on its own still gets its pass: there is no smaller unit.
 */
export function planPasses(outputs: PlannedOutput[], options: PlanOptions): EncodePass[] {
  const groups: PlannedOutput[][] = [];
  const heaviestFirst = [...outputs].sort((a, b) =>
    encoderMemoryMiB(b, options.threads, options.quality) - encoderMemoryMiB(a, options.threads, options.quality));
  for (const output of heaviestFirst) {
    const fits = groups.find((group) => {
      const candidate = [...group, output];
      return passMemory(candidate, options) <= options.memoryBudgetMiB && nvencSessions(candidate) <= MAX_NVENC_SESSIONS;
    });
    if (fits) fits.push(output);
    else groups.push([output]);
  }

  const decodeWork = options.source.width * options.source.height
    * Math.max(...outputs.map((o) => fpsOf(o.rung.frameRate))) * DECODE_COST;
  const work = groups.map((group) => decodeWork + group.reduce((sum, o) => sum + durationOf(o, options.quality), 0));
  const total = work.reduce((a, b) => a + b, 0);
  return groups.map((group, i) => {
    // Back to the order of the ladder: easier to read in the logs.
    const ordered = outputs.filter((o) => group.includes(o));
    return { outputs: ordered, threads: shareThreads(ordered, options.threads, options.quality), weight: work[i] / total };
  });
}
