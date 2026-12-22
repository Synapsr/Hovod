import { z } from 'zod/v3';
import {
  VIDEO_CODECS, VIDEO_ENCODERS, VIDEO_QUALITIES, VIDEO_RESOLUTIONS, readEncodingOptions,
  type EncodingOptions,
} from '@hovod/db';
import { encodingOverrides } from '../env.js';
import { AppError } from '../middleware/error-handler.js';

/** Strict, so a misspelled option is refused, not ignored. */
const encodingOptionsSchema = z.object({
  codecs: z.array(z.enum(VIDEO_CODECS)).min(1).max(VIDEO_CODECS.length).optional(),
  encoder: z.enum(VIDEO_ENCODERS).optional(),
  quality: z.enum(VIDEO_QUALITIES).optional(),
  maxResolution: z.enum(VIDEO_RESOLUTIONS).optional(),
}).strict();

/** The first problem of a refused `encoding`, with the values that would work. */
function describeIssue(error: z.ZodError): string {
  const [issue] = error.issues;
  const reason = issue.code === 'unrecognized_keys'
    ? `unknown option ${issue.keys.map((k) => `"${k}"`).join(', ')}. Expected ${Object.keys(encodingOptionsSchema.shape).join(', ')}`
    : issue.message;
  return ['encoding', ...issue.path].join('.').concat(': ', reason).slice(0, 300);
}

/**
 * Checks `encoding` of `POST /v1/assets/:id/process` and returns what to store
 * for the video: `undefined` leaves its earlier options as they are, `null`
 * forgets them. Refused where the operator keeps this choice.
 */
export function acceptEncodingOptions(requested: unknown): EncodingOptions | null | undefined {
  if (requested === undefined || requested === null) return requested;
  if (!encodingOverrides) {
    throw new AppError(403, 'This server does not accept encoding options.', 'encoding_options_disabled');
  }
  const parsed = encodingOptionsSchema.safeParse(requested);
  if (!parsed.success) throw new AppError(400, describeIssue(parsed.error), 'invalid_encoding_options');
  const options = readEncodingOptions(parsed.data);
  return Object.keys(options).length > 0 ? options : null;
}

/** `encoding` of `GET /v1/config`. */
export const encodingCapabilities = {
  customizable: encodingOverrides,
  codecs: VIDEO_CODECS,
  encoders: VIDEO_ENCODERS,
  qualities: VIDEO_QUALITIES,
  resolutions: VIDEO_RESOLUTIONS,
};
