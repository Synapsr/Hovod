import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { isIndexablePath, stripRobotsMeta } from './robots.js';
import { assistantsEnabled, isAssistantProtocolPath, isConsentPagePath } from './assistants.js';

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

  const indexHtml = (): string => readFileSync(path.join(dashboardDir, 'index.html'), 'utf8');

  app.setNotFoundHandler(async (request, reply) => {
    // Only page loads get the SPA. API, assistant protocol paths (a route that is
    // switched off, such as registration with MCP_OAUTH_DCR=false) and any other
    // method answer a JSON 404.
    const { url } = request;
    if (
      (request.method !== 'GET' && request.method !== 'HEAD')
      || url.startsWith('/v1/') || url.startsWith('/health/')
      || isAssistantProtocolPath(url)
      || (isConsentPagePath(url) && !assistantsEnabled())
    ) {
      reply.code(404);
      return { error: 'Not found' };
    }
    if (isConsentPagePath(url)) {
      // Its URL carries a signed sign-in request: never stored by a browser or a proxy.
      return reply
        .header('Cache-Control', 'no-store')
        .header('Pragma', 'no-cache')
        .type('text/html; charset=utf-8')
        .send(indexHtml());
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
