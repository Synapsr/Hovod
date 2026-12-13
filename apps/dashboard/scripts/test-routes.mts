#!/usr/bin/env tsx
/**
 * The app's real route tree, loaded through Vite (it resolves `import.meta.env`
 * and the CSS the pages import) and rendered on the server for a given address.
 * Run with: npx tsx --test apps/dashboard/scripts/test-routes.mts
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

/* Just enough of a browser for the guards: a token store (empty: signed out). */
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  },
});

/* React, the router and the query client as the app itself loads them (one instance of each). */
const DEPS = 'virtual:route-test-deps';
const deps: Plugin = {
  name: 'route-test-deps',
  resolveId: (id) => (id === DEPS ? `\0${DEPS}` : undefined),
  load: (id) => (id === `\0${DEPS}`
    ? [
      "export { createElement } from 'react';",
      "export { renderToString } from 'react-dom/server';",
      "export * as rr from 'react-router-dom';",
      "export * as rq from '@tanstack/react-query';",
    ].join('\n')
    : undefined),
};

let vite: ViteDevServer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let i18n: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let rr: any, rq: any, createElement: any, renderToString: (node: unknown) => string;

before(async () => {
  vite = await createServer({ root, logLevel: 'error', appType: 'custom', plugins: [deps], server: { middlewareMode: true, hmr: false } });
  ({ rr, rq, createElement, renderToString } = await vite.ssrLoadModule(DEPS));
  app = await vite.ssrLoadModule('/src/App.tsx');
  i18n = await vite.ssrLoadModule('/src/lib/i18n/index.ts');
});

after(async () => {
  await vite?.close();
});

const leafIsNotFound = (path: string) => {
  const matches = rr.matchRoutes(app.appRoutes, path);
  assert.ok(matches, `${path} matches a route`);
  return matches.at(-1).route.handle?.notFound === true;
};

/** The page for `path`, rendered as the browser would show it first. */
function render(path: string): string {
  return quiet(() => renderPage(path));
}

/** Layout effects only run in a browser: React's server warning about them is noise here. */
function quiet<T>(fn: () => T): T {
  const warn = console.error;
  console.error = (...args: unknown[]) => { if (!args.some((a) => String(a).includes('useLayoutEffect'))) warn(...args); };
  try {
    return fn();
  } finally {
    console.error = warn;
  }
}

function renderPage(path: string): string {
  const router = rr.createMemoryRouter(app.appRoutes, { initialEntries: [path] });
  const client = new rq.QueryClient();
  return renderToString(
    createElement(i18n.I18nProvider, null,
      createElement(rq.QueryClientProvider, { client },
        createElement(rr.RouterProvider, { router }))),
  );
}

const UNKNOWN = ['/does-not-exist', '/some-missing-page', '/videos/abc/extra', '/settings/nope', '/watch', '/embed/abc/def', '/billing'];
const KNOWN = ['/', '/videos', '/videos/new', '/videos/abc', '/analytics', '/assistants', '/api-keys', '/members', '/settings', '/watch/abc', '/embed/abc', '/login', '/signup', '/forgot-password', '/reset-password/t', '/invite/t', '/billing/cancel', '/billing/success', '/oauth/consent'];

test('every unknown address reaches the "page not found" route, and no known one does', () => {
  for (const path of UNKNOWN) assert.equal(leafIsNotFound(path), true, path);
  for (const path of KNOWN) assert.equal(leafIsNotFound(path), false, path);
});

test('signed out, an unknown address shows "page not found", not an error or the sign-in form', () => {
  store.clear();
  for (const path of ['/does-not-exist', '/videos/abc/extra']) {
    const html = render(path);
    assert.match(html, /Page not found/, path);
    assert.doesNotMatch(html, /Something went wrong|couldn’t be shown/, path);
    assert.doesNotMatch(html, /type="password"/, `${path}: not the sign-in form`);
  }
  // A known page still asks to sign in.
  assert.match(render('/analytics'), /type="password"/);
});

test('signed in, an unknown address shows "page not found" inside the dashboard layout', () => {
  for (const path of ['/does-not-exist', '/videos/abc/extra']) {
    const chain = rr.matchRoutes(app.appRoutes, path).map((m: { route: { element?: { type?: { name?: string } } } }) => m.route.element?.type?.name);
    assert.equal(chain[1], 'AuthGuard', `${path}: behind the sign-in guard`);
    assert.ok(chain.includes('SubscriptionGate') && chain.includes('DashboardLayout'), `${path}: inside the dashboard layout (${chain.join(' > ')})`);
    assert.equal(chain.at(-1), 'NotFoundPage', path);
  }
});

test('a page that fails to render shows the error page inside the router, with a way out', async () => {
  const { RouteErrorPage } = await vite.ssrLoadModule('/src/components/RouteFallbacks.tsx');
  const Broken = () => { throw new Error('boom'); };
  // A loader error is the router's own error state, so it can be rendered on the server.
  const routes = [{ path: '/', errorElement: createElement(RouteErrorPage), children: [{ path: 'broken', loader: Broken, element: null }] }];
  const router = rr.createMemoryRouter(routes, { initialEntries: ['/broken'] });
  await new Promise<void>((resolve) => {
    if (router.state.initialized) resolve();
    else router.subscribe((s: { initialized: boolean }) => s.initialized && resolve());
  });
  store.clear();
  const html = quiet(() => renderToString(createElement(i18n.I18nProvider, null, createElement(rr.RouterProvider, { router }))));
  assert.match(html, /This page couldn’t be shown/);
  assert.match(html, /Try again/);
  assert.match(html, /href="\/login"/, 'a link out of the failing page');
  router.dispose();
});
