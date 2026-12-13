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
      ('ra_new', 'org', 'processing', 'Pending', 'pb_new', NULL)`,
  );

  const target = await svc.resolveReactionTarget('pb_on', pool);
  assert.deepEqual(target, { assetId: 'ra_on', playbackId: 'pb_on' });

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

  // Concurrent toggles: whatever the interleaving, at most one row and the
  // viewer's selection matches the count.
  for (let round = 0; round < 5; round++) {
    await Promise.all(Array.from({ length: 6 }, () => svc.setReaction(target, 'viewer3', 'heart', undefined, pool)));
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM reactions WHERE playback_id = 'pb_on' AND session_id = 'viewer3' AND emoji = 'heart'",
    );
    const n = Number(rows[0].n);
    assert.ok(n <= 1, `round ${round}: ${n} rows`);
    state = await svc.getReactionState('pb_on', 'viewer3', pool);
    assert.equal(state.userReactions.includes('heart'), n === 1);
  }
  ok('concurrent toggles keep at most one row per viewer and emoji');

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
    assert.deepEqual(data.organization, { name: 'Acme Studio' });
    assert.equal(data.createdAt, '2026-11-02T09:30:00.000Z');
    assert.ok(!playback.body.includes('cus_secret') && !playback.body.includes('owner@example.test'));
    ok('the public playback answer names the organization and the upload date, nothing more');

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
