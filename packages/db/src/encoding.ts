/**
 * How videos are encoded: the choices shared by the API (which validates them)
 * and the worker (which applies them). The worker's defaults come from its
 * environment; one video can override them through `assets.metadata.encoding`.
 */

/** Video codecs Hovod can publish. */
export const VIDEO_CODEC = {
  /** Always published: every browser and device plays it. */
  H264: 'h264',
  HEVC: 'hevc',
  AV1: 'av1',
} as const;

export type VideoCodec = (typeof VIDEO_CODEC)[keyof typeof VIDEO_CODEC];

/** What runs the encoding. */
export const VIDEO_ENCODER = {
  /** The first graphics card that works, codec by codec; the CPU otherwise. */
  AUTO: 'auto',
  /** The CPU: x264, x265 and SVT-AV1. Smallest files for a given quality. */
  SOFTWARE: 'software',
  /** NVIDIA graphics cards. */
  NVENC: 'nvenc',
  /** Intel and AMD graphics cards on Linux. */
  VAAPI: 'vaapi',
} as const;

export type VideoEncoder = (typeof VIDEO_ENCODER)[keyof typeof VIDEO_ENCODER];

/** Trade-off between encoding time and file size. */
export const VIDEO_QUALITY = {
  FAST: 'fast',
  BALANCED: 'balanced',
  HIGH: 'high',
} as const;

export type VideoQuality = (typeof VIDEO_QUALITY)[keyof typeof VIDEO_QUALITY];

/** Names of the ladder's rungs, smallest first. */
export const VIDEO_RESOLUTIONS = ['360p', '480p', '720p', '1080p', '1440p', '2160p', '4320p'] as const;

export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];

export const VIDEO_CODECS = [VIDEO_CODEC.H264, VIDEO_CODEC.HEVC, VIDEO_CODEC.AV1] as const;
export const VIDEO_ENCODERS = [VIDEO_ENCODER.AUTO, VIDEO_ENCODER.SOFTWARE, VIDEO_ENCODER.NVENC, VIDEO_ENCODER.VAAPI] as const;
export const VIDEO_QUALITIES = [VIDEO_QUALITY.FAST, VIDEO_QUALITY.BALANCED, VIDEO_QUALITY.HIGH] as const;

/** Encoding choices of one video; a missing field uses the server's default. */
export interface EncodingOptions {
  codecs?: VideoCodec[];
  encoder?: VideoEncoder;
  quality?: VideoQuality;
  /** Highest rung to produce, whatever the source. */
  maxResolution?: VideoResolution;
}

/** A complete set of choices, as the worker applies it. */
export interface EncodingSettings {
  /** Without duplicates, H.264 first. */
  codecs: VideoCodec[];
  encoder: VideoEncoder;
  quality: VideoQuality;
  /** `null`: the source's own resolution is the only limit. */
  maxResolution: VideoResolution | null;
}

export const ENCODING_DEFAULTS: EncodingSettings = {
  codecs: [VIDEO_CODEC.H264, VIDEO_CODEC.AV1],
  encoder: VIDEO_ENCODER.AUTO,
  quality: VIDEO_QUALITY.BALANCED,
  maxResolution: null,
};

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value);

/** H.264 first (always there), then the other requested codecs, each once. */
export function normalizeCodecs(codecs: readonly VideoCodec[]): VideoCodec[] {
  return [...new Set<VideoCodec>([VIDEO_CODEC.H264, ...codecs])];
}

/** The options stored on a video. Anything unknown is ignored: the default applies instead. */
export function readEncodingOptions(value: unknown): EncodingOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const options: EncodingOptions = {};
  if (Array.isArray(raw.codecs)) {
    const codecs = raw.codecs.filter((c): c is VideoCodec => isOneOf(VIDEO_CODECS, c));
    if (codecs.length > 0) options.codecs = codecs;
  }
  if (isOneOf(VIDEO_ENCODERS, raw.encoder)) options.encoder = raw.encoder;
  if (isOneOf(VIDEO_QUALITIES, raw.quality)) options.quality = raw.quality;
  if (isOneOf(VIDEO_RESOLUTIONS, raw.maxResolution)) options.maxResolution = raw.maxResolution;
  return options;
}

/** The settings one video is encoded with: its own options over the server's defaults. */
export function resolveEncoding(defaults: EncodingSettings, options: EncodingOptions = {}): EncodingSettings {
  return {
    codecs: normalizeCodecs(options.codecs ?? defaults.codecs),
    encoder: options.encoder ?? defaults.encoder,
    quality: options.quality ?? defaults.quality,
    maxResolution: options.maxResolution ?? defaults.maxResolution,
  };
}
