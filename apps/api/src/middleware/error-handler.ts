import { unwrapDbError } from '@hovod/db';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod/v3';
import { env } from '../env.js';

// Pino builds msg from err.message before running its error serializer.
export const loggerOptions = {
  hooks: {
    logMethod(args, method) {
      const [first] = args;
      if (first instanceof Error) {
        args[0] = unwrapDbError(first);
      } else if (first && typeof first === 'object' && 'err' in first) {
        args[0] = { ...first, err: unwrapDbError(first.err) };
      }
      method.apply(this, args);
    },
  },
} satisfies FastifyServerOptions['logger'];

export class AppError extends Error {
  public readonly statusCode: number;
  /** Optional machine-readable code, serialised next to `error` (e.g. `storage_limit`). */
  public readonly code?: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    if (code) this.code = code;
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, message);
  }
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error, request, reply) => {
    const status = (error as { statusCode?: unknown }).statusCode;
    // The rest of an oversized body is never read: close the connection instead
    // of keeping it alive behind bytes the client is still sending.
    if (status === 413) reply.header('connection', 'close');

    if (error instanceof AppError) {
      if (error.code === 'queue_unavailable') reply.header('Retry-After', '5');
      return reply.code(error.statusCode).send(
        error.code ? { error: error.message, code: error.code } : { error: error.message },
      );
    }

    if (error instanceof ZodError) {
      const response: { error: string; details?: Record<string, string[]> } = {
        error: 'Validation failed',
      };
      if (env.NODE_ENV !== 'production') {
        response.details = error.flatten().fieldErrors as Record<string, string[]>;
      }
      return reply.code(400).send(response);
    }

    // Framework/plugin errors carry their own status (429 rate limit, 413 body too large,
    // 400 malformed JSON, 415 unsupported media type) — surface them instead of a 500.
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const message = (error as Error).message || 'Request failed';
      return reply.code(status).send(status === 413 ? { error: message, code: 'payload_too_large' } : { error: message });
    }

    request.log.error({ err: error }, 'request failed');
    return reply.code(500).send({ error: 'Internal server error' });
  });
}
