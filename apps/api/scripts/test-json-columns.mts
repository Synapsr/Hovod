#!/usr/bin/env tsx
/**
 * JSON columns against a real MySQL or MariaDB, through the API routes: an
 * asset's public settings, metadata and an API key's scopes must mean the same
 * on both engines (MariaDB returns JSON columns as text) and for rows that an
 * older release stored as a JSON string. The column types decode them, so no
 * route parses JSON itself. Also checks that only an explicit `write` scope
 * (or a legacy key stored with SQL NULL scopes) can write, that the API
 * never stores JSON null scopes, and that comments follow the video's comments
 * switch for anonymous viewers while members of the video's organization can
 * still read them to moderate. Creates a temporary database (migrated with the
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
const { hashApiKey, signJwt, apiKeyScopesFields, readKeyScopes } = await import('../src/services/cloud.js');
const { transcodeQueue, analyticsQueue } = await import('../src/queue.js');
const { s3Client } = await import('../src/s3.js');
transcodeQueue.on('error', () => {});
analyticsQueue.on('error', () => {});
// No storage here: a download checks that its file exists, so these answer.
const storedKeys = new Set(['sources/ja_off/input.mp4', 'sources/ja_legacy/input.mp4', 'playback/ja_import/download.mp4']);
s3Client.send = (async (command: { input: { Key?: string } }) => {
  if (storedKeys.has(command.input.Key ?? '')) return { ContentLength: 1 };
  throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
}) as unknown as typeof s3Client.send;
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
  // Another organization, a member whose session predates a password change,
  // and a former member whose session still names `org`.
  await pool.query(
    `INSERT INTO users (id, email, password_hash, name, token_version) VALUES
      ('ju2', 'other@example.test', 'x', 'Other', 0),
      ('ju3', 'stale@example.test', 'x', 'Stale', 1),
      ('ju4', 'former@example.test', 'x', 'Former', 0)`,
  );
  await pool.query("INSERT INTO organizations (id, name, slug, owner_id) VALUES ('org2', 'Other', 'other', 'ju2')");
  await pool.query(
    `INSERT INTO org_members (id, org_id, user_id, role) VALUES
      ('jm2', 'org2', 'ju2', 'owner'), ('jm3', 'org', 'ju3', 'member'), ('jm4', 'org2', 'ju4', 'member')`,
  );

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
    ['jk_raw_read', '?', '["read"]', false],
    ['jk_raw_write', '?', '["read","write"]', true],
    ['jk_json_null', '?', 'null', false],
    ['jk_quoted_null', 'JSON_QUOTE(?)', 'null', false],
    ['jk_mixed', '?', '[1,"write"]', false],
    ['jk_text', 'JSON_QUOTE(?)', 'not json', false],
    ['jk_null', '?', null, true],
  ];
  for (const [id, scopesSql, value] of rawKeys) {
    await pool.query(
      `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, scopes) VALUES (?, 'org', ?, ?, ?, ${scopesSql})`,
      [id, id, hashApiKey(`mk_${id}_secret`, apiKeySecret), id.slice(0, 12), value],
    );
  }
  const [storage] = await pool.query<mysql.RowDataPacket[]>(
    "SELECT id FROM api_keys WHERE id IN ('jk_json_null', 'jk_null') AND scopes IS NULL",
  );
  assert.deepEqual(storage.map((r) => r.id), ['jk_null'], 'the fixture stores a JSON null and an SQL NULL');
  // The legacy key is told apart from a stored JSON null in SQL: MySQL returns
  // both as a JS null. Every other row reads as the column decodes it.
  const decoded = await db.select({ id: apiKeys.id, ...apiKeyScopesFields }).from(apiKeys);
  const decodedById = Object.fromEntries(decoded.map((k) => [k.id, readKeyScopes(k)]));
  const expectedScopes = {
    jk_read: ['read'], jk_write: ['read', 'write'], jk_legacy_read: ['read'], jk_legacy_write: ['read', 'write'],
    jk_empty: [], jk_string: [], jk_object: [], jk_number: [],
    jk_raw_read: ['read'], jk_raw_write: ['read', 'write'],
    jk_json_null: [], jk_quoted_null: [], jk_mixed: [], jk_text: [], jk_null: null,
  };
  assert.deepEqual(decodedById, expectedScopes);
  ok('scopes decode plain, double-encoded and malformed rows; JSON null reads as []; only SQL NULL is a legacy key');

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

    // An imported video has no original in the storage.
    await pool.query(
      "INSERT INTO assets (id, org_id, status, title, playback_id, public_settings) VALUES ('ja_import', 'org', 'ready', 'Import', 'pb_import', ?)",
      [JSON.stringify(offSettings)],
    );
    const imported = await app.inject({ method: 'GET', url: '/v1/playback/pb_import/download' });
    assert.equal(imported.statusCode, 200, imported.body);
    assert.match(imported.json().data.downloadUrl, /playback\/ja_import\/download\.mp4/);
    storedKeys.delete('playback/ja_import/download.mp4');
    const nothing = await app.inject({ method: 'GET', url: '/v1/playback/pb_import/download' });
    assert.equal(nothing.statusCode, 404, nothing.body);
    await pool.query("DELETE FROM assets WHERE id = 'ja_import'");
    ok('an imported video downloads its processed MP4, and answers 404 without one');

    /* ─── Comments follow the comments switch ───────────── */
    const ownerJwt = signJwt({ sub: 'ju1', org: 'org', tv: 0, mid: 'jm1' }, env.JWT_SECRET);
    const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
    for (const pb of ['pb_off', 'pb_legacy']) {
      for (const headers of [{}, bearer(ownerJwt), { 'x-api-key': writeKey }]) {
        const post = await app.inject({
          method: 'POST', url: `/v1/playback/${pb}/comments`, headers,
          payload: { authorName: 'Eve', authorEmail: 'eve@example.test', body: 'hello' },
        });
        assert.equal(post.statusCode, 403, `${pb}: ${post.body}`);
        assert.equal(post.json().code, 'interactions_disabled');
      }
      const list = await app.inject({ method: 'GET', url: `/v1/playback/${pb}/comments` });
      assert.equal(list.statusCode, 403, `${pb}: ${list.body}`);
      assert.equal(list.json().code, 'interactions_disabled');
      assert.ok(!list.body.includes('buy now'));
    }
    const [stored] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM comments WHERE playback_id IN ('pb_off', 'pb_legacy')");
    assert.equal(Number(stored[0].n), 1, 'no comment was written while comments are off');
    ok('comments are refused to everyone and not served to anonymous viewers while the video turns them off');

    // Members of the video's organization still read them, to moderate.
    const moderators: Array<[label: string, headers: Record<string, string>]> = [
      ['owner session', bearer(ownerJwt)],
      ['read-only key', { 'x-api-key': readKey }],
      ['read-only key as bearer', bearer(readKey)],
      ['read-write key', { 'x-api-key': writeKey }],
    ];
    for (const pb of ['pb_off', 'pb_legacy']) {
      for (const [label, headers] of moderators) {
        const res = await app.inject({ method: 'GET', url: `/v1/playback/${pb}/comments?limit=50&offset=0`, headers });
        if (pb === 'pb_legacy') {
          assert.equal(res.statusCode, 200, `${pb} ${label}: ${res.body}`);
          assert.deepEqual(res.json().data, { comments: [], total: 0 });
          continue;
        }
        assert.equal(res.statusCode, 200, `${pb} ${label}: ${res.body}`);
        const data = res.json().data;
        assert.equal(data.total, 1, label);
        assert.equal(data.comments[0].id, 'jc1', label);
        assert.equal(data.comments[0].body, 'buy now', label);
        assert.match(data.comments[0].emailHash, /^[0-9a-f]{32}$/, label);
        assert.ok(!res.body.includes('spam@example.test'), 'the email is never returned');
      }
    }
    ok('a member session or a key of the organization still lists comments that are off');

    // Credentials that do not belong to the video's organization get the
    // anonymous answer, whatever they are.
    const expiredKey = 'mk_expired_key_for_json_columns';
    const otherKey = 'mk_other_org_key_for_json_columns';
    await db.insert(apiKeys).values([
      { id: 'jk_expired', orgId: 'org', name: 'expired', keyHash: hashApiKey(expiredKey, apiKeySecret), keyPrefix: 'mk_expi', scopes: ['read'], expiresAt: new Date(Date.now() - 60_000) },
      { id: 'jk_other', orgId: 'org2', name: 'other', keyHash: hashApiKey(otherKey, apiKeySecret), keyPrefix: 'mk_othe', scopes: ['read', 'write'] },
    ]);
    const outsiders: Array<[label: string, headers: Record<string, string>]> = [
      ['other organization session', bearer(signJwt({ sub: 'ju2', org: 'org2', tv: 0, mid: 'jm2' }, env.JWT_SECRET))],
      ['session of another org naming this one', bearer(signJwt({ sub: 'ju2', org: 'org', tv: 0, mid: 'jm2' }, env.JWT_SECRET))],
      ['former member session', bearer(signJwt({ sub: 'ju4', org: 'org', tv: 0, mid: 'jm4' }, env.JWT_SECRET))],
      ['member session on another org', bearer(signJwt({ sub: 'ju1', org: 'org2', tv: 0, mid: 'jm1' }, env.JWT_SECRET))],
      ['revoked session', bearer(signJwt({ sub: 'ju3', org: 'org', tv: 0, mid: 'jm3' }, env.JWT_SECRET))],
      ['wrong signature', bearer(signJwt({ sub: 'ju1', org: 'org', tv: 0, mid: 'jm1' }, 'y'.repeat(40)))],
      ['garbage bearer', bearer('not-a-token')],
      ['other organization key', { 'x-api-key': otherKey }],
      ['expired key', { 'x-api-key': expiredKey }],
      ['unknown key', { 'x-api-key': 'mk_unknown_key_for_json_columns' }],
    ];
    for (const [label, headers] of outsiders) {
      const res = await app.inject({ method: 'GET', url: '/v1/playback/pb_off/comments', headers });
      assert.equal(res.statusCode, 403, `${label}: ${res.body}`);
      assert.equal(res.json().code, 'interactions_disabled', label);
      assert.ok(!res.body.includes('buy now'), label);
    }
    ok('sessions and keys of another organization, stale or invalid credentials read nothing');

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

    const jwt = signJwt({ sub: 'ju1', org: 'org', tv: 0, mid: 'jm1' }, env.JWT_SECRET);
    const keys = await app.inject({ method: 'GET', url: '/v1/orgs/org/api-keys', headers: { authorization: `Bearer ${jwt}` } });
    assert.equal(keys.statusCode, 200, keys.body);
    const scopes = Object.fromEntries(keys.json().data.map((k: { id: string; scopes: unknown }) => [k.id, k.scopes]));
    assert.deepEqual(scopes, { ...expectedScopes, jk_expired: ['read'] });
    assert.ok(Object.values(scopes).every((value) => value === null || Array.isArray(value)));
    ok('the API key list returns scopes as arrays, JSON null as [], and null only for a legacy key');

    /* ─── Keys created through the API ──────────────────── */
    const created: Record<string, string> = {};
    for (const [name, scopesBody] of [['omitted', undefined], ['read', ['read']], ['write', ['read', 'write']], ['write only', ['write']]] as const) {
      const res = await app.inject({
        method: 'POST', url: '/v1/orgs/org/api-keys', headers: { authorization: `Bearer ${jwt}` },
        payload: scopesBody ? { name, scopes: scopesBody } : { name },
      });
      assert.equal(res.statusCode, 201, `${name}: ${res.body}`);
      created[name] = res.json().data.key;
    }
    const [createdRows] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT name, scopes IS NULL AS sql_null, CAST(scopes AS CHAR) AS text FROM api_keys WHERE name IN ('omitted', 'read', 'write', 'write only') ORDER BY name",
    );
    const storedByName = Object.fromEntries(createdRows.map((r) => [r.name, Number(r.sql_null) === 1 ? null : JSON.parse(r.text)]));
    assert.deepEqual(storedByName, { omitted: null, read: ['read'], write: ['read', 'write'], 'write only': ['read', 'write'] });
    for (const [name, canWrite] of [['omitted', true], ['read', false], ['write', true], ['write only', true]] as const) {
      const res = await app.inject({ method: 'PATCH', url: '/v1/assets/ja_on', headers: { 'x-api-key': created[name] }, payload: patch });
      assert.equal(res.statusCode, canWrite ? 200 : 403, `${name}: ${res.body}`);
    }
    // Writing a null through the column stores SQL NULL, never a JSON null.
    await db.insert(apiKeys).values({ id: 'jk_drizzle_null', orgId: 'org', name: 'drizzle null', keyHash: hashApiKey('mk_drizzle_null_secret', apiKeySecret), keyPrefix: 'mk_drizzle', scopes: null });
    const [nullRow] = await pool.query<mysql.RowDataPacket[]>("SELECT scopes IS NULL AS sql_null FROM api_keys WHERE id = 'jk_drizzle_null'");
    assert.equal(Number(nullRow[0].sql_null), 1);
    ok('keys created through the API store SQL NULL or an explicit list, never JSON null');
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
