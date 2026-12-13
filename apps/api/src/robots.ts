import type { FastifyInstance } from 'fastify';

/** Directive sent on every response unless indexing of public pages is enabled. */
export const NOINDEX_VALUE = 'noindex, nofollow';

/** Public watch pages: the only pages an operator can open to search engines. */
const INDEXABLE_PREFIX = '/watch/';

const pathOf = (url: string): string => {
  const q = url.search(/[?#]/);
  return q === -1 ? url : url.slice(0, q);
};

/** True when `url` is a public watch page that may be indexed (opt-in only). */
export function isIndexablePath(url: string, indexable: boolean): boolean {
  return indexable && pathOf(url).startsWith(INDEXABLE_PREFIX);
}

/** Body of `/robots.txt` for the given mode. */
export function robotsTxt(indexable: boolean): string {
  return indexable
    ? `User-agent: *\nAllow: ${INDEXABLE_PREFIX}\nDisallow: /\n`
    : 'User-agent: *\nDisallow: /\n';
}

/**
 * Keeps the app out of search engines: `/robots.txt` plus an `X-Robots-Tag` header
 * on every response (pages, API JSON, errors). Watch pages are shared as "unlisted"
 * links, so they are never indexable by default. With `indexable` set, `/watch/*`
 * alone is opened up; the dashboard and the API stay excluded.
 *
 * The header has no effect on iframes, so third-party embeds are unaffected.
 */
export function registerRobotsPolicy(app: FastifyInstance, options: { indexable: boolean }): void {
  const { indexable } = options;

  app.get('/robots.txt', async (_request, reply) => {
    reply.header('Content-Type', 'text/plain; charset=utf-8');
    reply.header('Cache-Control', 'public, max-age=3600');
    return robotsTxt(indexable);
  });

  app.addHook('onSend', async (request, reply) => {
    if (isIndexablePath(request.url, indexable)) return;
    reply.header('X-Robots-Tag', NOINDEX_VALUE);
  });
}

const ROBOTS_META_RE = /[ \t]*<meta\s+name="robots"[^>]*>\s*\n?/i;

/** Removes the `noindex` meta tag from an HTML entry point (used for indexable watch pages). */
export function stripRobotsMeta(html: string): string {
  return html.replace(ROBOTS_META_RE, '');
}
