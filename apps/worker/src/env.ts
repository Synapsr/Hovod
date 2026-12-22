import 'dotenv/config';
import { z } from 'zod/v3';
import {
  ENCODING_DEFAULTS, normalizeCodecs, VIDEO_CODECS, VIDEO_ENCODERS, VIDEO_QUALITIES, VIDEO_RESOLUTIONS,
  type EncodingSettings,
} from '@hovod/db';

/** An empty value (`VIDEO_ENCODER=` in an env file) means the default. */
const optional = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value);

const envSchema = z.object({
  REDIS_URL: z.string().default('redis://redis:6379'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  S3_ENDPOINT: z.string().min(1, 'S3_ENDPOINT is required'),
  S3_REGION: z.string().min(1, 'S3_REGION is required'),
  S3_BUCKET: z.string().min(1, 'S3_BUCKET is required'),
  S3_ACCESS_KEY_ID: z.string().min(1, 'S3_ACCESS_KEY_ID is required'),
  S3_SECRET_ACCESS_KEY: z.string().min(1, 'S3_SECRET_ACCESS_KEY is required'),
  S3_FORCE_PATH_STYLE: z.string().default('true').transform((v) => v === 'true'),
  /** Set to 'false' for Cloudflare R2 or buckets with Object Ownership = bucket owner enforced (no ACLs) */
  S3_PUBLIC_ACL: z.string().default('true').transform((v) => v === 'true'),
  UPLOAD_DIR: z.string().default('/data/uploads'),
  /** Scratch directory for transcoding job files (defaults to the OS temp dir / TMPDIR) */
  WORK_DIR: z.string().min(1).optional(),
  WEBHOOK_URL: z.string().url().optional(),

  /* ─── Cloud mode (plan quotas — self-host is unlimited) ── */
  HOVOD_CLOUD: z.string().default('false').transform((v) => v === 'true' || v === '1'),

  /* ─── Scaling (optional — auto-detected from hardware) ── */
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).optional(),
  FFMPEG_THREADS: z.coerce.number().int().min(0).optional(),
  DB_POOL_SIZE: z.coerce.number().int().min(1).optional(),

  /* ─── Video encoding (optional — one video can override it through the API) */
  /** Codecs to publish, comma-separated: h264, av1, hevc. H.264 is always there. */
  VIDEO_CODECS: z.preprocess(optional, z.string().optional())
    .transform((v) => v?.split(',').map((c) => c.trim()).filter(Boolean))
    .pipe(z.array(z.enum(VIDEO_CODECS)).optional()),
  /** auto | software | nvenc | vaapi */
  VIDEO_ENCODER: z.preprocess(optional, z.enum(VIDEO_ENCODERS).optional()),
  /** fast | balanced | high */
  VIDEO_QUALITY: z.preprocess(optional, z.enum(VIDEO_QUALITIES).optional()),
  /** Highest quality to produce, whatever the source: 360p … 4320p. */
  VIDEO_MAX_RESOLUTION: z.preprocess(optional, z.enum(VIDEO_RESOLUTIONS).optional()),

  /* ─── AI Processing (all optional) ─────────────────────── */
  WHISPER_API_URL: z.string().url().optional(),
  WHISPER_API_KEY: z.string().optional(),
  WHISPER_MODEL: z.string().default('whisper-1'),
  LLM_PROVIDER: z.enum(['openai', 'anthropic', 'groq', 'custom']).optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_API_URL: z.string().url().optional(),
  AI_ENABLED: z.string().default('true').transform((v) => v === 'true'),
});

export const env = envSchema.parse(process.env);

/** How videos are encoded unless one says otherwise. */
export const encodingDefaults: EncodingSettings = {
  codecs: normalizeCodecs(env.VIDEO_CODECS ?? ENCODING_DEFAULTS.codecs),
  encoder: env.VIDEO_ENCODER ?? ENCODING_DEFAULTS.encoder,
  quality: env.VIDEO_QUALITY ?? ENCODING_DEFAULTS.quality,
  maxResolution: env.VIDEO_MAX_RESOLUTION ?? ENCODING_DEFAULTS.maxResolution,
};
