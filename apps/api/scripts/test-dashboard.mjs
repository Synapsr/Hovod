#!/usr/bin/env node
/**
 * Built dashboard served by the API: SPA entry, embed entry, hashed assets, SPA fallback,
 * conditional and range requests, and path-traversal attempts staying inside the dashboard root.
 *
 * Run with: node --test apps/api/scripts/test-dashboard.mjs   (after `npm run build -w @hovod/api`)
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';

const { registerDashboard } = await import('../dist/dashboard.js');

const INDEX_HTML = '<!doctype html><html><head><title>Hovod Dashboard</title></head><body><div id="root"></div></body></html>';
const EMBED_HTML = '<!doctype html><html><head><title>Hovod Player</title></head><body></body></html>';
const ASSET_JS = 'console.log("main");\n'.repeat(20);

const root = mkdtempSync(path.join(tmpdir(), 'hovod-dashboard-'));
const dir = path.join(root, 'dist');
mkdirSync(path.join(dir, 'assets'), { recursive: true });
writeFileSync(path.join(dir, 'index.html'), INDEX_HTML);
writeFileSync(path.join(dir, 'embed.html'), EMBED_HTML);
writeFileSync(path.join(dir, 'assets', 'main-abc123.js'), ASSET_JS);
writeFileSync(path.join(root, 'secret.txt'), 'outside the dashboard root');
writeFileSync(path.join(dir, '.env'), 'SECRET=1');
test.after(() => rmSync(root, { recursive: true, force: true }));

async function build() {
  const app = Fastify();
  app.get('/v1/ping', async () => ({ data: 'pong' }));
  assert.equal(registerDashboard(app, dir, { indexable: false }), true);
  await app.ready();
  return app;
}

test('returns false when the dashboard directory is missing', async () => {
  const app = Fastify();
  assert.equal(registerDashboard(app, path.join(root, 'nope'), { indexable: false }), false);
  await app.close();
});

test('serves the SPA entry, the embed entry and hashed assets', async () => {
  const app = await build();
  const index = await app.inject('/');
  assert.equal(index.statusCode, 200);
  assert.match(index.headers['content-type'], /^text\/html/);
  assert.equal(index.body, INDEX_HTML);

  const embed = await app.inject('/embed.html');
  assert.equal(embed.statusCode, 200);
  assert.equal(embed.body, EMBED_HTML);

  const asset = await app.inject('/assets/main-abc123.js');
  assert.equal(asset.statusCode, 200);
  assert.match(asset.headers['content-type'], /javascript/);
  assert.equal(asset.body, ASSET_JS);
  assert.ok(asset.headers.etag);
  assert.equal(asset.headers['accept-ranges'], 'bytes');
  await app.close();
});

test('SPA fallback: /embed/* gets the embed entry, other routes the SPA, API paths stay JSON 404', async () => {
  const app = await build();
  const embed = await app.inject('/embed/pb_123');
  assert.equal(embed.statusCode, 200);
  assert.equal(embed.body, EMBED_HTML);

  const spa = await app.inject('/watch/pb_123');
  assert.equal(spa.statusCode, 200);
  assert.equal(spa.body, INDEX_HTML);

  const api = await app.inject('/v1/nope');
  assert.equal(api.statusCode, 404);
  assert.deepEqual(api.json(), { error: 'Not found' });

  const ping = await app.inject('/v1/ping');
  assert.deepEqual(ping.json(), { data: 'pong' });
  await app.close();
});

test('conditional and range requests on assets', async () => {
  const app = await build();
  const first = await app.inject('/assets/main-abc123.js');
  const cached = await app.inject({ url: '/assets/main-abc123.js', headers: { 'if-none-match': first.headers.etag } });
  assert.equal(cached.statusCode, 304);

  const range = await app.inject({ url: '/assets/main-abc123.js', headers: { range: 'bytes=0-9' } });
  assert.equal(range.statusCode, 206);
  assert.equal(range.body, ASSET_JS.slice(0, 10));
  await app.close();
});

test('traversal and dotfile requests never leak files outside the served bundle', async () => {
  const app = await build();
  for (const url of [
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/assets/../../secret.txt',
    '/assets/%2e%2e/%2e%2e/secret.txt',
    '/assets/..%2f..%2fsecret.txt',
    '//secret.txt',
    '/.env',
  ]) {
    const res = await app.inject(url);
    assert.ok(!res.body.includes('outside the dashboard root'), `${url} leaked secret.txt`);
    assert.ok(!res.body.includes('SECRET=1'), `${url} leaked .env`);
  }
  await app.close();
});
