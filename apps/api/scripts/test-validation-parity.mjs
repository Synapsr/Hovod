#!/usr/bin/env node
/**
 * Validation parity: the request validation error bodies, the coerced and
 * defaulted values, and the startup errors for a bad environment must stay
 * byte-identical across dependency upgrades. The expected values live in
 * fixtures/validation-parity.json, recorded before the upgrade.
 *
 * The schema and environment checks need only the build (`npm run build` for
 * the api and worker). The HTTP checks boot the built API in self-host mode
 * against a real MySQL / Redis and run when HOVOD_TEST_STACK=1, with the same
 * variables as test-cloud-integration.mjs:
 *   HOVOD_TEST_MYSQL_ROOT_URL (default mysql://root:root@127.0.0.1:33307/mysql)
 *   HOVOD_TEST_REDIS_URL      (default redis://127.0.0.1:63790)
 *   HOVOD_TEST_S3_ENDPOINT    (default http://127.0.0.1:9000)
 *   HOVOD_TEST_PORT           (default 3456; this test uses PORT + 3)
 *
 * HOVOD_RECORD_FIXTURE=1 rewrites the fixture instead of comparing.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(HERE, '../../..');
const FIXTURE = path.join(HERE, 'fixtures/validation-parity.json');
const RECORD = process.env.HOVOD_RECORD_FIXTURE === '1';
const recorded = {};
const expected = RECORD ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));

function check(section, label, actual) {
  if (RECORD) {
    (recorded[section] ??= {})[label] = actual;
    return;
  }
  assert.ok(expected[section] && label in expected[section], `no recorded value for ${section} / ${label}`);
  assert.deepStrictEqual(actual, expected[section][label], `${section} / ${label}`);
}

/* ─── Schemas used without a database ─────────────────────── */

test('asset list query: parsed values and error details', async () => {
  const { parseAssetListQuery } = await import('../dist/services/asset-list.js');
  const cases = {
    empty: {},
    coerced: { limit: '25', status: 'ready, error,ready', include: 'counts, views', sort: 'title', q: '  cats  ' },
    metadata: { 'metadata.team': 'blue', 'metadata.a.b': 'c' },
    badLimit: { limit: 'abc' },
    limitTooBig: { limit: '500' },
    fractionalLimit: { limit: '2.5' },
    badStatus: { status: 'ready,deleted' },
    emptyStatus: { status: ' , ' },
    badSort: { sort: 'views' },
    badInclude: { include: 'counts,secrets' },
    badCursor: { cursor: 'not base64!' },
    longCursor: { cursor: 'a'.repeat(600) },
    badMetadataKey: { 'metadata.': 'x' },
    wrongTypes: { q: 5, sourceType: 'ftp', fields: ['full'] },
  };
  for (const [label, input] of Object.entries(cases)) {
    let result;
    try {
      result = { ok: parseAssetListQuery(input) };
    } catch (err) {
      result = { name: err.name, fieldErrors: err.flatten().fieldErrors, formErrors: err.flatten().formErrors, issues: err.issues };
    }
    check('assetListQuery', label, JSON.parse(JSON.stringify(result)));
  }
});

