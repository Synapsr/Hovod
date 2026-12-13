import { Transform, type Readable, type TransformCallback, type Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../middleware/error-handler.js';

/**
 * Request body size limits for the routes that bypass the JSON parser.
 *
 * Small bodies (images, Stripe webhook) are buffered by Fastify itself with
 * `parseAs: 'buffer'`, which enforces the route's `bodyLimit` on the
 * Content-Length header *and* on the bytes actually received, so a chunked
 * body without Content-Length is cut off at the limit too.
 *
 * The direct video upload is streamed to disk: it goes through
 * `byteLimitTransform()`, which fails the pipeline as soon as the limit is crossed.
 */

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

export const BODY_LIMITS = {
  VIDEO_UPLOAD: 5 * GiB,
  THUMBNAIL: 10 * MiB,
  LOGO: 5 * MiB,
  STRIPE_WEBHOOK: 2 * MiB,
} as const;

export const PAYLOAD_TOO_LARGE_CODE = 'payload_too_large';

export class PayloadTooLargeError extends AppError {
  constructor(limit: number) {
    super(413, `Request body is too large (limit ${formatBytes(limit)})`, PAYLOAD_TOO_LARGE_CODE);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes >= GiB && bytes % GiB === 0) return `${bytes / GiB} GB`;
  if (bytes >= MiB && bytes % MiB === 0) return `${bytes / MiB} MB`;
  return `${bytes} bytes`;
}

/**
 * Replace every content-type parser of an encapsulated scope with one that
 * hands the handler the exact raw bytes as a Buffer, bounded by the route's
 * `bodyLimit` while reading (413 once exceeded, with or without Content-Length).
 */
export function useRawBufferParser(scope: FastifyInstance): void {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => {
    done(null, body);
  });
}

/** Reject up front when the declared Content-Length already exceeds the limit. */
export function assertContentLengthWithin(contentLength: string | undefined, limit: number): void {
  if (contentLength === undefined || contentLength === '') return;
  const declared = Number(contentLength);
  if (Number.isFinite(declared) && declared > limit) throw new PayloadTooLargeError(limit);
}

/**
 * Pass-through stream that counts bytes and errors with `PayloadTooLargeError`
 * as soon as more than `limit` bytes went through. Nothing past the limit is forwarded.
 */
export function byteLimitTransform(limit: number): Transform & { readonly bytes: number } {
  let bytes = 0;
  const transform = new Transform({
    transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
      bytes += chunk.length;
      if (bytes > limit) {
        callback(new PayloadTooLargeError(limit));
        return;
      }
      callback(null, chunk);
    },
  });
  Object.defineProperty(transform, 'bytes', { get: () => bytes });
  return transform as Transform & { readonly bytes: number };
}

/**
 * Stream `source` into `destination` through `byteLimitTransform(limit)` and
 * resolve with the number of bytes written.
 *
 * The request stream is piped rather than handed to `pipeline()`: a failing
 * pipeline destroys every stream it owns, and destroying the request resets the
 * socket before a 413 can be sent. A source that closes before its end (client
 * disconnect) fails the copy the same way an error would.
 */
export async function streamWithLimit(source: Readable, limit: number, destination: Writable): Promise<number> {
  const counter = byteLimitTransform(limit);
  const onError = (err: Error) => counter.destroy(err);
  const onClose = () => {
    if (!source.readableEnded) counter.destroy(new Error('Request body closed before it was complete'));
  };
  source.on('error', onError);
  source.on('close', onClose);
  source.pipe(counter);
  try {
    await pipeline(counter, destination);
    return counter.bytes;
  } finally {
    source.unpipe(counter);
    source.off('error', onError);
    source.off('close', onClose);
  }
}
