#!/usr/bin/env node
/**
 * Cloud-mode integration: boots the built API (apps/api/dist) in self-host mode
 * and in cloud mode with placeholder Stripe keys against a real MySQL / Redis / S3
 * and exercises the HTTP contracts (signup, /me, entitlement 402s, plan limits,
 * invitations, password reset + CLI, signed-webhook dedupe, upload size and image
 * type limits, boot refusal).
 *
 * Needs `npm run build -w @hovod/api` and a test stack. Enable with HOVOD_TEST_STACK=1
 * (skips otherwise); override the defaults with:
 *   HOVOD_TEST_MYSQL_ROOT_URL  (default mysql://root:root@127.0.0.1:33307/mysql — must allow CREATE DATABASE)
 *   HOVOD_TEST_REDIS_URL       (default redis://127.0.0.1:63790)
 *   HOVOD_TEST_S3_ENDPOINT / HOVOD_TEST_S3_KEY / HOVOD_TEST_S3_SECRET / HOVOD_TEST_S3_BUCKET
 *   HOVOD_TEST_PORT            (default 3456; the cloud boot uses PORT + 1, the fault-injection boot PORT + 2)
 *
 * Stripe is contacted with the fake key (expected: 502 from signup / checkout, 500 from
 * subscription webhooks) — no real Stripe account is touched.
 */
import { reportSkipped } from '../../../scripts/report-skipped.mjs';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import Stripe from 'stripe';
import { AbortMultipartUploadCommand, CreateMultipartUploadCommand, DeleteObjectCommand, HeadObjectCommand, ListMultipartUploadsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Redis } from 'ioredis';

if (process.env.HOVOD_TEST_STACK !== '1') {
  reportSkipped('cloud integration tests', 'requires HOVOD_TEST_STACK=1');
  process.exit(0);
}

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const ROOT = process.env.HOVOD_TEST_MYSQL_ROOT_URL ?? 'mysql://root:root@127.0.0.1:33307/mysql';
/** Same server/credentials as ROOT, another database. */
const dbUrl = (name) => ROOT.replace(/\/[^/?]*(\?.*)?$/, `/${name}$1`);
const S3_ENDPOINT = process.env.HOVOD_TEST_S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const S3_BUCKET = process.env.HOVOD_TEST_S3_BUCKET ?? 'hovod-vod';
const BASE_PORT = Number(process.env.HOVOD_TEST_PORT ?? 3456);
const UPLOAD_DIR = mkdtempSync(path.join(os.tmpdir(), 'hovod-it-uploads-'));
process.on('exit', () => rmSync(UPLOAD_DIR, { recursive: true, force: true }));
const BASE_ENV = {
  UPLOAD_DIR,
  PATH: process.env.PATH,
  REDIS_URL: process.env.HOVOD_TEST_REDIS_URL ?? 'redis://127.0.0.1:63790',
  S3_ENDPOINT, S3_REGION: 'us-east-1', S3_BUCKET,
  S3_ACCESS_KEY_ID: process.env.HOVOD_TEST_S3_KEY ?? 'minioadmin', S3_SECRET_ACCESS_KEY: process.env.HOVOD_TEST_S3_SECRET ?? 'minioadmin',
  S3_PUBLIC_BASE_URL: `${S3_ENDPOINT}/${S3_BUCKET}`,
  JWT_SECRET: 'integration-secret-'.repeat(3),
  NODE_ENV: 'test',
};
const CLOUD_ENV = {
  HOVOD_CLOUD: 'true', APP_URL: 'https://app.example.test/',
  STRIPE_SECRET_KEY: 'sk_test_placeholder_not_a_real_key', STRIPE_WEBHOOK_SECRET: 'whsec_test_integration_secret',
  STRIPE_PRICE_PRO: 'price_pro_placeholder', STRIPE_PRICE_BUSINESS: 'price_biz_placeholder',
  RESEND_API_KEY: 're_placeholder', EMAIL_FROM: 'Hovod <no-reply@example.test>',
};

let passed = 0;
const ok = (label) => { passed += 1; console.log(`  ok   ${label}`); };

async function resetDb(name) {
  const c = await mysql.createConnection(ROOT);
  await c.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await c.query(`CREATE DATABASE \`${name}\``);
  await c.end();
}

async function cliResetToken(email) {
  const cli = spawn('node', ['apps/api/dist/cli.js', 'reset-password', email], {
    cwd: repoRoot, env: { ...BASE_ENV, DATABASE_URL: dbUrl('hovod_it_selfhost') },
  });
  let output = '';
  cli.stdout.on('data', (d) => { output += d; });
  assert.equal(await new Promise((resolve) => cli.on('close', resolve)), 0);
  const token = output.match(/https?:\/\/\S+\/reset-password\/([\w-]+)/)?.[1];
  assert.ok(token, 'CLI should issue a reset link');
  return token;
}

function boot(env, port, nodeArgs = []) {
  const child = spawn('node', [...nodeArgs, 'apps/api/dist/index.js'], {
    cwd: repoRoot, env: { ...BASE_ENV, ...env, PORT: String(port), DATABASE_URL: dbUrl(env.DB) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, exited, log: () => out };
}

async function waitReady(port, exited, timeout = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const done = await Promise.race([exited, new Promise((r) => setTimeout(() => r(null), 300))]);
    if (done !== null) throw new Error(`API exited early with code ${done}`);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health/ready`);
      if (r.ok) return;
    } catch {}
  }
  throw new Error('API did not become ready');
}

async function api(port, method, path, body, token, headers = {}) {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  let json = null;
  try { json = await r.json(); } catch {}
  return { status: r.status, json };
}

/** Raw request through node:http: chunked unless a content-length header is given. */
function rawSend(port, method, path, chunks, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers });
    let answered = false;
    req.on('response', (res) => {
      answered = true;
      let raw = '';
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', (err) => { if (!answered) reject(err); });
    for (const c of chunks) req.write(c);
    req.end();
  });
}

/** Minimal PNG header (signature + IHDR) — enough for the type and dimension checks. */
function tinyPng(width, height) {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0); ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8); ihdr.writeUInt32BE(height, 12); ihdr.set([8, 6, 0, 0, 0], 16);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(16)]);
}

/** Minimal baseline JPEG (SOI, SOF0 with the dimensions, SOS, EOI). */
function tinyJpeg(width, height) {
  const frame = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.from([0xff, 0xda, 0x00, 0x08]), Buffer.alloc(32), Buffer.from([0xff, 0xd9])]);
}

const s3 = new S3Client({
  endpoint: S3_ENDPOINT, region: 'us-east-1', forcePathStyle: true,
  credentials: { accessKeyId: BASE_ENV.S3_ACCESS_KEY_ID, secretAccessKey: BASE_ENV.S3_SECRET_ACCESS_KEY },
});
const keyOf = (url) => url.slice(`${BASE_ENV.S3_PUBLIC_BASE_URL}/`.length);
async function listKeys(prefix) {
  const r = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: prefix }));
  return (r.Contents ?? []).map((o) => o.Key).sort();
}
async function objectExists(key) {
  try { await s3.send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key: key })); return true; } catch { return false; }
}
/** Unfinished multipart uploads at exactly `key`. */
async function uploadsAt(key) {
  return ((await s3.send(new ListMultipartUploadsCommand({ Bucket: S3_BUCKET, Prefix: key }))).Uploads ?? []).filter((u) => u.Key === key);
}
/** Objects and multipart uploads that belong to no Hovod asset (another application sharing the bucket). */
async function plantForeign(objects, uploads) {
  for (const key of objects) await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: 'foreign' }));
  for (const key of uploads) await s3.send(new CreateMultipartUploadCommand({ Bucket: S3_BUCKET, Key: key }));
}
async function assertForeignKept(objects, uploads) {
  for (const key of objects) assert.ok(await objectExists(key), `${key} kept`);
  for (const key of uploads) assert.equal((await uploadsAt(key)).length, 1, `${key} kept`);
}
async function removeForeign(objects, uploads) {
  for (const key of objects) await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key })).catch(() => {});
  for (const key of uploads) {
    for (const u of await uploadsAt(key).catch(() => [])) {
      await s3.send(new AbortMultipartUploadCommand({ Bucket: S3_BUCKET, Key: key, UploadId: u.UploadId })).catch(() => {});
    }
  }
}
/** The worker's maintenance sweep, run against one test database. */
async function sweepWith(dbName, now) {
  const { sweepAbandonedUploads } = await import('../../worker/dist/maintenance.js');
  const { createDb } = await import('@hovod/db');
  const handle = createDb(dbUrl(dbName));
  try { return await sweepAbandonedUploads(handle.db, s3, S3_BUCKET, now); } finally { await handle.pool.end(); }
}

/** Start an upload, send `bytes`, then drop the connection after `delayMs`. */
function abortedUpload(port, assetPath, headers, bytes, delayMs) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'PUT', path: assetPath, headers });
    req.on('error', () => {});
    req.write(bytes, () => setTimeout(() => { req.destroy(); resolve(); }, delayMs));
  });
}
async function mysqlExec(url, sql, params) {
  const c = await mysql.createConnection(url);
  try { await c.execute(sql, params); } finally { await c.end(); }
}
/** Text protocol (CREATE TRIGGER cannot be prepared). */
async function mysqlQuery(url, sql, params) {
  const c = await mysql.createConnection(url);
  try { const [rows] = await c.query(sql, params); return rows; } finally { await c.end(); }
}
const uploadFiles = (assetId) => { try { return readdirSync(path.join(UPLOAD_DIR, assetId)).sort(); } catch { return []; } };
/** The file a direct upload published: the name recorded in its source key, unique to the attempt. */
const sourceFile = (sourceKey) => {
  const name = path.posix.basename(sourceKey);
  assert.match(name, /^input\.[\w-]{12}\.mp4$/);
  return name;
};
async function waitUntil(cond, label, timeout = 5000) {
  const start = Date.now();
  while (!(await cond())) {
    if (Date.now() - start > timeout) assert.fail(label);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * An AI assistant connecting through the OAuth server: discovery (any origin),
 * dynamic registration, authorize, consent with a dashboard session, token.
 */
async function connectAssistant(port, issuer, session, orgId) {
  const base = `http://127.0.0.1:${port}`;
  const discovery = await fetch(`${base}/.well-known/oauth-authorization-server`, { headers: { origin: 'https://vscode.dev' } });
  const meta = await discovery.json();
  assert.equal(discovery.status, 200);
  assert.equal(discovery.headers.get('access-control-allow-origin'), '*');
  assert.equal(meta.issuer, issuer);
  assert.equal(meta.token_endpoint, `${issuer}/oauth/token`);
  const resource = await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json();
  assert.equal(resource.resource, `${issuer}/mcp`);

  const registered = await fetch(`${base}/oauth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Stack test', redirect_uris: ['http://127.0.0.1/callback'] }),
  });
  const client = await registered.json();
  assert.equal(registered.status, 201);

  const verifier = randomBytes(32).toString('base64url');
  const redirectUri = 'http://127.0.0.1:8123/callback';
  const authorize = await fetch(`${base}/oauth/authorize?${new URLSearchParams({
    response_type: 'code', client_id: client.client_id, redirect_uri: redirectUri, state: 'st',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  })}`, { redirect: 'manual' });
  assert.equal(authorize.status, 302);
  const consent = new URL(authorize.headers.get('location'));
  assert.equal(`${consent.origin}${consent.pathname}`, `${issuer}/oauth/consent`);
  const request = consent.searchParams.get('request');

  const preview = await api(port, 'POST', '/v1/oauth/consent/preview', { request }, session);
  assert.equal(preview.status, 200);
  const decision = await api(port, 'POST', '/v1/oauth/consent/decision', { request, allow: true, orgIds: [orgId], access: 'write' }, session);
  assert.equal(decision.status, 200);
  const back = new URL(decision.json.data.redirectTo);
  assert.equal(back.searchParams.get('iss'), issuer);
  assert.equal(back.searchParams.get('state'), 'st');

  const token = await fetch(`${base}/oauth/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: redirectUri, client_id: client.client_id, code_verifier: verifier }),
  });
  const tokens = await token.json();
  assert.equal(token.status, 200);
  assert.match(tokens.access_token, /^hvd_at_/);
  return { clientId: client.client_id, tokens, preview: preview.json.data };
}

async function oauthForm(port, path, form) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form),
  });
  return { status: res.status, json: await res.json() };
}

