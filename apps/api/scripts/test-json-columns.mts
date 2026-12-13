#!/usr/bin/env tsx
/**
 * JSON columns against a real MySQL or MariaDB, through the API routes: an
 * asset's public settings, metadata and an API key's scopes must mean the same
 * on both engines (MariaDB returns JSON columns as text) and for rows that an
 * older release stored as a JSON string. The column types decode them, so no
 * route parses JSON itself. Also checks that only an explicit `write` scope
 * (or a legacy key without scopes) can write, and that comments follow the
 * video's comments switch. Creates a temporary database (migrated with the
 * shared runner) and drops it.
 *
 *   HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33318/mysql \
 *     npx tsx apps/api/scripts/test-json-columns.mts
 *
 * Skips (exit 0) when HOVOD_TEST_DATABASE_URL is unset.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const ROOT_URL = process.env.HOVOD_TEST_DATABASE_URL;
if (!ROOT_URL) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping JSON column tests');
  process.exit(0);
}

const database = `hovod_json_${randomUUID().replaceAll('-', '')}`;
const dbUrl = new URL(ROOT_URL);
dbUrl.pathname = `/${database}`;

// The API module tree reads env at import time. Redis is never reached by the
// routes exercised here; the queues' connection errors are silenced below.
process.env.DATABASE_URL = dbUrl.toString();
process.env.S3_ENDPOINT ??= 'http://127.0.0.1:9000';
process.env.S3_REGION ??= 'us-east-1';
process.env.S3_BUCKET ??= 'hovod-vod';
process.env.S3_ACCESS_KEY_ID ??= 'minioadmin';
process.env.S3_SECRET_ACCESS_KEY ??= 'minioadmin';
process.env.S3_PUBLIC_BASE_URL ??= 'http://127.0.0.1:9000/hovod-vod';
process.env.JWT_SECRET ??= 'x'.repeat(40);
process.env.REDIS_URL ??= 'redis://127.0.0.1:6399';

const { runMigrations, apiKeys, assets } = await import('@hovod/db');
const { db, pool } = await import('../src/db.js');
const { env, apiKeySecret } = await import('../src/env.js');
const { hashApiKey, signJwt } = await import('../src/services/cloud.js');
const { transcodeQueue, analyticsQueue } = await import('../src/queue.js');
transcodeQueue.on('error', () => {});
analyticsQueue.on('error', () => {});
const { default: Fastify } = await import('fastify');
const { eq, inArray } = await import('drizzle-orm');
const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
const { registerAuth } = await import('../src/middleware/auth.js');
const { playbackRoutes } = await import('../src/routes/playback.js');
const { commentRoutes } = await import('../src/routes/comments.js');
const { assetRoutes } = await import('../src/routes/assets.js');
const { orgRoutes } = await import('../src/routes/orgs.js');

const admin = await mysql.createConnection(ROOT_URL);
await admin.query(`CREATE DATABASE \`${database}\``);
let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ok   ${label}`); };

const offSettings = { allowDownload: true, showTranscript: false, showChapters: true, showComments: false };
const customMetadata = { genre: 'Documentary' };
const systemMetadata = { aiOptions: { transcription: true } };

try {
  await runMigrations(pool, { logger: { info() {}, warn() {} } });
  const [versionRows] = await pool.query<mysql.RowDataPacket[]>('SELECT VERSION() AS v');
  console.log(`  engine ${versionRows[0].v}`);

  await pool.query("INSERT INTO users (id, email, password_hash, name) VALUES ('ju1', 'owner@example.test', 'x', 'Owner')");
  await pool.query("INSERT INTO organizations (id, name, slug, owner_id) VALUES ('org', 'Acme', 'acme', 'ju1')");
  await pool.query("INSERT INTO org_members (id, org_id, user_id, role) VALUES ('jm1', 'org', 'ju1', 'owner')");

  // `ja_off`: an ordinary JSON object (parsed by MySQL, text on MariaDB).
  // `ja_legacy`: the same object wrapped in a JSON string by an older release.
  // `ja_on`: no stored settings at all.
  await pool.query(
    `INSERT INTO assets (id, org_id, status, title, playback_id, source_key, public_settings, custom_metadata, metadata) VALUES
      ('ja_off', 'org', 'ready', 'Off', 'pb_off', 'sources/ja_off/input.mp4', ?, ?, ?),
      ('ja_legacy', 'org', 'ready', 'Legacy', 'pb_legacy', 'sources/ja_legacy/input.mp4', JSON_QUOTE(?), JSON_QUOTE(?), JSON_QUOTE(?)),
      ('ja_on', 'org', 'ready', 'On', 'pb_on', NULL, NULL, NULL, NULL)`,
    [
      JSON.stringify(offSettings), JSON.stringify(customMetadata), JSON.stringify(systemMetadata),
      JSON.stringify(offSettings), JSON.stringify(customMetadata), JSON.stringify(systemMetadata),
    ],
  );
  // A comment stored before the owner turned comments off.
  await pool.query(
    "INSERT INTO comments (id, asset_id, playback_id, author_name, author_email, body) VALUES ('jc1', 'ja_off', 'pb_off', 'Spam', 'spam@example.test', 'buy now')",
  );

  // API keys written the way the API writes them (the column serialises the array).
  const readKey = 'mk_read_only_key_for_json_columns';
  const writeKey = 'mk_read_write_key_for_json_columns';
  await db.insert(apiKeys).values([
    { id: 'jk_read', orgId: 'org', name: 'read', keyHash: hashApiKey(readKey, apiKeySecret), keyPrefix: 'mk_read', scopes: ['read'] },
    { id: 'jk_write', orgId: 'org', name: 'write', keyHash: hashApiKey(writeKey, apiKeySecret), keyPrefix: 'mk_writ', scopes: ['read', 'write'] },
  ]);
  // Keys stored by hand or by older releases: double-encoded, malformed, and
  // a legacy key without scopes (full access).
  const rawKeys: Array<[id: string, scopesSql: string, value: string | null, canWrite: boolean]> = [
    ['jk_legacy_read', 'JSON_QUOTE(?)', '["read"]', false],
    ['jk_legacy_write', 'JSON_QUOTE(?)', '["read","write"]', true],
    ['jk_empty', '?', '[]', false],
    ['jk_string', '?', '"write"', false],
    ['jk_object', '?', '{"write":true}', false],
    ['jk_number', '?', '42', false],
    ['jk_null', '?', null, true],
  ];
  for (const [id, scopesSql, value] of rawKeys) {
    await pool.query(
      `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, scopes) VALUES (?, 'org', ?, ?, ?, ${scopesSql})`,
      [id, id, hashApiKey(`mk_${id}_secret`, apiKeySecret), id.slice(0, 12), value],
    );
  }
  const decoded = await db.select({ id: apiKeys.id, scopes: apiKeys.scopes }).from(apiKeys);
  const decodedById = Object.fromEntries(decoded.map((k) => [k.id, k.scopes]));
  assert.deepEqual(decodedById, {
    jk_read: ['read'], jk_write: ['read', 'write'], jk_legacy_read: ['read'], jk_legacy_write: ['read', 'write'],
    jk_empty: [], jk_string: [], jk_object: [], jk_number: [], jk_null: null,
  });
  ok('the scopes column decodes plain, double-encoded and malformed rows; NULL stays NULL');

  const decodedAssets = await db.select({ id: assets.id, metadata: assets.metadata, customMetadata: assets.customMetadata, publicSettings: assets.publicSettings })
    .from(assets).where(inArray(assets.id, ['ja_off', 'ja_legacy']));
  for (const row of decodedAssets) {
    assert.deepEqual(row, { id: row.id, metadata: systemMetadata, customMetadata, publicSettings: offSettings });
  }
  const [none] = await db.select({ metadata: assets.metadata, customMetadata: assets.customMetadata, publicSettings: assets.publicSettings })
    .from(assets).where(eq(assets.id, 'ja_on'));
  assert.deepEqual(none, { metadata: null, customMetadata: null, publicSettings: null });
  ok('the asset JSON columns decode to objects on plain and legacy rows, NULL stays NULL');

  const app = Fastify();
  registerErrorHandler(app);
  registerAuth(app);
  await app.register(playbackRoutes);
  await app.register(commentRoutes);
  await app.register(assetRoutes);
  await app.register(orgRoutes);
  await app.ready();
  try {
    /* ─── Public playback ───────────────────────────────── */
    for (const pb of ['pb_off', 'pb_legacy']) {
      const res = await app.inject({ method: 'GET', url: `/v1/playback/${pb}` });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.json().data.publicSettings, offSettings, pb);
    }
    const defaults = await app.inject({ method: 'GET', url: '/v1/playback/pb_on' });
    assert.deepEqual(defaults.json().data.publicSettings,
      { allowDownload: false, showTranscript: true, showChapters: true, showComments: true });
    ok('the playback answer carries the stored switches, plain or legacy, and defaults otherwise');

    for (const pb of ['pb_off', 'pb_legacy']) {
      const res = await app.inject({ method: 'GET', url: `/v1/playback/${pb}/download` });
      assert.equal(res.statusCode, 200, `${pb}: ${res.body}`);
      assert.match(res.json().data.downloadUrl, /^https?:\/\//);
    }
    const noDownload = await app.inject({ method: 'GET', url: '/v1/playback/pb_on/download' });
    assert.equal(noDownload.statusCode, 403);
    ok('downloads follow the stored allowDownload switch');

    /* ─── Comments follow the comments switch ───────────── */
    for (const pb of ['pb_off', 'pb_legacy']) {
      const post = await app.inject({
        method: 'POST', url: `/v1/playback/${pb}/comments`,
        payload: { authorName: 'Eve', authorEmail: 'eve@example.test', body: 'hello' },
      });
      assert.equal(post.statusCode, 403, `${pb}: ${post.body}`);
      assert.equal(post.json().code, 'interactions_disabled');
      const list = await app.inject({ method: 'GET', url: `/v1/playback/${pb}/comments` });
      assert.equal(list.statusCode, 403, `${pb}: ${list.body}`);
      assert.equal(list.json().code, 'interactions_disabled');
      assert.ok(!list.body.includes('buy now'));
    }
    const [stored] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM comments WHERE playback_id IN ('pb_off', 'pb_legacy')");
    assert.equal(Number(stored[0].n), 1, 'no comment was written while comments are off');
    ok('comments are refused and not served while the video turns them off');

    const posted = await app.inject({
      method: 'POST', url: '/v1/playback/pb_on/comments',
      payload: { authorName: 'Ada', authorEmail: 'ada@example.test', body: 'Great demo', timestampSec: 3 },
    });
    assert.equal(posted.statusCode, 201);
    const listed = await app.inject({ method: 'GET', url: '/v1/playback/pb_on/comments' });
    assert.equal(listed.statusCode, 200);
    assert.equal(listed.json().data.total, 1);
    assert.equal(listed.json().data.comments[0].body, 'Great demo');
    ok('comments still work on a video that keeps them on');

    /* ─── Authenticated asset reads return objects ──────── */
    const auth = { 'x-api-key': readKey };
    for (const id of ['ja_off', 'ja_legacy']) {
      const res = await app.inject({ method: 'GET', url: `/v1/assets/${id}`, headers: auth });
      assert.equal(res.statusCode, 200, res.body);
      const data = res.json().data;
      assert.deepEqual(data.publicSettings, offSettings, id);
      assert.deepEqual(data.customMetadata, customMetadata, id);
      assert.deepEqual(data.metadata, systemMetadata, id);
    }
    const empty = await app.inject({ method: 'GET', url: '/v1/assets/ja_on', headers: auth });
    assert.equal(empty.json().data.publicSettings, null);
    assert.equal(empty.json().data.customMetadata, null);
    ok('the asset detail returns its JSON fields as objects on every storage shape');

    const full = await app.inject({ method: 'GET', url: '/v1/assets?fields=full', headers: auth });
    assert.equal(full.statusCode, 200, full.body);
    const byId = Object.fromEntries(full.json().data.map((a: { id: string }) => [a.id, a]));
    for (const id of ['ja_off', 'ja_legacy']) {
      assert.deepEqual(byId[id].publicSettings, offSettings, id);
      assert.deepEqual(byId[id].customMetadata, customMetadata, id);
      assert.deepEqual(byId[id].metadata, systemMetadata, id);
    }
    const short = await app.inject({ method: 'GET', url: '/v1/assets', headers: auth });
    assert.ok(!('publicSettings' in short.json().data[0]), 'the default list stays without JSON fields');
    ok('the full asset list returns objects too, the default list is unchanged');

    /* ─── API key scopes ────────────────────────────────── */
    const patch = { title: 'Renamed' };
    const refused = await app.inject({ method: 'PATCH', url: '/v1/assets/ja_on', headers: auth, payload: patch });
    assert.equal(refused.statusCode, 403, refused.body);
    const allowed = await app.inject({
      method: 'PATCH', url: '/v1/assets/ja_on', headers: { 'x-api-key': writeKey }, payload: patch,
    });
    assert.equal(allowed.statusCode, 200, allowed.body);
    ok('a read-only key is refused writes and a read-write key is not');

    for (const [id, , , canWrite] of rawKeys) {
      const res = await app.inject({
        method: 'PATCH', url: '/v1/assets/ja_on', headers: { 'x-api-key': `mk_${id}_secret` }, payload: patch,
      });
      assert.equal(res.statusCode, canWrite ? 200 : 403, `${id}: ${res.body}`);
      const get = await app.inject({ method: 'GET', url: '/v1/assets/ja_on', headers: { 'x-api-key': `mk_${id}_secret` } });
      assert.equal(get.statusCode, 200, `${id} can still read: ${get.body}`);
    }
    ok('malformed, empty and string scopes never write; legacy NULL scopes keep full access');

    const jwt = signJwt({ sub: 'ju1', org: 'org', tv: 0 }, env.JWT_SECRET);
    const keys = await app.inject({ method: 'GET', url: '/v1/orgs/org/api-keys', headers: { authorization: `Bearer ${jwt}` } });
    assert.equal(keys.statusCode, 200, keys.body);
    const scopes = Object.fromEntries(keys.json().data.map((k: { id: string; scopes: unknown }) => [k.id, k.scopes]));
    assert.deepEqual(scopes, { ...decodedById });
    assert.ok(Object.values(scopes).every((value) => value === null || Array.isArray(value)));
    ok('the API key list returns scopes as arrays (or null for a legacy key)');
  } finally {
    await app.close();
  }

  console.log(`\n${passed} JSON column checks passed`);
} finally {
  await transcodeQueue.close().catch(() => {});
  await analyticsQueue.close().catch(() => {});
  await pool.end();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
}
