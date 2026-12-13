import Fastify, { LogController, type FastifyLoggerOptions, type FastifyRequest } from 'fastify';
import { loggerOptions, registerErrorHandler } from './middleware/error-handler.js';

function redactDiagnostic(text: string): string {
  return text
    .replace(/\b(?!file:)[a-z][\w+.-]{0,20}:\/\/\S+|\?\S+/gi, '[URL]')
    .replace(/\b(?:invitations|invite|reset-password)\/\S+/gi, '[URL]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+|(?:mk_live_|sk_live_|sk_test_|whsec_)[\w*-]+/g, '[REDACTED]')
    .replace(/\b(?:x-amz-signature|signature|api[-_]?key|token)["']?\s*[:=]\s*["']?[^\s"',}]+/gi, '[REDACTED]')
    // Invitation and password-reset tokens are 32 random bytes in base64url.
    .replace(/(?<![\w-])[\w-]{43}(?![\w-])/g, '[REDACTED]')
    // Preserve local JS/TS source locations in stack frames.
    .replace(/(^|[\s"'(=:])\/\S+/g, (path, prefix) =>
      /\.[cm]?[jt]s:\d+:\d+\)?$/.test(path) ? path : prefix + '[URL]');
}

function serializeRequestError(error: unknown) {
  if (!(error instanceof Error)) return { type: 'Error' };
  // Database errors arrive here already reduced by unwrapDbError (logger hook).
  const { code, statusCode, errno, sqlState } = error as Error & {
    code?: unknown; statusCode?: unknown; errno?: unknown; sqlState?: unknown;
  };
  return {
    type: error.constructor.name,
    code: typeof code === 'string' ? redactDiagnostic(code) : typeof code === 'number' ? code : undefined,
    statusCode: typeof statusCode === 'number' ? statusCode : undefined,
    errno: typeof errno === 'number' ? errno : undefined,
    sqlState: typeof sqlState === 'string' ? redactDiagnostic(sqlState) : undefined,
    message: typeof error.message === 'string' ? redactDiagnostic(error.message) : undefined,
    stack: typeof error.stack === 'string' ? redactDiagnostic(error.stack) : undefined,
  };
}

export function createServer(stream?: FastifyLoggerOptions['stream']) {
  const app = Fastify({
    logger: { ...loggerOptions, stream },
    // The default request and not-found messages can include the entire URL.
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 1_048_576, // 1 MB max JSON body
  });

  // Keep startup diagnostics intact. Request errors can include credentials
  // in their messages, stacks, causes and provider-specific properties.
  app.setChildLoggerFactory((logger, bindings, options) => logger.child(bindings, {
    ...options,
    serializers: {
      req: (request: FastifyRequest) => ({
        method: request.method,
        route: request.routeOptions?.url ?? 'unmatched',
      }),
      err: serializeRequestError,
      // Fastify can interpolate a raw path into a warning after a double send.
      msg: (message: string) => typeof message === 'string' ? redactDiagnostic(message) : message,
    },
  }));

  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ req: request, statusCode: reply.statusCode, responseTime: reply.elapsedTime }, 'request completed');
  });
  registerErrorHandler(app);
  return app;
}