/* ═══ 1. Self-host ═══════════════════════════════════════════ */
console.log('\n[1] self-host boot (HOVOD_CLOUD unset)');
await resetDb('hovod_it_selfhost');
{
  const port = BASE_PORT;
  // An unused cloud setting, even malformed, must not stop a self-hosted install from booting.
  const p = boot({ DB: 'hovod_it_selfhost', STRIPE_TRIAL_DAYS: 'not-a-number' }, port);
  try {
    await waitReady(port, p.exited);
    ok('API ready');
    let r = await api(port, 'GET', '/v1/config');
    assert.equal(r.json.data.cloud, false); assert.deepEqual(r.json.data.plans, []); assert.equal(r.json.data.emailEnabled, false);
    assert.equal(r.json.data.trial, null);
    ok('/v1/config → cloud:false, plans:[], emailEnabled:false, trial:null');
    assert.equal(r.json.data.encoding.customizable, true);
    assert.deepEqual(r.json.data.encoding.codecs, ['h264', 'hevc', 'av1']);
    assert.deepEqual(r.json.data.encoding.encoders, ['auto', 'software', 'nvenc', 'vaapi']);
    ok('/v1/config → encoding choices, open to API clients when self-hosting');

    r = await api(port, 'POST', '/v1/auth/signup', { email: 'owner@example.test', password: 'password123', name: 'Owner' });
    assert.equal(r.status, 201); assert.ok(r.json.data.token); assert.equal(r.json.data.checkoutUrl, undefined);
    const token = r.json.data.token;
    ok('signup → 201 { token } and no checkoutUrl');

    r = await api(port, 'POST', '/v1/auth/signup', { email: 'owner@example.test', password: 'password123', name: 'Again' });
    assert.equal(r.status, 409); assert.equal(r.json.code, 'email_taken');
    ok('signing up again with the same email → 409 { code: email_taken }');

    {
      const racing = await Promise.all([1, 2, 3, 4].map((n) =>
        api(port, 'POST', '/v1/auth/signup', { email: 'race@example.test', password: 'password123', name: `Race ${n}` })));
      assert.deepEqual(racing.map((x) => x.status).sort(), [201, 409, 409, 409]);
      for (const x of racing.filter((y) => y.status === 409)) assert.equal(x.json.code, 'email_taken');
      ok('concurrent signups with one email → one 201, the others 409 { code: email_taken }');
    }

    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.cloud, false); assert.equal(r.json.data.limits, null);
    assert.equal(r.json.data.org.entitlement, 'selfhost'); assert.equal(r.json.data.org.role, 'owner');
    assert.equal(r.json.data.org.plan, null); assert.equal(r.json.data.org.subscriptionStatus, null);
    assert.deepEqual(r.json.data.usage, { period: 'month', encodingMinutes: 0, aiMinutes: 0, storageBytes: 0 });
    assert.equal(r.json.data.org.trial, null); assert.equal(r.json.data.org.trialAvailable, false);
    assert.ok(!('tier' in r.json.data.org)); assert.ok(!('billingEnabled' in r.json.data));
    ok('/v1/auth/me → { user, org{…entitlement:selfhost}, cloud:false, limits:null, usage }');
    const orgId = r.json.data.org.id;

    // Interface language saved on the account
    assert.equal(r.json.data.user.locale, null); ok('/v1/auth/me → user.locale null before any choice');
    r = await api(port, 'PATCH', '/v1/auth/me', { locale: 'pl' }, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.user.locale, 'pl'); ok('PATCH /v1/auth/me { locale: pl } → 200');
    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.json.data.user.locale, 'pl'); ok('/v1/auth/me returns the saved locale');
    r = await api(port, 'POST', '/v1/auth/login', { email: 'owner@example.test', password: 'password123' });
    assert.equal(r.json.data.user.locale, 'pl'); ok('login (another device) returns the saved locale');

    {
      const assistant = await connectAssistant(port, 'http://localhost:3000', token, orgId);
      assert.equal(assistant.preview.organizations[0].entitlement, 'selfhost');
      const refreshed = await oauthForm(port, '/oauth/token', { grant_type: 'refresh_token', refresh_token: assistant.tokens.refresh_token, client_id: assistant.clientId });
      assert.equal(refreshed.status, 200);
      assert.equal((await api(port, 'GET', '/v1/oauth/grants', undefined, token)).json.data.length, 1);
      assert.equal((await oauthForm(port, '/oauth/revoke', { token: refreshed.json.refresh_token, client_id: assistant.clientId })).status, 200);
      assert.deepEqual((await api(port, 'GET', '/v1/oauth/grants', undefined, token)).json.data, []);
      ok('AI assistant OAuth on self-host: discovery from APP_URL, registration, consent, token, refresh, revoke');
    }
    for (const body of [{ locale: 'xx' }, { locale: 'en-US' }, { locale: 'fr', email: 'x@example.test' }, {}, { name: '  ' }]) {
      r = await api(port, 'PATCH', '/v1/auth/me', body, token);
      assert.equal(r.status, 400, JSON.stringify(body));
    }
    ok('PATCH /v1/auth/me rejects unknown languages, empty names and other fields → 400');
    r = await api(port, 'PATCH', '/v1/auth/me', { name: '  Owner Renamed ' }, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.user.name, 'Owner Renamed'); assert.equal(r.json.data.user.locale, 'pl');
    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.json.data.user.name, 'Owner Renamed'); ok('PATCH /v1/auth/me { name } saves the display name (trimmed), keeps the language');
    r = await api(port, 'POST', '/v1/auth/change-password', { currentPassword: 'wrong-password', newPassword: 'password456' }, token);
    assert.equal(r.status, 401); assert.equal(r.json.code, 'invalid_password');
    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.status, 200); ok('change-password with a wrong current password → 401 { code: invalid_password }, session kept');
    r = await api(port, 'PATCH', '/v1/auth/me', { locale: 'fr' });
    assert.equal(r.status, 401); ok('PATCH /v1/auth/me without a session → 401');
    r = await api(port, 'PATCH', '/v1/auth/me', { locale: null }, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.user.locale, null); ok('PATCH /v1/auth/me { locale: null } clears it');
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'greek@example.test', password: 'password123', name: 'Greek', locale: 'el' });
    assert.equal(r.status, 201);
    r = await api(port, 'GET', '/v1/auth/me', undefined, r.json.data.token);
    assert.equal(r.json.data.user.locale, 'el'); ok('signup { locale: el } starts the account in that language');

    r = await api(port, 'POST', '/v1/assets', { title: 'Video' }, token);
    assert.equal(r.status, 201); ok('POST /v1/assets → 201 (no 402)');
    const assetId = r.json.data.id;
    r = await api(port, 'PATCH', `/v1/assets/${assetId}`, { title: 'Renamed' }, token);
    assert.equal(r.status, 200); ok('PATCH /v1/assets/:id → 200');
    r = await api(port, 'PATCH', `/v1/orgs/${orgId}`, { name: 'Acme' }, token);
    assert.equal(r.status, 200); assert.ok(!('tier' in r.json.data)); ok('PATCH /v1/orgs/:id → 200, no tier field');
    r = await api(port, 'GET', `/v1/orgs/${orgId}/usage`, undefined, token);
    assert.equal(r.json.data.limits, null); assert.equal(r.json.data.entitlement, 'selfhost'); ok('GET /v1/orgs/:id/usage → limits:null');

    // API keys are unlimited in self-host (old cap was 100; the old tier table had 1/5/20)
    for (let i = 0; i < 6; i++) {
      r = await api(port, 'POST', `/v1/orgs/${orgId}/api-keys`, { name: `k${i}` }, token);
      assert.equal(r.status, 201);
    }
    ok('6 API keys created (no plan cap in self-host)');
    const apiKey = r.json.data.key;
    r = await api(port, 'POST', '/v1/assets', { title: 'By key' }, undefined, { 'x-api-key': apiKey });
    assert.equal(r.status, 201); ok('API-key auth still creates assets (201)');

    r = await api(port, 'POST', '/v1/orgs', { name: 'Second' }, token);
    assert.equal(r.status, 201); assert.ok(r.json.data.token); assert.equal(r.json.data.checkoutUrl, undefined);
    ok('POST /v1/orgs → 201 { token }, no checkout in self-host');

    // Invitations (email not configured → link only)
    r = await api(port, 'POST', `/v1/orgs/${orgId}/members/invite`, { email: 'Invitee@Example.test', role: 'member' }, token);
    assert.equal(r.status, 201); assert.equal(r.json.data.emailSent, false); assert.ok(r.json.data.inviteUrl.startsWith('http://localhost:3000/invite/'));
    ok('invite → 201 { inviteUrl, emailSent:false }');
    const inviteToken = r.json.data.inviteUrl.split('/invite/')[1];
    r = await api(port, 'GET', `/v1/orgs/${orgId}/invitations`, undefined, token);
    assert.equal(r.json.data.length, 1); ok('pending invitations listed');
    r = await api(port, 'GET', `/v1/invitations/${inviteToken}`);
    assert.equal(r.status, 200); assert.equal(r.json.data.requiresSignup, true); assert.equal(r.json.data.email, 'invitee@example.test'); assert.equal(r.json.data.orgName, 'Acme');
    ok('GET /v1/invitations/:token (public) → { orgName, email, requiresSignup:true }');
    r = await api(port, 'POST', `/v1/invitations/${inviteToken}/accept`, {});
    assert.equal(r.status, 400); ok('accept without password for a new account → 400');
    r = await api(port, 'POST', `/v1/invitations/${inviteToken}/accept`, { password: 'short', name: 'Invitee' });
    assert.equal(r.status, 400); assert.equal(r.json.code, 'password_too_short');
    ok('accept with a password under 8 characters for a new account → 400 password_too_short');
    r = await api(port, 'POST', `/v1/invitations/${inviteToken}/accept`, { password: 'password123', name: 'Invitee' });
    assert.equal(r.status, 201); assert.ok(r.json.data.token); assert.equal(r.json.data.org.id, orgId);
    const inviteeToken = r.json.data.token;
    ok('accept → 201 { token } (account created, joined org)');
    r = await api(port, 'POST', `/v1/invitations/${inviteToken}/accept`, { password: 'password123' });
    assert.equal(r.status, 410); ok('accepting twice → 410');
    r = await api(port, 'GET', `/v1/orgs/${orgId}/members`, undefined, inviteeToken);
    assert.equal(r.json.data.length, 2); ok('invitee sees 2 members');
    r = await api(port, 'POST', `/v1/orgs/${orgId}/members/invite`, { email: 'invitee@example.test' }, token);
    assert.equal(r.status, 409); ok('inviting an existing member → 409');

    // Branding, logo and AI defaults: every member reads them, only owners and admins change them.
    r = await api(port, 'POST', `/v1/orgs/${orgId}/members/invite`, { email: 'admin@example.test', role: 'admin' }, token);
    r = await api(port, 'POST', `/v1/invitations/${r.json.data.inviteUrl.split('/invite/')[1]}/accept`, { password: 'password123', name: 'Admin' });
    assert.equal(r.status, 201);
    const adminToken = r.json.data.token;
    r = await api(port, 'GET', '/v1/settings', undefined, inviteeToken);
    assert.equal(r.status, 200); assert.equal(r.json.data.primaryColor, '#4f46e5');
    ok('member GET /v1/settings → 200');
    for (const body of [{ primaryColor: '#dc2626' }, { theme: 'light' }, { aiAutoTranscribe: false }]) {
      r = await api(port, 'PATCH', '/v1/settings', body, inviteeToken);
      assert.equal(r.status, 403, JSON.stringify(body));
      assert.deepEqual(r.json, { error: 'Only organization owners and admins can change these settings' });
    }
    r = await api(port, 'PUT', '/v1/settings/logo', 'not-really-a-png', inviteeToken, { 'content-type': 'image/png' });
    assert.equal(r.status, 403); assert.ok(r.json.error);
    r = await api(port, 'DELETE', '/v1/settings/logo', undefined, inviteeToken);
    assert.equal(r.status, 403); assert.ok(r.json.error);
    r = await api(port, 'GET', '/v1/settings', undefined, token);
    assert.deepEqual(r.json.data, { primaryColor: '#4f46e5', theme: 'dark', logoUrl: null, aiAutoTranscribe: true, aiAutoChapter: true });
    ok('member PATCH /v1/settings, PUT and DELETE /v1/settings/logo → 403 { error }, nothing changed');
    r = await api(port, 'PATCH', '/v1/settings', { primaryColor: '#16a34a' }, adminToken);
    assert.equal(r.status, 200); assert.equal(r.json.data.primaryColor, '#16a34a');
    r = await api(port, 'PATCH', '/v1/settings', { theme: 'light' }, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.primaryColor, '#16a34a'); assert.equal(r.json.data.theme, 'light');
    ok('admin and owner PATCH /v1/settings → 200 with the stored settings');
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyPng(64, 64)], { authorization: `Bearer ${adminToken}`, 'content-type': 'image/png' });
    assert.equal(r.status, 200); assert.ok(r.json.data.logoUrl);
    const { logoUrl } = r.json.data;
    r = await api(port, 'GET', '/v1/orgs', undefined, token);
    assert.deepEqual(Object.fromEntries(r.json.data.map((o) => [o.name, o.logoUrl])), { Acme: logoUrl, Second: null });
    ok('GET /v1/orgs → the logo of each organization, null without one');
    r = await api(port, 'DELETE', '/v1/settings/logo', undefined, inviteeToken);
    assert.equal(r.status, 403);
    r = await api(port, 'DELETE', '/v1/settings/logo', undefined, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.deleted, true);
    ok('admin uploads the logo, a member cannot remove it, the owner can');

    // API keys act with the role of the user who created them.
    r = await api(port, 'PATCH', '/v1/settings', { aiAutoChapter: false }, undefined, { 'x-api-key': apiKey });
    assert.equal(r.status, 200); ok('read+write key created by the owner → PATCH /v1/settings 200');
    r = await api(port, 'POST', `/v1/orgs/${orgId}/api-keys`, { name: 'admin key' }, adminToken);
    assert.equal(r.status, 201);
    const adminKey = r.json.data.key;
    r = await api(port, 'POST', `/v1/orgs/${orgId}/api-keys`, { name: 'admin read key', scopes: ['read'] }, adminToken);
    const readKey = r.json.data.key;
    r = await api(port, 'PATCH', '/v1/settings', { aiAutoChapter: true }, undefined, { 'x-api-key': adminKey });
    assert.equal(r.status, 200); ok('read+write key created by an admin → 200');
    r = await api(port, 'PATCH', '/v1/settings', { aiAutoChapter: false }, undefined, { 'x-api-key': readKey });
    assert.equal(r.status, 403); ok('read-only key → 403');
    r = await api(port, 'GET', '/v1/settings', undefined, undefined, { 'x-api-key': readKey });
    assert.equal(r.status, 200); ok('read-only key GET /v1/settings → 200');
    r = await api(port, 'GET', `/v1/orgs/${orgId}/members`, undefined, token);
    const adminMember = r.json.data.find((m) => m.email === 'admin@example.test');
    r = await api(port, 'PATCH', `/v1/orgs/${orgId}/members/${adminMember.id}`, { role: 'member' }, token);
    assert.equal(r.status, 200);
    r = await api(port, 'PATCH', '/v1/settings', { aiAutoChapter: false }, undefined, { 'x-api-key': adminKey });
    assert.equal(r.status, 403); assert.ok(r.json.error);
    r = await api(port, 'PATCH', '/v1/settings', { aiAutoChapter: false }, adminToken);
    assert.equal(r.status, 403);
    r = await api(port, 'POST', '/v1/assets', { title: 'Still writes assets' }, undefined, { 'x-api-key': adminKey });
    assert.equal(r.status, 201);
    ok('once its creator is a member, the key gets 403 on settings but still writes assets');
    r = await api(port, 'GET', '/v1/settings', undefined, token);
    assert.equal(r.json.data.aiAutoChapter, true); assert.equal(r.json.data.primaryColor, '#16a34a');
    r = await api(port, 'PATCH', '/v1/settings', { primaryColor: '#4f46e5', theme: 'dark' }, token);
    assert.equal(r.status, 200);
    r = await api(port, 'POST', `/v1/orgs/${orgId}/members`, { email: 'x@y.z' }, token);
    assert.equal(r.status, 404); ok('old POST /members endpoint is gone (404)');

    // Existing-user invitation needs session or password
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'third@example.test', password: 'password123', name: 'Third' });
    const thirdToken = r.json.data.token;
    r = await api(port, 'POST', `/v1/orgs/${orgId}/members/invite`, { email: 'third@example.test' }, token);
    const t2 = r.json.data.inviteUrl.split('/invite/')[1];
    r = await api(port, 'GET', `/v1/invitations/${t2}`);
    assert.equal(r.json.data.requiresSignup, false);
    r = await api(port, 'POST', `/v1/invitations/${t2}/accept`, {});
    assert.equal(r.status, 401); ok('existing account: accept without credentials → 401');
    r = await api(port, 'POST', `/v1/invitations/${t2}/accept`, { password: 'short' });
    assert.equal(r.status, 401); assert.equal(r.json.code, 'password_required');
    ok('existing account: a short wrong password → 401 like any wrong password');
    r = await api(port, 'POST', `/v1/invitations/${t2}/accept`, {}, thirdToken);
    assert.equal(r.status, 200); assert.ok(r.json.data.token); ok('existing account: accept with its session → 200 { token }');

    // Password reset: forgot → always 200; CLI link → reset → new password works, old token invalid
    r = await api(port, 'POST', '/v1/auth/forgot-password', { email: 'nobody@example.test' });
    assert.equal(r.status, 200); assert.equal(r.json.data.sent, true); assert.equal(r.json.data.emailEnabled, false);
    ok('forgot-password → 200 { sent:true, emailEnabled:false } even for unknown email');
    const resetToken = await cliResetToken('owner@example.test');
    ok('hovod-cli reset-password prints a link');
    r = await api(port, 'POST', '/v1/auth/reset-password', { token: resetToken, password: 'newpassword1' });
    assert.equal(r.status, 200); assert.ok(r.json.data.token); ok('reset-password → 200 { token }');
    r = await api(port, 'POST', '/v1/auth/reset-password', { token: resetToken, password: 'newpassword2' });
    assert.equal(r.status, 400); ok('reset token is single-use (400)');
    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.status, 401); ok('old session invalidated after reset (401)');
    r = await api(port, 'POST', '/v1/auth/login', { email: 'owner@example.test', password: 'newpassword1' });
    assert.equal(r.status, 200); ok('login with the new password → 200');
    const freshToken = r.json.data.token;

    // Upload limits and image validation on the real routes
    const auth = { authorization: `Bearer ${freshToken}` };
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [svg], { ...auth, 'content-type': 'image/svg+xml' });
    assert.equal(r.status, 415); assert.equal(r.json.code, 'unsupported_image_type'); ok('SVG logo → 415 unsupported_image_type');
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [Buffer.from('<html><script>alert(1)</script></html>')], { ...auth, 'content-type': 'image/png' });
    assert.equal(r.status, 415); ok('HTML sent as image/png → 415 (type read from the bytes)');
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyPng(200, 50)], { ...auth, 'content-type': 'image/svg+xml' });
    assert.equal(r.status, 200, JSON.stringify(r.json)); assert.match(r.json.data.logoUrl, /\/logo-[\w-]{8}\.png$/); ok('PNG logo (whatever the header says) → 200, stored as .png under a new key');
    const logoPrefix = `${path.posix.dirname(keyOf(r.json.data.logoUrl))}/`;
    let previousLogo = keyOf(r.json.data.logoUrl);
    for (let round = 0; round < 5; round++) {
      const [a, b] = await Promise.all([
        rawSend(port, 'PUT', '/v1/settings/logo', [tinyJpeg(120, 40)], { ...auth, 'content-type': 'image/jpeg' }),
        rawSend(port, 'PUT', '/v1/settings/logo', [tinyPng(200, 50)], { ...auth, 'content-type': 'image/png' }),
      ]);
      assert.equal(a.status, 200, JSON.stringify(a.json)); assert.equal(b.status, 200, JSON.stringify(b.json));
      const current = await api(port, 'GET', '/v1/settings', undefined, freshToken);
      const currentKey = keyOf(current.json.data.logoUrl);
      assert.ok([keyOf(a.json.data.logoUrl), keyOf(b.json.data.logoUrl)].includes(currentKey), 'the stored logo is one of the two uploads');
      assert.ok(await objectExists(currentKey), `round ${round}: the stored logo object exists`);
      assert.deepEqual(await listKeys(logoPrefix), [currentKey], `round ${round}: displaced logos removed, nothing else`);
      assert.notEqual(currentKey, previousLogo);
      previousLogo = currentKey;
    }
    ok('two concurrent logo replacements (×5) → both 200, the stored logo exists, displaced objects removed');
    r = await rawSend(port, 'DELETE', '/v1/settings/logo', [], auth);
    assert.equal(r.status, 200); assert.equal(r.json.data.deleted, true);
    assert.deepEqual(await listKeys(logoPrefix), []);
    r = await api(port, 'GET', '/v1/settings', undefined, freshToken);
    assert.equal(r.json.data.logoUrl, null); ok('DELETE logo → row cleared, object removed');
    r = await rawSend(port, 'PUT', '/v1/settings/logo', Array.from({ length: 6 }, () => Buffer.alloc(1024 * 1024)), auth);
    assert.equal(r.status, 413); assert.equal(r.json.code, 'payload_too_large'); ok('6 MiB chunked logo (no Content-Length) → 413 payload_too_large');

    r = await api(port, 'POST', '/v1/assets', { title: 'Limits' }, freshToken);
    const limitsAsset = r.json.data.id;
    r = await rawSend(port, 'PUT', `/v1/assets/${limitsAsset}/thumbnail`, [tinyPng(40000, 20)], { ...auth, 'content-type': 'image/png' });
    assert.equal(r.status, 422); assert.equal(r.json.code, 'image_too_large'); ok('thumbnail above the pixel cap → 422 image_too_large');
    r = await rawSend(port, 'PUT', `/v1/assets/${limitsAsset}/thumbnail`, Array.from({ length: 11 }, () => Buffer.alloc(1024 * 1024)), { ...auth, 'content-type': 'image/png' });
    assert.equal(r.status, 413); ok('11 MiB chunked thumbnail → 413');
    r = await rawSend(port, 'PUT', `/v1/assets/${limitsAsset}/upload`, [], { ...auth, 'content-type': 'video/mp4', 'content-length': String(6 * 1024 ** 3) });
    assert.equal(r.status, 413); assert.equal(r.json.code, 'payload_too_large'); ok('direct upload declaring 6 GiB → 413 before reading');
    r = await api(port, 'GET', `/v1/assets/${limitsAsset}`, undefined, freshToken);
    assert.equal(r.json.data.status, 'created'); ok('asset still `created` (retryable)');

    // Disconnects on the real route leave nothing behind and the asset retryable
    const videoHeaders = { ...auth, 'content-type': 'video/mp4' };
    const interrupted = async (label) => {
      await waitUntil(async () => {
        const a = await api(port, 'GET', `/v1/assets/${limitsAsset}`, undefined, freshToken);
        return /interrupted/.test(a.json.data.errorMessage ?? '') && uploadFiles(limitsAsset).length === 0;
      }, label);
      const a = await api(port, 'GET', `/v1/assets/${limitsAsset}`, undefined, freshToken);
      assert.equal(a.json.data.status, 'created');
    };
    await abortedUpload(port, `/v1/assets/${limitsAsset}/upload`, videoHeaders, Buffer.alloc(16), 0);
    await interrupted('disconnect right after the headers is noticed');
    ok('direct upload dropped right away → nothing left on disk, asset still `created`');
    await mysqlExec(dbUrl('hovod_it_selfhost'), 'UPDATE assets SET error_message = NULL WHERE id = ?', [limitsAsset]);
    await abortedUpload(port, `/v1/assets/${limitsAsset}/upload`, videoHeaders, Buffer.alloc(256 * 1024, 1), 300);
    await interrupted('disconnect during the copy is noticed');
    ok('direct upload dropped mid-copy → partial file removed, asset still `created`');
    const source = Buffer.alloc(4096, 9);
    r = await rawSend(port, 'PUT', `/v1/assets/${limitsAsset}/upload`, [source], { ...videoHeaders, 'content-length': String(source.length) });
    assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.data.status, 'uploaded');
    const limitsFile = sourceFile(r.json.data.sourceKey);
    assert.deepEqual(uploadFiles(limitsAsset), [limitsFile]);
    assert.ok(readFileSync(path.join(UPLOAD_DIR, limitsAsset, limitsFile)).equals(source)); ok('retry → 200 uploaded, exact file in place under the recorded name');

    r = await api(port, 'POST', '/v1/assets', { title: 'Race' }, freshToken);
    const raceAsset = r.json.data.id;
    const bodies = [Buffer.alloc(200_000, 1), Buffer.alloc(300_000, 2)];
    const results = await Promise.all(bodies.map((b) => rawSend(port, 'PUT', `/v1/assets/${raceAsset}/upload`, [b], { ...videoHeaders, 'content-length': String(b.length) })));
    const winners = results.map((x, i) => (x.status === 200 ? i : -1)).filter((i) => i >= 0);
    assert.equal(winners.length, 1, JSON.stringify(results.map((x) => x.status)));
    assert.equal(results[1 - winners[0]].status, 409);
    const raceFile = sourceFile(results[winners[0]].json.data.sourceKey);
    assert.deepEqual(uploadFiles(raceAsset), [raceFile]);
    assert.ok(readFileSync(path.join(UPLOAD_DIR, raceAsset, raceFile)).equals(bodies[winners[0]]));
    ok('two concurrent direct uploads → one 200 and one 409, the winner\'s bytes in place, no staging file left');

    // An install upgraded from an older version keeps the old tier in
    // organizations.plan (migration 0004) and has no subscription: no plan limit
    // may apply in self-host, whatever is stored.
    await mysqlExec(dbUrl('hovod_it_selfhost'), "UPDATE organizations SET plan = 'pro' WHERE id = ?", [orgId]);
    await mysqlExec(dbUrl('hovod_it_selfhost'), "INSERT INTO assets (id, org_id, title, playback_id, status, storage_bytes) VALUES ('itlegacyfull', ?, 'full', 'itlegacyfullpb', 'ready', ?)", [orgId, 600 * 1024 ** 3]);
    await mysqlExec(dbUrl('hovod_it_selfhost'), 'INSERT INTO usage_monthly (org_id, month, encoding_sec, ai_sec) VALUES (?, ?, ?, ?)', [orgId, new Date().toISOString().slice(0, 7), 100_000 * 60, 100_000 * 60]);
    const [legacyOrg] = await mysqlQuery(dbUrl('hovod_it_selfhost'), 'SELECT plan FROM organizations WHERE id = ?', [orgId]);
    assert.equal(legacyOrg.plan, 'pro');
    r = await api(port, 'GET', '/v1/auth/me', undefined, freshToken);
    assert.equal(r.json.data.org.entitlement, 'selfhost'); assert.equal(r.json.data.limits, null);
    r = await api(port, 'POST', '/v1/assets', { title: 'Legacy direct' }, freshToken);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    const legacyDirect = r.json.data.id;
    r = await rawSend(port, 'PUT', `/v1/assets/${legacyDirect}/upload`, [source], { ...videoHeaders, 'content-length': String(source.length) });
    assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.data.status, 'uploaded');
    r = await api(port, 'POST', '/v1/assets', { title: 'Legacy presigned' }, freshToken);
    const legacyPresigned = r.json.data.id;
    r = await api(port, 'POST', `/v1/assets/${legacyPresigned}/upload-url`, {}, freshToken);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal((await fetch(r.json.data.uploadUrl, { method: 'PUT', body: new Uint8Array(4096), headers: { 'content-type': 'video/mp4' } })).status, 200);
    r = await api(port, 'POST', `/v1/assets/${legacyPresigned}/upload-complete`, {}, freshToken);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const [legacyRow] = await mysqlQuery(dbUrl('hovod_it_selfhost'), 'SELECT status, storage_bytes FROM assets WHERE id = ?', [legacyPresigned]);
    assert.equal(legacyRow.status, 'uploaded'); assert.equal(Number(legacyRow.storage_bytes), 4096);
    r = await api(port, 'POST', '/v1/assets', { title: 'Legacy multipart' }, freshToken);
    const legacyMp = r.json.data.id;
    r = await api(port, 'POST', `/v1/assets/${legacyMp}/multipart/create`, {}, freshToken);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const legacyUploadId = r.json.data.uploadId;
    r = await api(port, 'POST', `/v1/assets/${legacyMp}/multipart/part-url`, { uploadId: legacyUploadId, partNumber: 1 }, freshToken);
    const legacyPart = await fetch(r.json.data.url, { method: 'PUT', body: new Uint8Array(2048) });
    r = await api(port, 'POST', `/v1/assets/${legacyMp}/multipart/complete`, { uploadId: legacyUploadId, parts: [{ PartNumber: 1, ETag: legacyPart.headers.get('etag') }] }, freshToken);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    ok('legacy `pro` plan value, 600 GiB stored (above the 500 GB Pro cap), minutes far past any plan: direct, presigned and multipart uploads → 200, never 402');

    // The worker's maintenance sweep runs in self-host too, where the bucket is
    // often shared: only this installation's abandoned uploads may go.
    const shForeignObjects = ['uploads/other-app/report.pdf', 'uploads/ZyXwVuTsRqPo/NmLkJiHgFeDc.mp4'];
    const shForeignUploads = ['sources/other-app/backup.tar', 'sources/ZyXwVuTsRqPo/input.NmLkJiHgFeDc.mp4'];
    try {
      await plantForeign(shForeignObjects, shForeignUploads);
      r = await api(port, 'POST', '/v1/assets', { title: 'Abandoned' }, freshToken);
      const shAbandoned = r.json.data.id;
      r = await api(port, 'POST', `/v1/assets/${shAbandoned}/upload-url`, {}, freshToken);
      const shAbandonedKey = r.json.data.sourceKey;
      assert.equal((await fetch(r.json.data.uploadUrl, { method: 'PUT', body: new Uint8Array(1024), headers: { 'content-type': 'video/mp4' } })).status, 200);
      r = await api(port, 'POST', '/v1/assets', { title: 'Abandoned multipart' }, freshToken);
      const shAbandonedMp = r.json.data.id;
      r = await api(port, 'POST', `/v1/assets/${shAbandonedMp}/multipart/create`, {}, freshToken);
      const shAbandonedMpKey = r.json.data.key;
      await sweepWith('hovod_it_selfhost', new Date(Date.now() + 8 * 86_400_000));
      assert.equal(await objectExists(shAbandonedKey), false);
      assert.equal((await uploadsAt(shAbandonedMpKey)).length, 0);
      await assertForeignKept(shForeignObjects, shForeignUploads);
      ok('self-host maintenance sweep: this installation\'s abandoned uploads go, foreign objects and multipart uploads in the same bucket stay');
    } finally {
      await removeForeign(shForeignObjects, shForeignUploads);
    }

    r = await api(port, 'POST', '/v1/billing/checkout', { plan: 'pro' }, freshToken);
    assert.equal(r.status, 404); ok('/v1/billing/* not registered in self-host (404)');
    for (const secret of [inviteToken, t2, resetToken, token, apiKey]) {
      assert.ok(!p.log().includes(secret), 'credentials must stay out of API logs');
    }
    assert.ok(!/"statusCode":402/.test(p.log()), 'no 402 anywhere');
    assert.ok(/self-host \(unlimited\)/.test(p.log())); ok('banner shows self-host (unlimited)');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
  }
}

