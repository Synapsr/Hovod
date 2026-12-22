/**
 * What to produce for a given source: the rungs, their exact dimensions, the
 * output frame rates and the keyframe interval. Pure functions, no FFmpeg.
 */
import { VIDEO_RESOLUTIONS, type VideoCodec, type VideoResolution } from '@hovod/db';

export interface Rung {
  quality: VideoResolution;
  /** Box the rung fits in, for a landscape video (`long` × `short`); turned for a portrait one. */
  long: number;
  short: number;
  /** Peak H.264 bitrate; other codecs need a share of it ({@link CODEC_BITRATE_RATIO}). */
  bitrateKbps: number;
}

export const LADDER: readonly Rung[] = [
  { quality: '360p',  long: 640,  short: 360,  bitrateKbps: 1_000 },
  { quality: '480p',  long: 854,  short: 480,  bitrateKbps: 1_800 },
  { quality: '720p',  long: 1280, short: 720,  bitrateKbps: 3_000 },
  { quality: '1080p', long: 1920, short: 1080, bitrateKbps: 6_000 },
  { quality: '1440p', long: 2560, short: 1440, bitrateKbps: 10_000 },
  { quality: '2160p', long: 3840, short: 2160, bitrateKbps: 20_000 },
  { quality: '4320p', long: 7680, short: 4320, bitrateKbps: 40_000 },
];

/** Peak bitrate of each codec relative to H.264, for the same picture. */
export const CODEC_BITRATE_RATIO: Record<VideoCodec, number> = { h264: 1, hevc: 0.65, av1: 0.6 };

export const HLS_SEGMENT_SECONDS = 6;
/** Faster sources are brought down to a divisor of their rate at or below this. */
export const MAX_FPS = 60;
const MIN_FPS = 10;
/** Rungs up to this short side play at half rate when the source is faster than {@link HIGH_FPS}. */
const HALF_RATE_MAX_SHORT_SIDE = 480;
const HIGH_FPS = 30.5;

/** A frame rate as an exact fraction (30000/1001 is not 29.97). */
export interface FrameRate {
  num: number;
  den: number;
}

export const fpsOf = (rate: FrameRate): number => rate.num / rate.den;

export interface RungOutput extends Rung {
  width: number;
  height: number;
  frameRate: FrameRate;
  /** Frames between two keyframes: exactly one HLS segment, and the same duration on every rung. */
  gop: number;
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** Dimensions of the source inside the rung's box: same proportions, never larger than the source. */
export function rungDimensions(sourceWidth: number, sourceHeight: number, rung: Pick<Rung, 'long' | 'short'>): { width: number; height: number } {
  const landscape = sourceWidth >= sourceHeight;
  const boxWidth = landscape ? rung.long : rung.short;
  const boxHeight = landscape ? rung.short : rung.long;
  const scale = Math.min(1, boxWidth / sourceWidth, boxHeight / sourceHeight);
  return { width: even(sourceWidth * scale), height: even(sourceHeight * scale) };
}

/**
 * The rungs of a source: every one whose box the source fills on at least one
 * side, so nothing is enlarged. A 1920×800 film gets 1080p (1920×800) and a
 * 1080×1920 phone video gets 1080p (1080×1920). The lowest rung is always
 * there, so a very small source still plays.
 */
export function selectRungs(sourceWidth: number, sourceHeight: number, maxResolution: VideoResolution | null = null): Rung[] {
  const long = Math.max(sourceWidth, sourceHeight);
  const short = Math.min(sourceWidth, sourceHeight);
  const limit = maxResolution === null ? LADDER.length : VIDEO_RESOLUTIONS.indexOf(maxResolution) + 1;
  const rungs = LADDER.slice(0, limit).filter((rung) => rung.short <= short || rung.long <= long);
  return rungs.length > 0 ? rungs : [LADDER[0]];
}

/** Whether a rate read from the file can be used at all. */
const usable = (rate: FrameRate | null): rate is FrameRate =>
  !!rate && rate.num > 0 && rate.den > 0 && Number.isFinite(rate.num / rate.den);

/**
 * The constant frame rate to produce. `average` counts the frames of the whole
 * file and `nominal` is the rate its timestamps are written for: they agree on
 * a constant-rate file. On a variable one (phones, screen recorders) the
 * nominal rate is right when it is a plausible one; it can also be a mere
 * timestamp precision (90000), in which case 30 or 60 is chosen.
 */
export function outputFrameRate(average: FrameRate | null, nominal: FrameRate | null): FrameRate {
  let rate: FrameRate;
  if (!usable(average) && !usable(nominal)) rate = { num: 30, den: 1 };
  else if (!usable(average)) rate = fpsOf(nominal!) <= 240 ? nominal! : { num: 30, den: 1 };
  else if (!usable(nominal) || Math.abs(fpsOf(average) - fpsOf(nominal)) <= fpsOf(nominal) * 0.005) rate = usable(nominal) ? nominal : average;
  else if (fpsOf(nominal) <= MAX_FPS + 0.5 && fpsOf(nominal) > fpsOf(average)) rate = nominal;
  else rate = { num: fpsOf(average) <= HIGH_FPS ? 30 : MAX_FPS, den: 1 };

  const fps = fpsOf(rate);
  if (fps > MAX_FPS + 0.5) return { num: rate.num, den: rate.den * Math.ceil(fps / (MAX_FPS + 0.5)) };
  if (fps < MIN_FPS) return { num: rate.num * Math.ceil(MIN_FPS / fps), den: rate.den };
  return rate;
}

/** Every rung to encode, smallest first, with its dimensions, frame rate and keyframe interval. */
export function buildLadder(
  source: { width: number; height: number; frameRate: FrameRate },
  maxResolution: VideoResolution | null = null,
): RungOutput[] {
  const { frameRate } = source;
  const halve = fpsOf(frameRate) > HIGH_FPS;
  // Never shorter than a segment: the muxer cuts at the first keyframe past 6 s.
  let gop = Math.max(1, Math.ceil(fpsOf(frameRate) * HLS_SEGMENT_SECONDS - 1e-6));
  if (halve && gop % 2 === 1) gop += 1;

  return selectRungs(source.width, source.height, maxResolution).map((rung) => {
    const half = halve && rung.short <= HALF_RATE_MAX_SHORT_SIDE;
    return {
      ...rung,
      ...rungDimensions(source.width, source.height, rung),
      frameRate: half ? { num: frameRate.num, den: frameRate.den * 2 } : frameRate,
      gop: half ? gop / 2 : gop,
    };
  });
}
