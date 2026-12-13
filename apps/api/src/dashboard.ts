import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { isIndexablePath, stripRobotsMeta } from './robots.js';

/**
 * Serves the built dashboard (SPA + embed entry) from `dashboardDir`.
 * Returns false when the directory does not exist (API-only deployment).
 */
export function registerDashboard(
  app: FastifyInstance,
  dashboardDir: string,
  options: { indexable: boolean },
): boolean {
  if (!existsSync(dashboardDir)) return false;

  app.register(fastifyStatic, {
    root: dashboardDir,
    wildcard: false,
    // Hashed assets (js/css) are immutable — cache forever
    // index.html must always be revalidated to pick up new deploys
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  });

  // The embed player ships as its own lightweight entry (embed.html) so third-party pages
  // do not download the dashboard bundle. Fall back to the SPA when it is missing.
  const hasEmbedEntry = existsSync(path.join(dashboardDir, 'embed.html'));

  // When public pages are indexable, `/watch/*` is served from the SPA entry without
  // its `noindex` meta tag. Read lazily so a rebuilt dashboard is picked up.
  const watchHtml = (): string =>
    stripRobotsMeta(readFileSync(path.join(dashboardDir, 'index.html'), 'utf8'));

  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/v1/') || request.url.startsWith('/health/')) {
      reply.code(404);
      return { error: 'Not found' };
    }
    reply.header('Cache-Control', 'no-cache');
    if (hasEmbedEntry && request.url.startsWith('/embed/')) {
      return reply.sendFile('embed.html');
    }
    if (isIndexablePath(request.url, options.indexable)) {
      return reply.type('text/html; charset=utf-8').send(watchHtml());
    }
    return reply.sendFile('index.html');
  });

  return true;
}