// Simulate an upgrade with an asset that predates organizations.
{
  const c = await mysql.createConnection(dbUrl('hovod_it_selfhost'));
  await c.query('ALTER TABLE assets MODIFY org_id VARCHAR(36) NULL');
  await c.query("INSERT INTO assets (id, title, playback_id) VALUES ('legacy', 'Legacy', 'legacy')");
  await c.end();

  const p = boot({ DB: 'hovod_it_selfhost' }, BASE_PORT);
  try {
    await waitReady(BASE_PORT, p.exited);
    assert.ok(p.log().includes('hovod-cli reset-password admin@localhost'));
    assert.ok(!p.log().includes('Password:'), 'bootstrap must not print a password');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
  }
}

// Reproduce the state left by a release that printed the bootstrap password.
{
  const { hashPassword } = await import('../dist/services/cloud.js');
  const email = 'admin@localhost';
  const oldPassword = 'legacy-printed-password';
  const c = await mysql.createConnection(dbUrl('hovod_it_selfhost'));
  const otherUsers = () => c.query('SELECT id, password_hash, token_version FROM users WHERE email <> ? ORDER BY id', [email]);
  const [before] = await otherUsers();
  await c.query('UPDATE users SET password_hash = ?, token_version = 3 WHERE email = ?', [hashPassword(oldPassword), email]);
  await c.query("DELETE FROM schema_migrations WHERE name = '0007_disable_legacy_admin_password.sql'");

  const p = boot({ DB: 'hovod_it_selfhost' }, BASE_PORT);
  try {
    await waitReady(BASE_PORT, p.exited);
    const [[admin]] = await c.query('SELECT password_hash, token_version FROM users WHERE email = ?', [email]);
    assert.equal(admin.password_hash, '!');
    assert.equal(admin.token_version, 4);
    const [after] = await otherUsers();
    assert.deepEqual(after, before);
    const denied = await api(BASE_PORT, 'POST', '/v1/auth/login', { email, password: oldPassword });
    assert.equal(denied.status, 401);
    ok('upgrade disables the printed admin password and invalidates only admin sessions');

    const password = 'new-admin-password';
    const token = await cliResetToken(email);
    const reset = await api(BASE_PORT, 'POST', '/v1/auth/reset-password', { token, password });
    assert.equal(reset.status, 200);
    const login = await api(BASE_PORT, 'POST', '/v1/auth/login', { email, password });
    assert.equal(login.status, 200);
    assert.ok(!p.log().includes(token) && !p.log().includes(password) && !p.log().includes(oldPassword));
    ok('legacy admin can reset via CLI and sign back in without logging credentials');
  } finally {
    await c.end();
    p.child.kill('SIGTERM');
    await p.exited;
  }
}

