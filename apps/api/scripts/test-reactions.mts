#!/usr/bin/env tsx
/**
 * Reactions against a real MySQL or MariaDB: toggles stay exact under
 * concurrent clicks, and reactions follow the video's comments switch.
 * Creates a temporary database (migrated with the shared runner) and drops it.
 *
 *   HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33318/mysql \
 *     npx tsx apps/api/scripts/test-reactions.mts
 *
 * Skips (exit 0) when HOVOD_TEST_DATABASE_URL is unset.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const ROOT_URL = process.env.HOVOD_TEST_DATABASE_URL;
if (!ROOT_URL) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping reaction tests');
  process.exit(0);
}

const database = `hovod_reactions_${randomUUID().replaceAll('-', '')}`;
const dbUrl = new URL(ROOT_URL);
dbUrl.pathname = `/${database}`;

// The API module tree reads env at import time — dummy values, the pool is passed explicitly.
process.env.DATABASE_URL = dbUrl.toString();
process.env.S3_ENDPOINT ??= 'http://127.0.0.1:9000';
process.env.S3_REGION ??= 'us-east-1';
process.env.S3_BUCKET ??= 'hovod-vod';
process.env.S3_ACCESS_KEY_ID ??= 'minioadmin';
process.env.S3_SECRET_ACCESS_KEY ??= 'minioadmin';
process.env.S3_PUBLIC_BASE_URL ??= 'http://127.0.0.1:9000/hovod-vod';
process.env.JWT_SECRET ??= 'x'.repeat(40);
process.env.REDIS_URL ??= 'redis://127.0.0.1:6399';

const { createDb, runMigrations } = await import('@hovod/db');
const svc = await import('../src/services/reactions.js');
const { pool: appPool } = await import('../src/db.js');
const { default: Fastify } = await import('fastify');
const { default: rateLimit } = await import('@fastify/rate-limit');
const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
const { commentRoutes } = await import('../src/routes/comments.js');
const { playbackRoutes } = await import('../src/routes/playback.js');

const admin = await mysql.createConnection(ROOT_URL);
await admin.query(`CREATE DATABASE \`${database}\``);
const { pool } = createDb(dbUrl.toString(), { connectionLimit: 8 });
let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ok   ${label}`); };

try {
  await runMigrations(pool, { logger: { info() {}, warn() {} } });
  await pool.query(
    `INSERT INTO assets (id, org_id, status, title, playback_id, public_settings) VALUES
      ('ra_on', 'org', 'ready', 'On', 'pb_on', NULL),
      ('ra_off', 'org', 'ready', 'Off', 'pb_off', '{"allowDownload":false,"showTranscript":true,"showChapters":true,"showComments":false}'),
      ('ra_new', 'org', 'processing', 'Pending', 'pb_new', NULL),
      ('ra_case', 'org', 'ready', 'Case', 'pb_CaseRace', NULL)`,
  );
  // Settings an older release wrapped in an extra JSON string.
  await pool.query(
    `INSERT INTO assets (id, org_id, status, title, playback_id, public_settings)
     VALUES ('ra_legacy', 'org', 'ready', 'Legacy', 'pb_legacy', JSON_QUOTE('{"showComments":false}'))`,
  );

  const target = await svc.resolveReactionTarget('pb_on', pool);
  assert.deepEqual(target, { assetId: 'ra_on', playbackId: 'pb_on' });
  assert.deepEqual(await svc.resolveReactionTarget('PB_On', pool), target, 'another spelling resolves to the stored playback id');

  // Toggle on, then off.
  let state = await svc.setReaction(target, 'viewer1', 'heart', undefined, pool);
  assert.deepEqual(state, { counts: { heart: 1 }, userReactions: ['heart'] });
  state = await svc.setReaction(target, 'viewer1', 'heart', undefined, pool);
  assert.deepEqual(state, { counts: {}, userReactions: [] });
  ok('a toggle adds then removes the reaction');

  // Explicit states are idempotent.
  await svc.setReaction(target, 'viewer1', 'fire', true, pool);
  state = await svc.setReaction(target, 'viewer1', 'fire', true, pool);
  assert.deepEqual(state.counts, { fire: 1 });
  state = await svc.setReaction(target, 'viewer1', 'fire', false, pool);
  state = await svc.setReaction(target, 'viewer1', 'fire', false, pool);
  assert.deepEqual(state.counts, {});
  ok('repeating an add or a removal changes nothing');

  // Concurrent adds from two tabs of the same viewer: one row.
  await Promise.all(Array.from({ length: 8 }, () => svc.setReaction(target, 'viewer2', 'clap', true, pool)));
  state = await svc.getReactionState('pb_on', 'viewer2', pool);
  assert.deepEqual(state, { counts: { clap: 1 }, userReactions: ['clap'] });
  ok('concurrent adds never duplicate a reaction');

  // Concurrent toggles apply one after the other: an even number leaves the
  // reaction as it was, an odd number flips it, from either starting state.
  const rowCount = async (session: string, emoji: string) => {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM reactions WHERE playback_id = 'pb_on' AND session_id = ? AND emoji = ?",
      [session, emoji],
    );
    return Number(rows[0].n);
  };
  for (const toggles of [2, 3, 4, 7]) {
    for (const startOn of [false, true]) {
      for (let round = 0; round < 5; round++) {
        const session = `parity-${toggles}-${startOn ? 'on' : 'off'}-${round}`;
        if (startOn) await svc.setReaction(target, session, 'laugh', true, pool);
        await Promise.all(Array.from({ length: toggles }, () => svc.setReaction(target, session, 'laugh', undefined, pool)));
        const expectOn = startOn !== (toggles % 2 === 1);
        assert.equal(await rowCount(session, 'laugh'), expectOn ? 1 : 0, `${toggles} toggles from ${startOn ? 'on' : 'off'}, round ${round}`);
        state = await svc.getReactionState('pb_on', session, pool);
        assert.equal(state.userReactions.includes('laugh'), expectOn);
      }
    }
  }
  ok('concurrent toggles keep their parity: even leaves the reaction as it was, odd flips it');

  // Explicit states stay idempotent while toggles run on the same reaction.
  await Promise.all([
    svc.setReaction(target, 'viewer3', 'heart', true, pool),
    svc.setReaction(target, 'viewer3', 'heart', true, pool),
    svc.setReaction(target, 'viewer3', 'heart', undefined, pool),
    svc.setReaction(target, 'viewer3', 'heart', undefined, pool),
  ]);
  assert.ok((await rowCount('viewer3', 'heart')) <= 1);
  await Promise.all([svc.setReaction(target, 'viewer3', 'heart', false, pool), svc.setReaction(target, 'viewer3', 'heart', false, pool)]);
  assert.equal(await rowCount('viewer3', 'heart'), 0);
  ok('explicit adds and removals stay idempotent next to toggles');

  // Other viewers' reactions are counted, not listed as mine.
  await svc.setReaction(target, 'viewer4', 'clap', true, pool);
  state = await svc.getReactionState('pb_on', 'viewer2', pool);
  assert.equal(state.counts.clap, 2);
  assert.deepEqual(state.userReactions, ['clap']);
  ok('counts include every viewer, the selection only this one');

  // Comments switched off: reading and writing reactions are refused.
  await assert.rejects(svc.resolveReactionTarget('pb_off', pool), (err: { statusCode?: number; code?: string }) =>
    err.statusCode === 403 && err.code === 'interactions_disabled');
  ok('reactions are refused when the video turns comments off');
  await assert.rejects(svc.resolveReactionTarget('pb_legacy', pool), (err: { statusCode?: number; code?: string }) =>
    err.statusCode === 403 && err.code === 'interactions_disabled');
  ok('the switch is read from settings stored double-encoded by an older release');

  // Turning them back on re-opens reactions.
  await pool.query(
    "UPDATE assets SET public_settings = JSON_SET(public_settings, '$.showComments', true) WHERE id = 'ra_off'",
  );
  assert.equal((await svc.resolveReactionTarget('pb_off', pool)).assetId, 'ra_off');
  ok('reactions come back when comments are turned on again');

  await assert.rejects(svc.resolveReactionTarget('pb_new', pool), (err: { statusCode?: number }) => err.statusCode === 404);
  await assert.rejects(svc.resolveReactionTarget('pb_missing', pool), (err: { statusCode?: number }) => err.statusCode === 404);
  ok('unknown or unfinished videos answer 404');

  /* ─── Through the routes ─────────────────────────────── */
  await pool.query("INSERT INTO users (id, email, password_hash, name) VALUES ('ru1', 'owner@example.test', 'x', 'Owner')");
  await pool.query("INSERT INTO organizations (id, name, slug, owner_id, stripe_customer_id) VALUES ('org', 'Acme Studio', 'acme', 'ru1', 'cus_secret')");
  await pool.query("UPDATE assets SET created_at = '2026-11-02 09:30:00', public_settings = JSON_SET(public_settings, '$.showComments', false) WHERE id = 'ra_off'");

  const app = Fastify();
  registerErrorHandler(app);
  await app.register(rateLimit, { global: false });
  await app.register(playbackRoutes);
  await app.register(commentRoutes);
  await app.ready();
  try {
    const playback = await app.inject({ method: 'GET', url: '/v1/playback/pb_off' });
    assert.equal(playback.statusCode, 200);
    const data = playback.json().data;
    assert.equal(data.publicSettings.showComments, false, 'the stored comments switch reaches the page');
    assert.deepEqual(data.organization, { name: 'Acme Studio' });
    assert.equal(data.createdAt, '2026-11-02T09:30:00.000Z');
    assert.ok(!playback.body.includes('cus_secret') && !playback.body.includes('owner@example.test'));
    const onPlayback = await app.inject({ method: 'GET', url: '/v1/playback/pb_on' });
    assert.equal(onPlayback.json().data.publicSettings.showComments, true);
    ok('the public playback answer names the organization and the upload date, nothing more');
    ok('the public playback answer carries the real comments switch');

    // Two simultaneous toggles through the route, for ten fresh viewers: both
    // answer 200 and the reaction ends where it started.
    for (let i = 0; i < 10; i++) {
      const session = `pair-${i}`;
      const pair = await Promise.all([0, 1].map(() => app.inject({
        method: 'POST', url: '/v1/playback/pb_on/reactions', payload: { emoji: 'mindblown', sessionId: session },
      })));
      assert.deepEqual(pair.map((res) => res.statusCode), [200, 200]);
      const after = await app.inject({ method: 'GET', url: `/v1/playback/pb_on/reactions?sessionId=${session}` });
      assert.deepEqual(after.json().data.userReactions, [], `pair ${i}`);
    }
    ok('two simultaneous toggles through the route leave the reaction off');

    // The same video through two spellings of its playback id, neither the
    // stored one: one lock, so the two toggles still cancel out.
    const caseRows = async (session: string, emoji: string) => {
      const [rows] = await pool.query<mysql.RowDataPacket[]>(
        "SELECT COUNT(*) AS n FROM reactions WHERE asset_id = 'ra_case' AND session_id = ? AND emoji = ?",
        [session, emoji],
      );
      return Number(rows[0].n);
    };
    for (let i = 0; i < 10; i++) {
      const session = `case-${i}`;
      const pair = await Promise.all(['pb_caserace', 'PB_CASERACE'].map((id) => app.inject({
        method: 'POST', url: `/v1/playback/${id}/reactions`, payload: { emoji: 'clap', sessionId: session },
      })));
      assert.deepEqual(pair.map((res) => res.statusCode), [200, 200]);
      assert.equal(await caseRows(session, 'clap'), 0, `pair ${i}`);
    }
    ok('two simultaneous toggles through differently cased playback ids leave the reaction off');

    // The table compares session ids without regard to case: so does the lock.
    for (let i = 0; i < 10; i++) {
      const pair = await Promise.all([`Viewer-Case-${i}`, `viewer-case-${i}`].map((session) => app.inject({
        method: 'POST', url: '/v1/playback/pb_CaseRace/reactions', payload: { emoji: 'fire', sessionId: session },
      })));
      assert.deepEqual(pair.map((res) => res.statusCode), [200, 200]);
      assert.equal(await caseRows(`viewer-case-${i}`, 'fire'), 0, `pair ${i}`);
    }
    ok('two simultaneous toggles through differently cased session ids leave the reaction off');

    const [stored] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT DISTINCT BINARY playback_id AS id FROM reactions WHERE asset_id = 'ra_case'",
    );
    assert.deepEqual(stored.map((row) => String(row.id)), [], 'every toggle pair cancelled out');

    for (const sessionId of ['', 'viewer 1', 'viewer1 ', 'vïewer1', 'x'.repeat(65)]) {
      const res = await app.inject({
        method: 'POST', url: '/v1/playback/pb_CaseRace/reactions', payload: { emoji: 'fire', sessionId },
      });
      assert.equal(res.statusCode, 400, JSON.stringify(sessionId));
      const read = await app.inject({ method: 'GET', url: `/v1/playback/pb_CaseRace/reactions?sessionId=${encodeURIComponent(sessionId)}` });
      assert.equal(read.statusCode, 400, JSON.stringify(sessionId));
    }
    const builtIn = await app.inject({
      method: 'POST', url: '/v1/playback/PB_CASERACE/reactions', payload: { emoji: 'fire', sessionId: 'k3Jd9sLm2Qw8Xz7Rt1Vb', active: true },
    });
    assert.equal(builtIn.statusCode, 200);
    assert.deepEqual(builtIn.json().data.userReactions, ['fire']);
    const [written] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT BINARY playback_id AS id FROM reactions WHERE asset_id = 'ra_case'",
    );
    assert.deepEqual(written.map((row) => String(row.id)), ['pb_CaseRace'], 'writes carry the stored playback id');
    ok('session ids outside [A-Za-z0-9_-]{1,64} are refused, the built-in format is accepted');

    const refusedPost = await app.inject({
      method: 'POST', url: '/v1/playback/pb_off/reactions', payload: { emoji: 'heart', sessionId: 'viewer9' },
    });
    assert.equal(refusedPost.statusCode, 403);
    assert.equal(refusedPost.json().code, 'interactions_disabled');
    const refusedGet = await app.inject({ method: 'GET', url: '/v1/playback/pb_off/reactions?sessionId=viewer9' });
    assert.equal(refusedGet.statusCode, 403);
    ok('the reaction routes answer 403 interactions_disabled when comments are off');

    const added = await app.inject({
      method: 'POST', url: '/v1/playback/pb_on/reactions', payload: { emoji: 'sad', sessionId: 'viewer9', active: true },
    });
    assert.equal(added.statusCode, 200);
    assert.deepEqual(added.json().data.userReactions, ['sad']);
    ok('a reaction can be set to an explicit state through the route');

    let limited = 0;
    for (let i = 0; i < 61; i++) {
      const res = await app.inject({
        method: 'POST', url: '/v1/playback/pb_on/reactions', payload: { emoji: 'laugh', sessionId: 'viewer10' },
      });
      if (res.statusCode === 429) limited++;
    }
    assert.ok(limited >= 1, 'the reaction bucket caps writes per IP and video');
    const otherVideo = await app.inject({
      method: 'POST', url: '/v1/playback/pb_off/reactions', payload: { emoji: 'laugh', sessionId: 'viewer10' },
    });
    assert.notEqual(otherVideo.statusCode, 429);
    ok('reaction writes have their own budget per IP and video');
  } finally {
    await app.close();
  }

  console.log(`\n${passed} reaction checks passed`);
} finally {
  await pool.end();
  await appPool.end();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
}
