import Fastify, { type FastifyLoggerOptions, type FastifyRequest } from 'fastify';
import { loggerOptions, registerErrorHandler } from './middleware/error-handler.js';

export function createServer(stream?: FastifyLoggerOptions['stream']) {
  const app = Fastify({
    logger: { ...loggerOptions, stream },
    // The default request and not-found messages can include the entire URL.
    disableRequestLogging: true,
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
      err: (error: unknown) => ({ type: error instanceof Error ? error.constructor.name : 'Error' }),
      // Fastify can interpolate a raw path into a warning after a double send.
      msg: (message: string) => typeof message === 'string' && message.includes('/') ? 'Request diagnostic omitted' : message,
    },
  }));

  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ req: request, statusCode: reply.statusCode, responseTime: reply.elapsedTime }, 'request completed');
  });
  registerErrorHandler(app);
  return app;
}