/* ═══ 1b. Self-host: publication failure paths ═══════════════ */
console.log('\n[1b] publication failure paths (temporary triggers, injected storage and connection faults)');
await resetDb('hovod_it_faults');
{
  const port = BASE_PORT + 2;
  const db = dbUrl('hovod_it_faults');
  const faultDir = mkdtempSync(path.join(os.tmpdir(), 'hovod-it-faults-'));
  const faultFile = path.join(faultDir, 'faults.json');
  const setFaults = (faults) => writeFileSync(faultFile, JSON.stringify(faults));
  setFaults({});
  const preload = path.join(repoRoot, 'apps/api/scripts/fault-injection.mjs');
  const start = async () => {
    const proc = boot({ DB: 'hovod_it_faults', HOVOD_TEST_FAULTS_FILE: faultFile }, port, ['--import', preload]);
    await waitReady(port, proc.exited);
    return proc;
  };
  const stop = async (proc) => { proc.child.kill('SIGTERM'); await proc.exited; };
  const redis = new Redis(BASE_ENV.REDIS_URL, { maxRetriesPerRequest: 3 });
  const RECONCILE_LOCK = 'hovod:logo-reconcile';
  const { reconcileLogoObjects, listObjectPages, deleteObjectKeys } = await import('../dist/services/logo-reconcile.js');
  let p = await start();
  try {
    let r = await api(port, 'POST', '/v1/auth/signup', { email: 'faults@example.test', password: 'password123', name: 'Faults' });
    assert.equal(r.status, 201);
    const token = r.json.data.token;
    const auth = { authorization: `Bearer ${token}` };
    const videoHeaders = { ...auth, 'content-type': 'video/mp4' };
    const newAsset = async (title) => (await api(port, 'POST', '/v1/assets', { title }, token)).json.data.id;
    const statusOf = async (id) => (await api(port, 'GET', `/v1/assets/${id}`, undefined, token)).json.data.status;
    const upload = (id, body) => rawSend(port, 'PUT', `/v1/assets/${id}/upload`, [body], { ...videoHeaders, 'content-length': String(body.length) });
    const committedFile = async (id) => sourceFile((await api(port, 'GET', `/v1/assets/${id}`, undefined, token)).json.data.sourceKey);
    const bytesOf = (id, name) => readFileSync(path.join(UPLOAD_DIR, id, name));
    const source = Buffer.alloc(4096, 7);

    // A rejected claim removes the request's staging file; a retry then publishes cleanly
    const rejected = await newAsset('Rejected claim');
    await mysqlQuery(db, `CREATE TRIGGER hovod_it_reject_claim BEFORE UPDATE ON assets FOR EACH ROW
      BEGIN IF NEW.id = '${rejected}' AND NEW.status = 'uploaded' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'injected claim failure'; END IF; END`);
    try {
      r = await upload(rejected, source);
      assert.equal(r.status, 500, JSON.stringify(r.json));
      assert.deepEqual(uploadFiles(rejected), [], 'no staging file left after a rejected claim');
      assert.equal(await statusOf(rejected), 'created');
    } finally {
      await mysqlQuery(db, 'DROP TRIGGER IF EXISTS hovod_it_reject_claim');
    }
    r = await upload(rejected, source);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(uploadFiles(rejected), [sourceFile(r.json.data.sourceKey)]);
    ok('rejected claim → 500, staging file removed, asset `created`; retry → 200 with only its own file');

    // While the file is being published the asset is not `uploaded`, so it cannot be queued
    const held = await newAsset('Held rename');
    const marker = path.join(faultDir, 'rename-held');
    setFaults({ holdRename: { marker } });
    const pending = upload(held, source);
    await waitUntil(() => existsSync(marker), 'the upload reaches the rename');
    assert.equal(await statusOf(held), 'created', 'not exposed as uploaded before the file exists');
    r = await api(port, 'POST', `/v1/assets/${held}/process`, {}, token);
    assert.equal(r.status, 409, JSON.stringify(r.json));
    const rival = upload(held, Buffer.alloc(2048, 3));
    setFaults({ failRename: true });
    const [first, second] = await Promise.all([pending, rival]);
    assert.equal(first.status, 500, JSON.stringify(first.json));
    setFaults({});
    assert.ok([200, 409, 500].includes(second.status), JSON.stringify(second.json));
    if (second.status === 200) {
      assert.equal(await statusOf(held), 'uploaded');
      const name = sourceFile(second.json.data.sourceKey);
      assert.deepEqual(uploadFiles(held), [name]);
      assert.ok(bytesOf(held, name).equals(Buffer.alloc(2048, 3)));
    } else {
      assert.equal(await statusOf(held), 'created');
      assert.deepEqual(uploadFiles(held), []);
      r = await upload(held, source);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.deepEqual(uploadFiles(held), [sourceFile(r.json.data.sourceKey)]);
    }
    r = await api(port, 'GET', `/v1/assets/${held}`, undefined, token);
    assert.equal(r.json.data.status, 'uploaded');
    ok(`held rename → asset stays \`created\`, process → 409; failed rename → 500 and rolled back (rival ${second.status}), the published file matches the status`);

    const waited = await newAsset('Held then published');
    rmSync(marker, { force: true });
    setFaults({ holdRename: { marker } });
    const winner = upload(waited, source);
    await waitUntil(() => existsSync(marker), 'the upload reaches the rename');
    const loser = upload(waited, Buffer.alloc(2048, 4));
    await new Promise((resolve) => setTimeout(resolve, 300));
    setFaults({});
    const [won, lostRace] = await Promise.all([winner, loser]);
    assert.equal(won.status, 200, JSON.stringify(won.json));
    assert.equal(lostRace.status, 409, JSON.stringify(lostRace.json));
    assert.equal(await statusOf(waited), 'uploaded');
    assert.deepEqual(uploadFiles(waited), [sourceFile(won.json.data.sourceKey)]);
    assert.ok(bytesOf(waited, await committedFile(waited)).equals(source));
    ok('upload waiting on a held publication → 409 once it commits, only the winner\'s bytes in place');

    const crashed = await newAsset('Crash while publishing');
    rmSync(marker, { force: true });
    setFaults({ holdRename: { marker } });
    upload(crashed, source).catch(() => {});
    await waitUntil(() => existsSync(marker), 'the upload reaches the rename');
    p.child.kill('SIGKILL');
    await p.exited;
    setFaults({});
    p = await start();
    assert.equal(await statusOf(crashed), 'created', 'the server rolled the claim back');
    r = await upload(crashed, source);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(await committedFile(crashed), sourceFile(r.json.data.sourceKey));
    assert.ok(uploadFiles(crashed).includes(sourceFile(r.json.data.sourceKey)));
    ok('API killed while publishing → claim rolled back by the database, retry → 200');

    // The database drops the session of upload A just before A moves its file:
    // upload B then claims the asset; A's late move must not replace B's bytes.
    const dropped = await newAsset('Session dropped before the move');
    rmSync(marker, { force: true });
    setFaults({ holdRename: { marker } });
    const uploadA = upload(dropped, Buffer.alloc(4096, 0xa));
    await waitUntil(() => existsSync(marker), 'upload A reaches the rename');
    const [trx] = await mysqlQuery(db, 'SELECT trx_mysql_thread_id AS id FROM information_schema.innodb_trx');
    await mysqlQuery(db, `KILL ${Number(trx.id)}`);
    const resultB = await upload(dropped, Buffer.alloc(2048, 0xb));
    assert.equal(resultB.status, 200, JSON.stringify(resultB.json));
    const fileB = sourceFile(resultB.json.data.sourceKey);
    rmSync(marker, { force: true }); // release A
    const resultA = await uploadA;
    setFaults({});
    assert.equal(resultA.status, 500, JSON.stringify(resultA.json));
    assert.equal(await statusOf(dropped), 'uploaded');
    assert.equal(await committedFile(dropped), fileB);
    assert.deepEqual(uploadFiles(dropped), [fileB], 'A removed only its own file');
    assert.ok(bytesOf(dropped, fileB).equals(Buffer.alloc(2048, 0xb)), 'the committed source holds B\'s bytes');
    ok('session of upload A killed before its move, B → 200, A → 500: the recorded file holds B\'s bytes, A\'s file removed');

    // Commit outcome: applied but unacknowledged keeps the file, failed removes it
    const lost = await newAsset('Lost commit');
    setFaults({ commit: 'lost' });
    r = await upload(lost, source);
    setFaults({});
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(await statusOf(lost), 'uploaded');
    assert.equal(await committedFile(lost), sourceFile(r.json.data.sourceKey));
    assert.deepEqual(uploadFiles(lost), [sourceFile(r.json.data.sourceKey)]);
    ok('commit applied but unacknowledged → confirmed by a read-back, 200 with its file kept');
    const failed = await newAsset('Failed commit');
    setFaults({ commit: 'fail' });
    r = await upload(failed, source);
    setFaults({});
    assert.equal(r.status, 500, JSON.stringify(r.json));
    assert.equal(await statusOf(failed), 'created');
    assert.deepEqual(uploadFiles(failed), [], 'an unclaimed source is not left behind');
    r = await upload(failed, source);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(uploadFiles(failed), [sourceFile(r.json.data.sourceKey)]);
    ok('commit failed → 500, asset `created`, no file left; retry → 200');

    // Logo: a rejected settings write deletes the new object and keeps the current logo
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyPng(200, 50)], { ...auth, 'content-type': 'image/png' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const pngKey = keyOf(r.json.data.logoUrl);
    const prefix = `${path.posix.dirname(pngKey)}/`;
    const currentLogo = async () => {
      const s = await api(port, 'GET', '/v1/settings', undefined, token);
      return s.json.data.logoUrl ? keyOf(s.json.data.logoUrl) : null;
    };
    // The reconcile pass of the API, listing only `listPrefix` (this org's by default), with an age override
    const reconcile = async (minAgeMs, listPrefix = prefix) => reconcileLogoObjects({
      prefix: 'settings/',
      listPages: () => listObjectPages(s3, S3_BUCKET, listPrefix),
      knownSettingsIds: async (ids) => new Set((await mysqlQuery(db, 'SELECT id FROM settings WHERE id IN (?)', [ids])).map((row) => row.id)),
      referenced: async (keys) => new Set((await mysqlQuery(db, 'SELECT logo_key FROM settings WHERE logo_key IN (?)', [keys])).map((row) => row.logo_key)),
      deleteKeys: (keys) => deleteObjectKeys(s3, S3_BUCKET, keys, (key, reason) => { throw new Error(`${key}: ${reason}`); }),
      now: () => Date.now(),
      minAgeMs,
    });
    await mysqlQuery(db, `CREATE TRIGGER hovod_it_reject_logo BEFORE UPDATE ON settings FOR EACH ROW
      BEGIN IF NEW.logo_key LIKE '%.jpg' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'injected settings failure'; END IF; END`);
    try {
      r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyJpeg(120, 40)], { ...auth, 'content-type': 'image/jpeg' });
      assert.equal(r.status, 500, JSON.stringify(r.json));
    } finally {
      await mysqlQuery(db, 'DROP TRIGGER IF EXISTS hovod_it_reject_logo');
    }
    assert.equal(await currentLogo(), pngKey);
    assert.deepEqual(await listKeys(prefix), [pngKey], 'the rejected upload is deleted');
    ok('rejected logo write → 500, current logo kept, rejected object deleted');

    // Lost response, confirmed by a re-read: the swap is treated as done
    setFaults({ logoUpdate: 'lost' });
    r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyJpeg(120, 40)], { ...auth, 'content-type': 'image/jpeg' });
    setFaults({});
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const jpgKey = keyOf(r.json.data.logoUrl);
    assert.equal(await currentLogo(), jpgKey);
    assert.deepEqual(await listKeys(prefix), [jpgKey]);
    ok('logo write applied but unacknowledged, confirmed by a re-read → 200, displaced object deleted');

    // Lost response and an unreachable database: nothing is deleted on the spot, the
    // boot reconcile of a new replica leaves young objects alone, and a pass past the
    // age guard keeps the referenced logo and deletes the other (applied and not applied)
    for (const mode of ['lost', 'dropped']) {
      const before = await currentLogo();
      setFaults({ logoUpdate: mode, logoRead: 'fail' });
      r = await rawSend(port, 'PUT', '/v1/settings/logo', [tinyPng(200, 50)], { ...auth, 'content-type': 'image/png' });
      setFaults({});
      assert.equal(r.status, 500, JSON.stringify(r.json));
      const keys = await listKeys(prefix);
      assert.equal(keys.length, 2, JSON.stringify(keys));
      const after = await currentLogo();
      const expected = mode === 'lost' ? keys.find((k) => k !== before) : before;
      assert.equal(after, expected);
      await redis.del(RECONCILE_LOCK);
      await stop(p);
      p = await start();
      await waitUntil(() => /"msg":"logo reconcile pass"/.test(p.log()), 'the boot reconcile runs', 10_000);
      assert.deepEqual(await listKeys(prefix), keys, 'objects younger than a day are kept');
      assert.deepEqual(await reconcile(0), { listed: 2, deleted: 1 });
      assert.deepEqual(await listKeys(prefix), [expected], 'only the referenced logo remains');
      assert.equal(await currentLogo(), expected);
    }
    ok('logo write outcome unknown and database unreachable → 500, nothing deleted; boot reconcile keeps young objects; past the age guard only the referenced logo remains (applied and not applied)');

    // DELETE whose storage deletion fails: the logo is removed from the settings and the
    // file is left to the reconcile
    const lastLogo = await currentLogo();
    setFaults({ s3Delete: 'fail' });
    r = await rawSend(port, 'DELETE', '/v1/settings/logo', [], auth);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.data, { deleted: true });
    assert.equal(await currentLogo(), null);
    assert.deepEqual(await listKeys(prefix), [lastLogo]);
    r = await rawSend(port, 'DELETE', '/v1/settings/logo', [], auth);
    assert.deepEqual(r.json.data, { deleted: false });
    setFaults({});
    assert.deepEqual(await reconcile(24 * 60 * 60 * 1000), { listed: 1, deleted: 0 }, 'not a day old yet');
    assert.deepEqual(await reconcile(0), { listed: 1, deleted: 1 });
    assert.deepEqual(await listKeys(prefix), []);
    ok('DELETE logo with a failed storage deletion → { deleted:true }, then { deleted:false }; the reconcile reclaims the file once old enough');

    // Another installation sharing the bucket: its settings id is not a row here
    const foreignPrefix = `settings/other${Date.now().toString(36)}/`;
    const foreignKey = `${foreignPrefix}logo-live.png`;
    await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: foreignKey, Body: tinyPng(10, 10), ContentType: 'image/png' }));
    try {
      assert.deepEqual(await reconcile(0, foreignPrefix), { listed: 1, deleted: 0 });
      assert.deepEqual(await listKeys(foreignPrefix), [foreignKey]);
    } finally {
      await deleteObjectKeys(s3, S3_BUCKET, [foreignKey], () => {});
    }
    ok("a logo under another installation's settings id → never deleted, even past the age guard");
  } finally {
    await stop(p);
    redis.disconnect();
    rmSync(faultDir, { recursive: true, force: true });
  }
}