/** The text of the ZodError a bad environment throws at import time, without the stack. */
function envError(file, env) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'hovod-env-parity-'));
  try {
    const result = spawnSync(process.execPath, [file], { cwd, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    const start = result.stderr.search(/^ZodError: /m);
    assert.notEqual(start, -1, `expected a ZodError from ${file}:\n${result.stderr}`);
    const rest = result.stderr.slice(start);
    const end = rest.search(/\n {4}at /);
    return { status: result.status, error: end === -1 ? rest : rest.slice(0, end) };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const S3_ENV = {
  S3_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'hovod-vod',
  S3_ACCESS_KEY_ID: 'test',
  S3_SECRET_ACCESS_KEY: 'test',
};

test('API environment: startup error text', () => {
  const apiEnv = path.join(ROOT_DIR, 'apps/api/dist/env.js');
  check('apiEnv', 'missing', envError(apiEnv, {}));
  check('apiEnv', 'invalid', envError(apiEnv, {
    ...S3_ENV,
    DATABASE_URL: 'mysql://localhost/hovod',
    S3_PUBLIC_BASE_URL: 'not a url',
    NODE_ENV: 'staging',
    PORT: 'eighty',
    JWT_SECRET: 'x'.repeat(40),
  }));
  check('apiEnv', 'cloudGroup', envError(apiEnv, {
    ...S3_ENV,
    DATABASE_URL: 'mysql://localhost/hovod',
    S3_PUBLIC_BASE_URL: 'http://localhost:9000/hovod-vod',
    JWT_SECRET: 'x'.repeat(40),
    HOVOD_CLOUD: 'true',
  }));
});

test('worker environment: startup error text', () => {
  const workerEnv = path.join(ROOT_DIR, 'apps/worker/dist/env.js');
  check('workerEnv', 'missing', envError(workerEnv, {}));
  check('workerEnv', 'invalid', envError(workerEnv, {
    ...S3_ENV,
    DATABASE_URL: 'mysql://localhost/hovod',
    WEBHOOK_URL: 'nope',
    WORKER_CONCURRENCY: '0',
    LLM_PROVIDER: 'other',
  }));
});

/* ─── HTTP error bodies through the booted API ────────────── */

const STACK = Boolean(process.env.HOVOD_TEST_STACK);
const MYSQL_ROOT = process.env.HOVOD_TEST_MYSQL_ROOT_URL ?? 'mysql://root:root@127.0.0.1:33307/mysql';
const S3_ENDPOINT = process.env.HOVOD_TEST_S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const PORT = Number(process.env.HOVOD_TEST_PORT ?? 3456) + 3;
const DB_NAME = 'hovod_it_validation';

test('HTTP validation error bodies', { skip: STACK ? false : 'HOVOD_TEST_STACK not set' }, async () => {
  const conn = await mysql.createConnection(MYSQL_ROOT);
  await conn.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
  await conn.query(`CREATE DATABASE \`${DB_NAME}\``);
  await conn.end();

  const uploadDir = mkdtempSync(path.join(os.tmpdir(), 'hovod-validation-uploads-'));
  const child = spawn(process.execPath, ['apps/api/dist/index.js'], {
    cwd: ROOT_DIR,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      PORT: String(PORT),
      UPLOAD_DIR: uploadDir,
      DATABASE_URL: MYSQL_ROOT.replace(/\/[^/?]*(\?.*)?$/, `/${DB_NAME}$1`),
      REDIS_URL: process.env.HOVOD_TEST_REDIS_URL ?? 'redis://127.0.0.1:63790',
      S3_ENDPOINT,
      S3_REGION: 'us-east-1',
      S3_BUCKET: process.env.HOVOD_TEST_S3_BUCKET ?? 'hovod-vod',
      S3_ACCESS_KEY_ID: process.env.HOVOD_TEST_S3_KEY ?? 'minioadmin',
      S3_SECRET_ACCESS_KEY: process.env.HOVOD_TEST_S3_SECRET ?? 'minioadmin',
      S3_PUBLIC_BASE_URL: `${S3_ENDPOINT}/hovod-vod`,
      JWT_SECRET: 'validation-parity-secret-'.repeat(2),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const exited = new Promise((resolve) => child.on('exit', resolve));

  try {
    const started = Date.now();
    for (;;) {
      if (Date.now() - started > 30_000) throw new Error(`API did not become ready:\n${log}`);
      const done = await Promise.race([exited, new Promise((r) => setTimeout(() => r(null), 300))]);
      if (done !== null) throw new Error(`API exited early with code ${done}:\n${log}`);
      try {
        if ((await fetch(`http://127.0.0.1:${PORT}/health/ready`)).ok) break;
      } catch {}
    }

    let token;
    const send = async (method, url, body) => {
      const headers = {};
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (token) headers.authorization = `Bearer ${token}`;
      const r = await fetch(`http://127.0.0.1:${PORT}${url}`, {
        method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      });
      const text = await r.text();
      return { status: r.status, body: text };
    };

    // Public endpoints.
    check('http', 'signup: empty body', await send('POST', '/v1/auth/signup', {}));
    check('http', 'signup: wrong formats', await send('POST', '/v1/auth/signup', { email: 'nope', password: 'short', name: '', locale: 'xx' }));
    check('http', 'signup: wrong types', await send('POST', '/v1/auth/signup', { email: 5, password: null, name: ['a'] }));
    check('http', 'signup: array body', await send('POST', '/v1/auth/signup', '[]'));
    check('http', 'login: missing password', await send('POST', '/v1/auth/login', { email: 'someone@example.test' }));
    check('http', 'forgot password: long email', await send('POST', '/v1/auth/forgot-password', { email: `${'a'.repeat(250)}@example.test` }));
    check('http', 'analytics: events not an array', await send('POST', '/v1/analytics/events', { events: 'x' }));
    check('http', 'analytics: empty body', await send('POST', '/v1/analytics/events', {}));

    const signup = await send('POST', '/v1/auth/signup', { email: 'parity@example.test', password: 'password123', name: 'Parity' });
    assert.equal(signup.status, 201, signup.body);
    token = JSON.parse(signup.body).data.token;
    const me = JSON.parse((await send('GET', '/v1/auth/me')).body).data;
    const orgId = me.org?.id ?? me.currentOrg?.id ?? me.orgs?.[0]?.id;
    assert.ok(orgId, `no org id in /v1/auth/me: ${JSON.stringify(me)}`);

    // Authenticated endpoints.
    check('http', 'create asset: empty title', await send('POST', '/v1/assets', { title: '' }));
    check('http', 'create asset: bad metadata', await send('POST', '/v1/assets', { title: 'x', metadata: { '': 'v', k: 5 } }));
    const created = await send('POST', '/v1/assets', { title: 'Parity asset' });
    assert.equal(created.status, 201, created.body);
    const assetId = JSON.parse(created.body).data.id;
    check('http', 'import: bad url', await send('POST', `/v1/assets/${assetId}/import`, { sourceUrl: 'not a url' }));
    check('http', 'import: ftp url', await send('POST', `/v1/assets/${assetId}/import`, { sourceUrl: 'ftp://example.test/video.mp4' }));
    check('http', 'update asset: wrong types', await send('PATCH', `/v1/assets/${assetId}`, { title: 7, description: 'x'.repeat(10001), publicSettings: { allowDownload: 'yes' } }));
    check('http', 'part url: bad part number', await send('POST', `/v1/assets/${assetId}/multipart/part-url`, { uploadId: 'u', partNumber: 0 }));
    check('http', 'complete: bad parts', await send('POST', `/v1/assets/${assetId}/multipart/complete`, { uploadId: 'u', parts: [{ PartNumber: 1.5 }] }));
    check('http', 'list assets: bad query', await send('GET', '/v1/assets?limit=abc&status=deleted&sort=size'));
    const list = await send('GET', '/v1/assets?limit=5');
    check('http', 'list assets: coerced limit', { status: list.status, pagination: { limit: JSON.parse(list.body).pagination.limit } });
    const listDefault = await send('GET', '/v1/assets');
    check('http', 'list assets: default limit', { status: listDefault.status, pagination: { limit: JSON.parse(listDefault.body).pagination.limit } });
    check('http', 'settings: bad color and theme', await send('PATCH', '/v1/settings', { primaryColor: 'red', theme: 'blue', aiAutoTranscribe: 'yes' }));
    check('http', 'api key: bad scopes and expiry', await send('POST', `/v1/orgs/${orgId}/api-keys`, { name: '', scopes: ['admin'], expiresAt: 'tomorrow' }));
    check('http', 'api key: empty scopes', await send('POST', `/v1/orgs/${orgId}/api-keys`, { name: 'k', scopes: [] }));
    check('http', 'org: bad webhook', await send('PATCH', `/v1/orgs/${orgId}`, { webhookUrl: 'hook' }));
    check('http', 'invite: bad email and role', await send('POST', `/v1/orgs/${orgId}/members/invite`, { email: 'x', role: 'owner' }));
    check('http', 'change password: short', await send('POST', '/v1/auth/change-password', { currentPassword: '', newPassword: 'short' }));
  } finally {
    child.kill('SIGTERM');
    await exited;
    rmSync(uploadDir, { recursive: true, force: true });
    const c = await mysql.createConnection(MYSQL_ROOT);
    await c.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
    await c.end();
  }
});

test.after(() => {
  if (!RECORD) return;
  // Keep sections that were not run this time (the HTTP checks need the stack).
  let previous = {};
  try { previous = JSON.parse(readFileSync(FIXTURE, 'utf8')); } catch {}
  writeFileSync(FIXTURE, `${JSON.stringify({ ...previous, ...recorded }, null, 2)}\n`);
  console.log(`recorded ${FIXTURE}`);
});
