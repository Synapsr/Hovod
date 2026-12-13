#!/usr/bin/env node
/**
 * Search-engine policy: `/robots.txt`, `X-Robots-Tag` on every response, and the
 * opt-in `PUBLIC_PAGES_INDEXABLE` mode that opens `/watch/*` only.
 *
 * Run with: node --test apps/api/scripts/test-robots.mjs   (after `npm run build -w @hovod/api`)
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';

const { registerRobotsPolicy, robotsTxt, stripRobotsMeta } = await import('../dist/robots.js');
const { registerDashboard } = await import('../dist/dashboard.js');

const INDEX_HTML = '<!doctype html><html><head>\n    <meta name="robots" content="noindex, nofollow" />\n    <title>Hovod Dashboard</title></head><body><div id="root"></div></body></html>';
const EMBED_HTML = '<!doctype html><html><head><meta name="robots" content="noindex, nofollow" /><title>Hovod Player</title></head><body></body></html>';
const NOINDEX = 'noindex, nofollow';

const dir = mkdtempSync(path.join(tmpdir(), 'hovod-robots-'));
writeFileSync(path.join(dir, 'index.html'), INDEX_HTML);
writeFileSync(path.join(dir, 'embed.html'), EMBED_HTML);
test.after(() => rmSync(dir, { recursive: true, force: true }));

async function build(indexable) {
  const app = Fastify();
  registerRobotsPolicy(app, { indexable });
  app.get('/v1/ping', async () => ({ data: 'pong' }));
  registerDashboard(app, dir, { indexable });
  await app.ready();
  return app;
}

test('default mode: robots.txt disallows everything', async () => {
  const app = await build(false);
  const res = await app.inject('/robots.txt');
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /^text\/plain/);
  assert.equal(res.body, 'User-agent: *\nDisallow: /\n');
  assert.equal(res.headers['x-robots-tag'], NOINDEX);
  await app.close();
});

test('default mode: X-Robots-Tag on API, dashboard, watch, embed, 404 and static entry', async () => {
  const app = await build(false);
  for (const url of ['/v1/ping', '/v1/missing', '/', '/library', '/watch/abc123', '/watch/abc123?t=10', '/embed/abc123', '/index.html']) {
    const res = await app.inject(url);
    assert.equal(res.headers['x-robots-tag'], NOINDEX, url);
  }
  assert.equal((await app.inject('/v1/ping')).statusCode, 200);
  assert.equal((await app.inject('/v1/missing')).statusCode, 404);
  assert.match((await app.inject('/watch/abc123')).body, /<meta name="robots" content="noindex, nofollow"/);
  assert.match((await app.inject('/embed/abc123')).body, /<meta name="robots" content="noindex, nofollow"/);
  await app.close();
});

test('indexable mode: robots.txt allows /watch/ only', async () => {
  const app = await build(true);
  const res = await app.inject('/robots.txt');
  assert.equal(res.body, 'User-agent: *\nAllow: /watch/\nDisallow: /\n');
  assert.equal(res.headers['x-robots-tag'], NOINDEX, 'robots.txt itself stays out of the index');
  await app.close();
});

test('indexable mode: /watch/* is indexable, everything else is not', async () => {
  const app = await build(true);
  for (const url of ['/watch/abc123', '/watch/abc123?t=10']) {
    const res = await app.inject(url);
    assert.equal(res.statusCode, 200, url);
    assert.equal(res.headers['x-robots-tag'], undefined, url);
    assert.doesNotMatch(res.body, /name="robots"/, `${url} must not carry the noindex meta`);
    assert.match(res.body, /id="root"/, url);
  }
  for (const url of ['/v1/ping', '/v1/missing', '/', '/library', '/embed/abc123', '/watching', '/index.html']) {
    const res = await app.inject(url);
    assert.equal(res.headers['x-robots-tag'], NOINDEX, url);
  }
  assert.match((await app.inject('/')).body, /<meta name="robots" content="noindex, nofollow"/);
  assert.match((await app.inject('/embed/abc123')).body, /<meta name="robots" content="noindex, nofollow"/);
  await app.close();
});

test('helpers', () => {
  assert.equal(robotsTxt(false), 'User-agent: *\nDisallow: /\n');
  const stripped = stripRobotsMeta(INDEX_HTML);
  assert.doesNotMatch(stripped, /robots/);
  assert.match(stripped, /<title>Hovod Dashboard<\/title>/);
});