/* ═══ 2. Cloud: refuse half-configured ═══════════════════════ */
console.log('\n[2] cloud boot with a missing variable');
await resetDb('hovod_it_cloud');
{
  const { STRIPE_PRICE_BUSINESS, ...partial } = CLOUD_ENV;
  const p = boot({ DB: 'hovod_it_cloud', ...partial }, BASE_PORT + 1);
  const code = await Promise.race([p.exited, new Promise((r) => setTimeout(() => r('timeout'), 15_000))]);
  assert.notEqual(code, 0); assert.notEqual(code, 'timeout');
  assert.match(p.log(), /HOVOD_CLOUD=true requires STRIPE_PRICE_BUSINESS/);
  ok(`exit ${code} — "${p.log().match(/HOVOD_CLOUD=true requires [^"]+/)[0]}"`);
  const q = boot({ DB: 'hovod_it_cloud', RESEND_API_KEY: 're_x' }, BASE_PORT + 1);
  const c2 = await Promise.race([q.exited, new Promise((r) => setTimeout(() => r('timeout'), 15_000))]);
  assert.notEqual(c2, 0); assert.match(q.log(), /EMAIL_FROM is required when RESEND_API_KEY is set/);
  ok('self-host with RESEND_API_KEY but no EMAIL_FROM refuses to boot');
  const t = boot({ DB: 'hovod_it_cloud', ...CLOUD_ENV, STRIPE_TRIAL_DAYS: '-1' }, BASE_PORT + 1);
  const c3 = await Promise.race([t.exited, new Promise((r) => setTimeout(() => r('timeout'), 15_000))]);
  assert.notEqual(c3, 0); assert.notEqual(c3, 'timeout'); assert.match(t.log(), /STRIPE_TRIAL_DAYS/);
  ok('STRIPE_TRIAL_DAYS=-1 refuses to boot');
}

/* ═══ 3. Cloud: full boot with placeholders ══════════════════ */
console.log('\n[3] cloud boot with all variables (placeholder keys)');
{
  const port = BASE_PORT + 1;
  const p = boot({ DB: 'hovod_it_cloud', ...CLOUD_ENV }, port);
  try {
    await waitReady(port, p.exited);
    ok('API ready');
    let r = await api(port, 'GET', '/v1/config');
    assert.equal(r.json.data.cloud, true); assert.equal(r.json.data.emailEnabled, true);
    assert.deepEqual(r.json.data.plans.map((x) => x.id), ['pro', 'business']); assert.equal(r.json.data.plans[0].limits.encodingMinutes, 500);
    assert.equal(r.json.data.plans[0].limits.storageGb, 500); assert.equal(r.json.data.plans[0].limits.members, 3);
    assert.equal(r.json.data.plans[1].limits.storageGb, 2000); assert.equal(r.json.data.plans[1].limits.aiMinutes, 2000);
    assert.equal(r.json.data.plans[1].limits.members, null, 'Business sets no member limit');
    ok('/v1/config → cloud:true, plans:[pro, business], emailEnabled:true');
    assert.equal(r.json.data.trial.days, 14); assert.equal(r.json.data.trial.limits.encodingMinutes, 120); assert.equal(r.json.data.trial.limits.storageGb, 25);
    ok('/v1/config → trial { days: 14, limits } (STRIPE_TRIAL_DAYS default)');
    assert.equal(r.json.data.encoding.customizable, false);

    r = await api(port, 'POST', '/v1/auth/signup', { email: 'cloud@example.test', password: 'password123', name: 'Cloud' });
    assert.equal(r.status, 400); ok('signup without plan → 400');
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'cloud@example.test', password: 'password123', name: 'Cloud', plan: 'pro' });
    assert.equal(r.status, 502); assert.equal(r.json.code, 'stripe_unavailable');
    ok(`signup with plan → Stripe call attempted with the fake key → 502 { code: stripe_unavailable } ("${r.json.error}")`);

    // The account + pending org exist → paywall path
    r = await api(port, 'POST', '/v1/auth/login', { email: 'cloud@example.test', password: 'password123' });
    assert.equal(r.status, 200); const token = r.json.data.token; ok('login works for the pending org');
    r = await api(port, 'GET', '/v1/auth/me', undefined, token);
    assert.equal(r.json.data.cloud, true); assert.equal(r.json.data.org.entitlement, 'pending'); assert.equal(r.json.data.org.plan, 'pro'); assert.equal(r.json.data.limits.storageGb, 500);
    ok('/v1/auth/me → entitlement:pending, plan:pro, limits of pro');
    assert.equal(r.json.data.org.trialAvailable, true); assert.equal(r.json.data.org.trial, null); assert.equal(r.json.data.usage.period, 'month');
    ok('/v1/auth/me (pending, never subscribed) → trialAvailable:true, trial:null');
    assert.equal(r.json.data.org.billingCurrency, null);
    ok('/v1/auth/me (pending, no billing account yet) → billingCurrency:null');
    const orgId = r.json.data.org.id;
    r = await api(port, 'GET', '/v1/assets', undefined, token);
    assert.equal(r.status, 200); ok('GET /v1/assets allowed while pending');
    r = await api(port, 'POST', '/v1/assets', { title: 'x' }, token);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'subscription_required'); assert.equal(r.json.error, 'subscription_required');
    ok('POST /v1/assets while pending → 402 { error, code: subscription_required }');
    r = await api(port, 'POST', `/v1/orgs/${orgId}/api-keys`, { name: 'k' }, token);
    assert.equal(r.status, 402); ok('POST api-keys while pending → 402');
    async function checkExportKey(id, session) {
      const path = `/v1/orgs/${id}/api-keys`;
      const write = await api(port, 'POST', path, { name: 'Write', scopes: ['read', 'write'] }, session);
      assert.equal(write.status, 402);
      const read = await api(port, 'POST', path, { name: 'Export', scopes: ['read'] }, session);
      assert.equal(read.status, 201);
      const headers = { 'x-api-key': read.json.data.key };
      assert.equal((await api(port, 'GET', '/v1/assets', undefined, undefined, headers)).status, 200);
      assert.equal((await api(port, 'POST', '/v1/assets', { title: 'Denied' }, undefined, headers)).status, 403);
    }
    await checkExportKey(orgId, token);
    ok('pending org can create a read-only export key');
    r = await api(port, 'POST', '/v1/billing/checkout', { plan: 'business' }, token);
    assert.equal(r.status, 502); ok('POST /v1/billing/checkout (paywall retry) reaches Stripe → 502 with the fake key');
    r = await api(port, 'POST', '/v1/billing/portal', {}, token);
    assert.equal(r.status, 400); assert.equal(r.json.code, 'no_billing_account'); ok('portal without a customer → 400 no_billing_account');
    r = await api(port, 'PATCH', '/v1/auth/me', { locale: 'de' }, token);
    assert.equal(r.status, 200); assert.equal(r.json.data.user.locale, 'de'); ok('PATCH /v1/auth/me (language) allowed while pending');
    r = await api(port, 'POST', `/v1/billing/orgs/${orgId}/end-trial`, { plan: 'pro' }, token);
    assert.equal(r.status, 409); assert.equal(r.json.code, 'not_trialing'); ok('end-trial without a trial → 409 not_trialing');
    const assistant = await connectAssistant(port, 'https://app.example.test', token, orgId);
    assert.equal(assistant.preview.organizations[0].entitlement, 'pending');
    ok('AI assistant OAuth on cloud: issuer from APP_URL, a pending organization can still connect');
    r = await api(port, 'POST', '/v1/auth/logout-all', {}, token);
    assert.equal(r.status, 200); ok('auth routes stay exempt from the guard while pending');
    const token2 = r.json.data.token;
    const afterSignOut = await oauthForm(port, '/oauth/token', { grant_type: 'refresh_token', refresh_token: assistant.tokens.refresh_token, client_id: assistant.clientId });
    assert.equal(afterSignOut.status, 400); assert.equal(afterSignOut.json.error, 'invalid_grant'); ok('sign out everywhere disconnects the assistant');

    // Set status before first login to avoid the 30 s entitlement cache.
    const c = await mysql.createConnection(dbUrl('hovod_it_cloud'));
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'ended@example.test', password: 'password123', name: 'Ended', plan: 'pro' });
    assert.equal(r.status, 502);
    const [[ended]] = await c.query("SELECT id FROM organizations WHERE slug LIKE 'ended%' LIMIT 1");
    await c.query("UPDATE organizations SET subscription_status = 'canceled' WHERE id = ?", [ended.id]);
    r = await api(port, 'POST', '/v1/auth/login', { email: 'ended@example.test', password: 'password123' });
    const endedToken = r.json.data.token;
    r = await api(port, 'GET', '/v1/auth/me', undefined, endedToken);
    assert.equal(r.json.data.org.entitlement, 'readonly');
    await checkExportKey(ended.id, endedToken);
    ok('canceled org can create a read-only export key');

    r = await api(port, 'POST', '/v1/auth/signup', { email: 'active@example.test', password: 'password123', name: 'Active', plan: 'business' });
    assert.equal(r.status, 502);
    const [[o2]] = await c.query("SELECT id FROM organizations WHERE slug LIKE 'active%' LIMIT 1");
    await c.query("UPDATE organizations SET subscription_status = 'active', stripe_customer_id = 'cus_fake', stripe_subscription_id = 'sub_fake' WHERE id = ?", [o2.id]);
    r = await api(port, 'POST', '/v1/auth/login', { email: 'active@example.test', password: 'password123' });
    const tokenA = r.json.data.token;
    r = await api(port, 'GET', '/v1/auth/me', undefined, tokenA);
    assert.equal(r.json.data.org.entitlement, 'active'); assert.equal(r.json.data.limits.apiKeys, 20);
    assert.equal(r.json.data.limits.members, null); ok('/v1/auth/me on business → limits.members: null (no member limit)');
    r = await api(port, 'POST', '/v1/assets', { title: 'ok' }, tokenA);
    assert.equal(r.status, 201); ok('active org: POST /v1/assets → 201');
    r = await api(port, 'POST', `/v1/assets/${r.json.data.id}/process`, { encoding: { quality: 'high' } }, tokenA);
    assert.equal(r.status, 403); assert.equal(r.json.code, 'encoding_options_disabled'); ok('encoding options are the operator\'s choice in cloud mode → 403');
    r = await api(port, 'POST', '/v1/billing/checkout', { plan: 'pro' }, tokenA);
    assert.equal(r.status, 409); assert.equal(r.json.code, 'already_subscribed'); ok('checkout for an active org → 409 already_subscribed');
    r = await api(port, 'POST', '/v1/billing/portal', {}, tokenA);
    assert.equal(r.status, 502); ok('portal with a customer id reaches Stripe → 502 with the fake key');

    // storage limit: 1,999 GB of storage_bytes on the business org (2,000 GB) → fine; 2,000 GB → 402 storage_limit
    await c.query("UPDATE assets SET storage_bytes = 1999000000000 WHERE org_id = ?", [o2.id]);
    r = await api(port, 'POST', '/v1/assets', { title: 'fits' }, tokenA);
    assert.equal(r.status, 201); ok('1,999 GB stored on business (2,000 GB) → POST /v1/assets 201');
    await c.query("DELETE FROM assets WHERE id = ?", [r.json.data.id]);
    await c.query("UPDATE assets SET storage_bytes = 2000000000000 WHERE org_id = ?", [o2.id]);
    r = await api(port, 'POST', '/v1/assets', { title: 'too big' }, tokenA);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'storage_limit'); assert.match(r.json.error, /\(2000 GB\)/);
    ok('storage over the plan → 402 { code: storage_limit }');
    await c.query("UPDATE assets SET storage_bytes = 0 WHERE org_id = ?", [o2.id]);
    await c.query("INSERT INTO usage_monthly (org_id, month, encoding_sec) VALUES (?, ?, 2000*60)", [o2.id, new Date().toISOString().slice(0, 7)]);
    r = await api(port, 'POST', '/v1/assets', { title: 'no minutes' }, tokenA);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'encoding_limit'); assert.match(r.json.error, /Monthly encoding quota reached \(2000 min\)\. Resets on \d{4}-\d{2}-01\./);
    ok(`encoding quota reached → 402 { code: encoding_limit } ("${r.json.error}")`);
    await c.query("DELETE FROM usage_monthly WHERE org_id = ?", [o2.id]);

    // Upload accounting against the real bucket: presigned single PUT and multipart.
    const s3 = new S3Client({ region: 'us-east-1', endpoint: S3_ENDPOINT, forcePathStyle: true, credentials: { accessKeyId: BASE_ENV.S3_ACCESS_KEY_ID, secretAccessKey: BASE_ENV.S3_SECRET_ACCESS_KEY } });
    const objectSize = async (key) => {
      try { return (await s3.send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key: key }))).ContentLength; } catch { return null; }
    };
    const objectCount = async (prefix) => ((await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: prefix }))).Contents ?? []).length;
    const assetRow = async (id) => (await c.query('SELECT status, storage_bytes, source_key FROM assets WHERE id = ?', [id]))[0][0];
    const putBytes = (url, length) => fetch(url, { method: 'PUT', body: new Uint8Array(length), headers: { 'content-type': 'video/mp4' } });

    r = await api(port, 'POST', '/v1/assets', { title: 'presigned' }, tokenA);
    const pre = r.json.data.id;
    r = await api(port, 'POST', `/v1/assets/${pre}/upload-url`, {}, tokenA);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const uploadUrl = r.json.data.uploadUrl;
    assert.match(r.json.data.sourceKey, new RegExp(`^uploads/${pre}/`));
    assert.equal((await putBytes(uploadUrl, 86_111)).status, 200);
    r = await api(port, 'POST', `/v1/assets/${pre}/upload-complete`, {}, tokenA);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    let row = await assetRow(pre);
    assert.equal(row.status, 'uploaded'); assert.equal(Number(row.storage_bytes), 86_111);
    assert.match(row.source_key, new RegExp(`^sources/${pre}/input\\.[\\w-]+\\.mp4$`));
    assert.equal(await objectSize(row.source_key), 86_111);
    assert.equal(await objectCount(`uploads/${pre}/`), 0);
    ok('presigned upload → copied to a fresh source key, counted at its real size (86111 B), staging object removed');

    // The URL stays usable for an hour: replaying it must not change the committed source.
    assert.equal((await putBytes(uploadUrl, 1_000_000)).status, 200);
    assert.equal(await objectSize(row.source_key), 86_111);
    r = await api(port, 'POST', `/v1/assets/${pre}/upload-complete`, {}, tokenA);
    assert.equal(r.status, 409);
    assert.equal(Number((await assetRow(pre)).storage_bytes), 86_111);
    ok('reusing the URL after confirmation cannot replace the source; confirming again → 409, bytes unchanged');

    // A processed asset: a late confirmation never lowers what its outputs account for.
    await c.query("UPDATE assets SET status = 'ready', storage_bytes = 392030 WHERE id = ?", [pre]);
    r = await api(port, 'POST', `/v1/assets/${pre}/upload-complete`, {}, tokenA);
    assert.equal(r.status, 409);
    row = await assetRow(pre);
    assert.equal(row.status, 'ready'); assert.equal(Number(row.storage_bytes), 392_030);
    for (const step of ['upload-url', 'multipart/create']) {
      r = await api(port, 'POST', `/v1/assets/${pre}/${step}`, {}, tokenA);
      assert.equal(r.status, 409, step);
    }
    r = await api(port, 'POST', `/v1/assets/${pre}/multipart/complete`, { uploadId: 'x', parts: [{ PartNumber: 1, ETag: 'x' }] }, tokenA);
    assert.equal(r.status, 409);
    assert.equal(Number((await assetRow(pre)).storage_bytes), 392_030);
    ok('ready asset: upload-complete, upload-url, multipart create / complete → 409, its 392030 B kept');

    // Multipart: one part (the last one may be smaller than 5 MiB).
    r = await api(port, 'POST', '/v1/assets', { title: 'multipart' }, tokenA);
    const mp = r.json.data.id;
    r = await api(port, 'POST', `/v1/assets/${mp}/multipart/create`, {}, tokenA);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const { uploadId, key: mpKey } = r.json.data;
    r = await api(port, 'POST', `/v1/assets/${mp}/multipart/part-url`, { uploadId, partNumber: 1 }, tokenA);
    const part = await putBytes(r.json.data.url, 120_000);
    assert.equal(part.status, 200);
    const parts = [{ PartNumber: 1, ETag: part.headers.get('etag') }];
    r = await api(port, 'POST', `/v1/assets/${mp}/multipart/complete`, { uploadId, parts }, tokenA);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    row = await assetRow(mp);
    assert.equal(row.status, 'uploaded'); assert.equal(Number(row.storage_bytes), 120_000); assert.equal(row.source_key, mpKey);
    r = await api(port, 'POST', `/v1/assets/${mp}/multipart/complete`, { uploadId, parts }, tokenA);
    assert.equal(r.status, 409);
    r = await api(port, 'POST', `/v1/assets/${mp}/multipart/part-url`, { uploadId, partNumber: 2 }, tokenA);
    assert.equal(r.status, 409);
    assert.equal(Number((await assetRow(mp)).storage_bytes), 120_000); assert.equal(await objectSize(mpKey), 120_000);
    ok('multipart: committed once at its real size (120000 B); a replayed completion or a new part URL → 409');

    // Over the storage ceiling: refused, nothing kept.
    const [[stored]] = await c.query('SELECT COALESCE(SUM(storage_bytes), 0) AS s FROM assets WHERE org_id = ?', [o2.id]);
    await c.query("INSERT INTO assets (id, org_id, title, playback_id, status, storage_bytes) VALUES ('itfill', ?, 'fill', 'itfillpb', 'ready', ?)", [o2.id, 2_000_000_000_000 - Number(stored.s) - 500]);
    r = await api(port, 'POST', '/v1/assets', { title: 'over' }, tokenA);
    const over = r.json.data.id;
    r = await api(port, 'POST', `/v1/assets/${over}/upload-url`, {}, tokenA);
    assert.equal((await putBytes(r.json.data.uploadUrl, 1_000)).status, 200);
    r = await api(port, 'POST', `/v1/assets/${over}/upload-complete`, {}, tokenA);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'storage_limit');
    row = await assetRow(over);
    assert.equal(row.status, 'created'); assert.equal(Number(row.storage_bytes), 0); assert.equal(row.source_key, null);
    assert.equal(await objectCount(`uploads/${over}/`), 0); assert.equal(await objectCount(`sources/${over}/`), 0);
    ok('an upload that does not fit → 402 storage_limit, the staging object and its copy deleted');
    await c.query("DELETE FROM assets WHERE id = 'itfill'");

    // One upload attempt per asset: every URL writes the same staging object, and a
    // new attempt replaces the previous one (its staging object or multipart upload goes).
    const openUploads = async (key) => (await uploadsAt(key)).length;
    r = await api(port, 'POST', '/v1/assets', { title: 'attempts' }, tokenA);
    const att = r.json.data.id;
    const urls = [];
    for (let i = 0; i < 4; i++) {
      r = await api(port, 'POST', `/v1/assets/${att}/upload-url`, {}, tokenA);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      urls.push(r.json.data);
    }
    assert.equal(new Set(urls.map((u) => u.sourceKey)).size, 1);
    for (const u of urls) assert.equal((await putBytes(u.uploadUrl, 1_000_000)).status, 200);
    assert.equal(await objectCount(`uploads/${att}/`), 1);
    ok('four upload URLs of one asset write one staging object (1 MB held, not 4)');
    r = await api(port, 'POST', `/v1/assets/${att}/multipart/create`, {}, tokenA);
    const firstMp = r.json.data.key;
    assert.equal(await objectCount(`uploads/${att}/`), 0, 'the staging object of the replaced attempt is deleted');
    r = await api(port, 'POST', `/v1/assets/${att}/multipart/create`, {}, tokenA);
    const secondMp = r.json.data;
    assert.equal(await openUploads(firstMp), 0, 'the replaced multipart upload is aborted');
    assert.equal(await openUploads(secondMp.key), 1);
    assert.equal((await assetRow(att)).source_key, secondMp.key);
    r = await api(port, 'POST', `/v1/assets/${att}/upload-url`, {}, tokenA);
    assert.equal(await openUploads(secondMp.key), 0);
    assert.equal((await assetRow(att)).source_key, r.json.data.sourceKey);
    ok('a new upload attempt replaces the previous one: staging object deleted, multipart upload aborted, the asset records the new one');

    // The worker's maintenance sweep: only this installation's abandoned uploads,
    // never anything else in the bucket, never before their TTL.
    const foreignObjects = ['uploads/other-app/report.pdf', 'uploads/AbCdEfGhIjKl/MnOpQrStUvWx.mp4', `uploads/${att}/notes.txt`];
    const foreignUploads = ['sources/other-app/backup.tar', 'sources/AbCdEfGhIjKl/input.MnOpQrStUvWx.mp4', `sources/${att}/input.mp4.tmp`];
    try {
      await plantForeign(foreignObjects, foreignUploads);
      r = await api(port, 'POST', '/v1/assets', { title: 'abandoned' }, tokenA);
      const ab = r.json.data.id;
      r = await api(port, 'POST', `/v1/assets/${ab}/upload-url`, {}, tokenA);
      const abKey = r.json.data.sourceKey;
      assert.equal((await putBytes(r.json.data.uploadUrl, 5_000)).status, 200);
      r = await api(port, 'POST', '/v1/assets', { title: 'abandoned multipart' }, tokenA);
      const abm = r.json.data.id;
      r = await api(port, 'POST', `/v1/assets/${abm}/multipart/create`, {}, tokenA);
      const abmKey = r.json.data.key;
      // `pre` is ready and its URL was replayed after confirmation (above): that staging object is not needed.
      const replayed = await listKeys(`uploads/${pre}/`);
      assert.equal(replayed.length, 1);
      const at = (ms) => new Date(Date.now() + ms);

      await sweepWith('hovod_it_cloud', at(0));
      assert.ok(await objectExists(replayed[0]), 'nothing younger than an upload URL is touched');
      await sweepWith('hovod_it_cloud', at(2 * 3_600_000));
      assert.equal(await objectExists(replayed[0]), false, 'the replayed staging object of a ready asset goes after an hour');
      assert.equal(await objectSize(abKey), 5_000); assert.equal(await openUploads(abmKey), 1);
      await assertForeignKept(foreignObjects, foreignUploads);
      await sweepWith('hovod_it_cloud', at(7 * 3_600_000));
      assert.equal(await objectSize(abKey), null); assert.equal(await openUploads(abmKey), 1);
      const swept = await sweepWith('hovod_it_cloud', at(8 * 86_400_000));
      assert.equal(await openUploads(abmKey), 0);
      assert.ok(swept.multipartUploads >= 1, JSON.stringify(swept));
      await assertForeignKept(foreignObjects, foreignUploads);
      ok('the maintenance sweep removes this installation\'s abandoned uploads (unneeded after 1 h, the awaited one after its TTL) and never a foreign object or multipart upload');
    } finally {
      await removeForeign(foreignObjects, foreignUploads);
    }

    // No member limit on business: well past the former 10 seats, invitations and accepts go through.
    let seatInvite;
    for (let i = 0; i < 12; i++) {
      r = await api(port, 'POST', `/v1/orgs/${o2.id}/members/invite`, { email: `m${i}@example.test` }, tokenA);
      assert.equal(r.status, 201, JSON.stringify(r.json));
      seatInvite = r.json.data.inviteUrl.split('/invite/')[1];
    }
    ok('13 seats on business (1 member + 12 invitations) → every invite 201, no members_limit');
    r = await api(port, 'POST', `/v1/invitations/${seatInvite}/accept`, { password: 'password123', name: 'Seat' });
    assert.equal(r.status, 201, JSON.stringify(r.json)); ok('accepting an invitation with 13 seats taken on business → 201');
    r = await api(port, 'GET', `/v1/orgs/${o2.id}/usage`, undefined, tokenA);
    assert.equal(r.json.data.limits.members, null); assert.equal(r.json.data.usage.members, 2); assert.equal(r.json.data.usage.pendingInvitations, 11);
    ok('GET /v1/orgs/:id/usage on business → limits.members: null, 2 members, 11 pending');
    r = await api(port, 'GET', `/v1/orgs/${o2.id}/invitations`, undefined, tokenA);
    const inv = r.json.data[0];
    r = await api(port, 'DELETE', `/v1/orgs/${o2.id}/invitations/${inv.id}`, undefined, tokenA);
    assert.equal(r.status, 200); ok('revoke invitation → 200');
    for (let i = 0; i < 20; i++) {
      r = await api(port, 'POST', `/v1/orgs/${o2.id}/api-keys`, { name: `k${i}` }, tokenA);
      assert.equal(r.status, 201);
    }
    r = await api(port, 'POST', `/v1/orgs/${o2.id}/api-keys`, { name: 'k20' }, tokenA);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'api_keys_limit'); ok('21st API key on business → 402 api_keys_limit');

    // Pro: 3 seats, 500 GB.
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'pro@example.test', password: 'password123', name: 'Pro', plan: 'pro' });
    assert.equal(r.status, 502);
    const [[o4]] = await c.query("SELECT o.id FROM organizations o JOIN users u ON u.id = o.owner_id WHERE u.email = 'pro@example.test'");
    await c.query("UPDATE organizations SET subscription_status = 'active', stripe_customer_id = 'cus_pro', stripe_subscription_id = 'sub_pro' WHERE id = ?", [o4.id]);
    r = await api(port, 'POST', '/v1/auth/login', { email: 'pro@example.test', password: 'password123' });
    const tokenP = r.json.data.token;
    r = await api(port, 'GET', '/v1/auth/me', undefined, tokenP);
    assert.deepEqual(r.json.data.limits, { encodingMinutes: 500, aiMinutes: 500, storageGb: 500, apiKeys: 5, members: 3, rateLimitPerMin: 300 });
    ok('/v1/auth/me on pro → 500 encoding min, 500 AI min, 500 GB, 5 keys, 3 members');
    for (let i = 0; i < 2; i++) {
      r = await api(port, 'POST', `/v1/orgs/${o4.id}/members/invite`, { email: `p${i}@example.test` }, tokenP);
      assert.equal(r.status, 201, JSON.stringify(r.json));
    }
    r = await api(port, 'POST', `/v1/orgs/${o4.id}/members/invite`, { email: 'p2@example.test' }, tokenP);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'members_limit');
    assert.equal(r.json.error, 'Member limit reached (3 on the pro plan). Remove a member, revoke an invitation or upgrade.');
    ok('4th seat on pro (1 member + 2 invitations + 1) → 402 members_limit');
    r = await api(port, 'POST', '/v1/assets', { title: 'pro storage' }, tokenP);
    assert.equal(r.status, 201);
    const proStored = r.json.data.id;
    await c.query("UPDATE assets SET storage_bytes = 499000000000 WHERE id = ?", [proStored]);
    r = await api(port, 'POST', '/v1/assets', { title: 'pro fits' }, tokenP);
    assert.equal(r.status, 201); ok('499 GB stored on pro (500 GB) → POST /v1/assets 201');
    await c.query("UPDATE assets SET storage_bytes = 500000000000 WHERE id = ?", [proStored]);
    r = await api(port, 'POST', '/v1/assets', { title: 'pro too big' }, tokenP);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'storage_limit'); assert.match(r.json.error, /\(500 GB\)/);
    ok('500 GB stored on pro → 402 storage_limit');

    // Free trial: a third org flipped to trialing in the DB (business plan, 14 days left).
    r = await api(port, 'POST', '/v1/auth/signup', { email: 'trial@example.test', password: 'password123', name: 'Trial', plan: 'business' });
    assert.equal(r.status, 502);
    const [[o3]] = await c.query("SELECT o.id FROM organizations o JOIN users u ON u.id = o.owner_id WHERE u.email = 'trial@example.test'");
    const trialEnd = new Date(Math.floor(Date.now() / 1000) * 1000 + 14 * 86_400_000);
    await c.query(
      "UPDATE organizations SET subscription_status = 'trialing', stripe_customer_id = 'cus_trial', stripe_subscription_id = 'sub_trial', current_period_end = ?, activated_at = NOW() WHERE id = ?",
      // UTC literal: this connection is not pinned to UTC like the API's pool.
      [trialEnd.toISOString().slice(0, 19).replace('T', ' '), o3.id],
    );
    r = await api(port, 'POST', '/v1/auth/login', { email: 'trial@example.test', password: 'password123' });
    const tokenT = r.json.data.token;
    r = await api(port, 'GET', '/v1/auth/me', undefined, tokenT);
    assert.equal(r.json.data.org.entitlement, 'active'); assert.equal(r.json.data.org.plan, 'business');
    assert.equal(r.json.data.org.trial.endsAt, trialEnd.toISOString());
    assert.equal(r.json.data.org.trialAvailable, false);
    assert.deepEqual(r.json.data.limits, { encodingMinutes: 120, aiMinutes: 60, storageGb: 25, apiKeys: 2, members: 2, rateLimitPerMin: 300 });
    assert.equal(r.json.data.usage.period, 'trial');
    ok('trialing org: /me → active, trial.endsAt, trial limits, usage over the trial');
    r = await api(port, 'GET', `/v1/orgs/${o3.id}/usage`, undefined, tokenT);
    assert.equal(r.json.data.trial.endsAt, trialEnd.toISOString()); assert.equal(r.json.data.limits.storageGb, 25);
    assert.equal(r.json.data.limits.members, 2, 'the trial caps seats although Business sets no member limit');
    ok('GET /v1/orgs/:id/usage → trial + trial limits');
    r = await api(port, 'POST', `/v1/orgs/${o3.id}/members/invite`, { email: 't0@example.test' }, tokenT);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    r = await api(port, 'POST', `/v1/orgs/${o3.id}/members/invite`, { email: 't1@example.test' }, tokenT);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'members_limit');
    assert.equal(r.json.error, 'Free-trial member limit reached (2, pending invitations included). This is a free-trial limit: start your paid subscription now to lift it.');
    ok('3rd seat during a business trial → 402 members_limit worded for the trial');
    r = await api(port, 'POST', '/v1/assets', { title: 'trial storage' }, tokenT);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    await c.query("UPDATE assets SET storage_bytes = 25000000000 WHERE id = ?", [r.json.data.id]);
    r = await api(port, 'POST', '/v1/assets', { title: 'trial too big' }, tokenT);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'storage_limit'); assert.match(r.json.error, /^Free-trial storage limit reached \(25 GB\)/);
    ok('25 GB stored during the trial → 402 storage_limit worded for the trial');
    await c.query("UPDATE assets SET storage_bytes = 0 WHERE org_id = ?", [o3.id]);
    for (let i = 0; i < 2; i++) {
      r = await api(port, 'POST', `/v1/orgs/${o3.id}/api-keys`, { name: `t${i}` }, tokenT);
      assert.equal(r.status, 201, JSON.stringify(r.json));
    }
    r = await api(port, 'POST', `/v1/orgs/${o3.id}/api-keys`, { name: 't2' }, tokenT);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'api_keys_limit');
    assert.equal(r.json.error, 'Free-trial API key limit reached (2 keys). This is a free-trial limit: start your paid subscription now to lift it.');
    ok('3rd API key during the trial → 402 api_keys_limit worded for the trial');
    const prevMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
    await c.query('INSERT INTO usage_monthly (org_id, month, encoding_sec) VALUES (?, ?, ?), (?, ?, ?)',
      [o3.id, prevMonth, 100 * 60, o3.id, new Date().toISOString().slice(0, 7), 20 * 60]);
    r = await api(port, 'POST', '/v1/assets', { title: 'trial minutes' }, tokenT);
    assert.equal(r.status, 402); assert.equal(r.json.code, 'encoding_limit');
    assert.match(r.json.error, /^Free-trial encoding quota reached \(120 min\)\. This is a free-trial limit/);
    ok('trial minutes summed across months (100 + 20) → 402 encoding_limit worded for the trial');
    r = await api(port, 'POST', `/v1/billing/orgs/${o3.id}/end-trial`, { plan: 'pro' }, tokenT);
    assert.equal(r.status, 409); assert.equal(r.json.code, 'plan_changed'); ok('end-trial for a plan other than the org\'s → 409 plan_changed, Stripe untouched');
    r = await api(port, 'POST', `/v1/billing/orgs/${orgId}/end-trial`, { plan: 'business' }, tokenT);
    assert.equal(r.status, 404); ok('end-trial on an org the caller is not a member of → 404');
    r = await api(port, 'POST', `/v1/billing/orgs/${o3.id}/end-trial`, { plan: 'business' }, tokenT);
    assert.equal(r.status, 502); ok('end-trial on a trialing org reaches Stripe → 502 with the fake key');
    await c.end();

    // Webhook: signed with the test secret via generateTestHeaderString
    const stripe = new Stripe('sk_test_placeholder');
    const sign = (payload) => stripe.webhooks.generateTestHeaderString({ payload, secret: CLOUD_ENV.STRIPE_WEBHOOK_SECRET });
    const evt = (id, type, object) => JSON.stringify({ id, object: 'event', type, api_version: '2025-01-01', created: Math.floor(Date.now() / 1000), data: { object }, livemode: false, pending_webhooks: 1, request: null });

    r = await api(port, 'POST', '/v1/billing/webhook', evt('evt_1', 'customer.created', { id: 'cus_1' }));
    assert.equal(r.status, 400); ok('webhook without signature → 400');
    const p1 = evt('evt_1', 'customer.created', { id: 'cus_1' });
    r = await rawSend(port, 'POST', '/v1/billing/webhook', [Buffer.alloc(1024 * 1024, 0x20), Buffer.alloc(1024 * 1024 + 1, 0x20)], { 'content-type': 'application/json', 'stripe-signature': sign(p1) });
    assert.equal(r.status, 413); assert.equal(r.json.code, 'payload_too_large'); ok('webhook body above 2 MiB (chunked) → 413');
    r = await api(port, 'POST', '/v1/billing/webhook', p1, undefined, { 'stripe-signature': 't=1,v1=deadbeef' });
    assert.equal(r.status, 400); ok('webhook with a bad signature → 400');
    r = await api(port, 'POST', '/v1/billing/webhook', p1, undefined, { 'stripe-signature': sign(p1) });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { received: true, handled: false }); ok('signed unrelated event → 200 { received, handled:false }');
    r = await api(port, 'POST', '/v1/billing/webhook', p1, undefined, { 'stripe-signature': sign(p1) });
    assert.equal(r.status, 200); assert.deepEqual(r.json, { received: true, duplicate: true }); ok('same event id again → 200 { duplicate:true } (stripe_events dedupe)');

    const p2 = evt('evt_2', 'customer.subscription.updated', { id: 'sub_fake', object: 'subscription', customer: 'cus_fake', status: 'active' });
    r = await api(port, 'POST', '/v1/billing/webhook', p2, undefined, { 'stripe-signature': sign(p2) });
    assert.equal(r.status, 500); ok('subscription event → syncSubscription → Stripe unreachable with fake key → 500 (Stripe retries)');
    r = await api(port, 'POST', '/v1/billing/webhook', p2, undefined, { 'stripe-signature': sign(p2) });
    assert.equal(r.status, 500); assert.notEqual(r.json?.duplicate, true); ok('retry of the failed event is processed again (row released), not treated as duplicate');

    const failed = p.log().split('\n').find((line) => line.includes('"msg":"stripe webhook failed"'));
    assert.ok(failed, 'failed webhook should log an error');
    const { err } = JSON.parse(failed);
    assert.ok(err.message && err.stack.includes('    at '));
    assert.ok(!failed.includes(CLOUD_ENV.STRIPE_SECRET_KEY));
    ok('failed Stripe webhook logs a message and stack without the API key');

    assert.ok(/cloud \(Stripe, plan limits\)/.test(p.log())); ok('banner shows cloud mode');
    assert.ok(/\[reconcile\] scheduled/.test(p.log())); ok('reconcile scheduler started');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
  }
}

/* ═══ 4. Small database pool ═════════════════════════════════ */
// An asset write holds one pool connection for its lock: every query it makes
// must run on that connection, or a pool of one connection (or N concurrent
// writes on a pool of N) waits forever for a second one.
console.log('\n[4] asset writes with a small database pool (DB_POOL_SIZE=1, then 2 under concurrency)');
await resetDb('hovod_it_pool');
{
  const port = BASE_PORT + 3;
  const HANG_MS = 15_000;
  /** Like api(), but a request still unanswered after HANG_MS fails the check instead of hanging the run. */
  const timedApi = async (method, path, body, token, label = `${method} ${path}`) => {
    try {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(HANG_MS),
      });
      let json = null;
      try { json = await r.json(); } catch {}
      return { status: r.status, json };
    } catch (err) {
      if (err?.name === 'TimeoutError') assert.fail(`${label} got no answer within ${HANG_MS / 1000} s (waiting for a second database connection)`);
      throw err;
    }
  };
  const transcript = { language: 'en', duration: 2, text: 'Hello there', segments: [{ id: 0, start: 0, end: 2, text: 'Hello there' }] };
  const chapters = [{ title: 'Intro', startTime: 0, endTime: 2 }];
  const newAsset = async (token, title) => {
    const r = await timedApi('POST', '/v1/assets', { title }, token);
    assert.equal(r.status, 201, JSON.stringify(r.json));
    return r.json.data.id;
  };
  const multipartUpload = async (token, id) => {
    let r = await timedApi('POST', `/v1/assets/${id}/multipart/create`, {}, token);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const { uploadId } = r.json.data;
    r = await timedApi('POST', `/v1/assets/${id}/multipart/part-url`, { uploadId, partNumber: 1 }, token);
    const part = await fetch(r.json.data.url, { method: 'PUT', body: new Uint8Array(64_000), headers: { 'content-type': 'video/mp4' } });
    assert.equal(part.status, 200);
    r = await timedApi('POST', `/v1/assets/${id}/multipart/complete`, { uploadId, parts: [{ PartNumber: 1, ETag: part.headers.get('etag') }] }, token);
    assert.equal(r.status, 200, JSON.stringify(r.json));
  };

  let token;
  let orgId;
  let p = boot({ DB: 'hovod_it_pool', DB_POOL_SIZE: '1' }, port);
  try {
    await waitReady(port, p.exited);
    let r = await timedApi('POST', '/v1/auth/signup', { email: 'pool@example.test', password: 'password123', name: 'Pool' });
    assert.equal(r.status, 201);
    token = r.json.data.token;
    r = await timedApi('GET', '/v1/auth/me', undefined, token);
    orgId = r.json.data.org.id;

    const id = await newAsset(token, 'tracks');
    r = await timedApi('PATCH', `/v1/assets/${id}/transcript`, { transcript, version: null }, token, 'transcript save');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    r = await timedApi('PATCH', `/v1/assets/${id}/chapters`, { chapters, version: null }, token, 'chapters save');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    r = await timedApi('GET', `/v1/assets/${id}/chapters`, undefined, token);
    assert.deepEqual(r.json.data.chapters, chapters);
    const [run] = await mysqlQuery(dbUrl('hovod_it_pool'), 'SELECT transcript_path, chapters_path FROM ai_jobs WHERE asset_id = ?', [id]);
    assert.ok(run.transcript_path && run.chapters_path);
    ok('DB_POOL_SIZE=1: transcript and chapters saves answer 200 and record their tracks');

    r = await timedApi('POST', `/v1/assets/${await newAsset(token, 'presigned')}/upload-url`, {}, token, 'upload-url');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    await multipartUpload(token, await newAsset(token, 'multipart'));
    ok('DB_POOL_SIZE=1: upload URL, multipart create and multipart complete answer');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
  }

  // Cloud mode (storage headroom read under the lock), two connections, several assets at once.
  await mysqlExec(dbUrl('hovod_it_pool'),
    "UPDATE organizations SET plan = 'pro', subscription_status = 'active', stripe_customer_id = 'cus_pool', stripe_subscription_id = 'sub_pool' WHERE id = ?",
    [orgId]);
  p = boot({ DB: 'hovod_it_pool', DB_POOL_SIZE: '2', ...CLOUD_ENV }, port);
  try {
    await waitReady(port, p.exited);
    let r = await timedApi('GET', '/v1/auth/me', undefined, token);
    assert.equal(r.json.data.org.entitlement, 'active');
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await newAsset(token, `concurrent ${i}`));
    const results = await Promise.all([
      ...ids.slice(0, 3).map((id) => timedApi('PATCH', `/v1/assets/${id}/transcript`, { transcript }, token, `transcript save of ${id}`)),
      ...ids.slice(0, 3).map((id) => timedApi('PATCH', `/v1/assets/${id}/chapters`, { chapters }, token, `chapters save of ${id}`)),
      timedApi('POST', `/v1/assets/${ids[3]}/upload-url`, {}, token, 'upload-url'),
      timedApi('POST', `/v1/assets/${ids[4]}/multipart/create`, {}, token, 'multipart create'),
      timedApi('GET', '/v1/assets', undefined, token, 'asset list'),
    ]);
    // Saves of the same asset may meet the asset lock (409 asset_busy); none may hang.
    for (const res of results) assert.ok(res.status === 200 || res.json?.code === 'asset_busy', JSON.stringify(res));
    for (let i = 0; i < 3; i++) assert.ok([results[i], results[i + 3]].some((res) => res.status === 200), `a save of ${ids[i]} goes through`);
    await multipartUpload(token, ids[5]);
    r = await timedApi('GET', '/v1/assets', undefined, token, 'asset list after the saves');
    assert.equal(r.status, 200);
    ok('DB_POOL_SIZE=2, cloud: concurrent saves and uploads on six assets all answer, other requests are served');
  } finally {
    p.child.kill('SIGTERM');
    await p.exited;
  }
}

console.log(`\n${passed} checks passed`);
