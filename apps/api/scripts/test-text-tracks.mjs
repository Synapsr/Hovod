#!/usr/bin/env node
/**
 * Transcript and chapters edited by hand: WebVTT output that keeps its cue
 * framing whatever is typed, versioned saves, the per-asset save lock, and
 * chapters recorded so the playback endpoint serves them after a reload.
 * Run after the db/API builds: node --test apps/api/scripts/test-text-tracks.mjs
 * Set HOVOD_TEST_DATABASE_URL (a server URL whose user may CREATE DATABASE) for
 * the MySQL/MariaDB checks; they use a new database and drop it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { AI_JOB_STATUS, AI_STEP_STATUS, createDb, runMigrations } from '@hovod/db';
import { withNamedLock } from '../dist/services/named-lock.js';
import { generateVttFromSegments, sanitizeCueText } from '../dist/services/vtt.js';
import {
  TextTrackLockError,
  etagVersion,
  recordTextTrackPaths,
  versionMatches,
  withTextTrackLock,
} from '../dist/services/text-tracks.js';

test('a pooled session needs a confirmed unlock even when the write failed', async () => {
  for (const result of [1, null, 0, 'throw']) {
    const calls = [];
    const conn = {
      async query(sql) {
        if (sql.includes('GET_LOCK')) return [[{ locked: 1 }]];
        if (result === 'throw') throw new Error('unlock failed');
        return [[{ released: result }]];
      },
      release: () => calls.push('release'),
      destroy: () => calls.push('destroy'),
    };
    const pool = { getConnection: async () => conn };
    await assert.rejects(withNamedLock(pool, 'test', 0, new Error('busy'), async () => {
      throw new Error('write failed');
    }), /write failed/);
    assert.deepEqual(calls, [result === 1 ? 'release' : 'destroy']);
  }
});

/** Minimal WebVTT reader: the cues a player would see (timing line + text lines). */
function parseCues(vtt) {
  const blocks = vtt.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  assert.equal(blocks.shift(), 'WEBVTT');
  return blocks.map((block) => {
    const [timing, ...lines] = block.split('\n');
    assert.match(timing, /^\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}$/, `timing line: ${timing}`);
    for (const line of lines) assert.ok(!line.includes('-->'), `cue text holds an arrow: ${line}`);
    return { timing, text: lines.join('\n') };
  });
}

test('cue text cannot break the WebVTT framing', () => {
  const segments = [
    { start: 0, end: 2, text: 'First line\n\n\nafter blank lines' },
    { start: 2, end: 4, text: 'A --> B ---> C' },
    { start: 4, end: 6, text: 'Bell\u0007 and\u0000 nul\r\nwindows line' },
    { start: 6, end: 8, text: '  \n \t ' },
    { start: 8, end: 10, text: 'Last' },
  ];
  const cues = parseCues(generateVttFromSegments(segments));
  assert.deepEqual(cues.map((c) => c.text), [
    'First line\nafter blank lines',
    'A -> B -> C',
    'Bell and nul\nwindows line',
    'Last',
  ]);
});

test('cue times are well formed', () => {
  const cues = parseCues(generateVttFromSegments([
    { start: 1.9996, end: 3661.5, text: 'rounding' },
    { start: 5, end: 5, text: 'empty duration' },
  ]));
  assert.equal(cues[0].timing, '00:00:02.000 --> 01:01:01.500');
  assert.equal(cues[1].timing, '00:00:05.000 --> 00:00:05.001');
});

test('sanitizeCueText keeps ordinary text untouched', () => {
  assert.equal(sanitizeCueText('Hello, world — 3 > 2 & 1 < 2'), 'Hello, world — 3 > 2 & 1 < 2');
  assert.equal(sanitizeCueText('two\nlines'), 'two\nlines');
});

test('versions', () => {
  assert.equal(etagVersion('"abc123"'), 'abc123');
  assert.equal(etagVersion('W/"abc"'), 'abc');
  assert.equal(etagVersion(undefined), null);
  assert.equal(versionMatches(undefined, 'abc'), true, 'no version sent: no check');
  assert.equal(versionMatches('abc', 'abc'), true);
  assert.equal(versionMatches('abc', 'def'), false, 'changed since it was read');
  assert.equal(versionMatches(null, null), true, 'still no file');
  assert.equal(versionMatches(null, 'abc'), false, 'a file appeared since');
  assert.equal(versionMatches('abc', null), false, 'the file was removed since');
});

test('saved tracks and the save lock against a real database', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async (t) => {
  const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
  const database = `hovod_tracks_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  const admin = await mysql.createConnection(rootUrl);
  await admin.query(`CREATE DATABASE \`${database}\``);
  const { db, pool } = createDb(url.toString(), { connectionLimit: 4 });
  try {
    await runMigrations(pool, { logger: { info() {}, warn() {} } });
    await pool.query(`INSERT INTO users (id, email, password_hash, name) VALUES ('u1', 'u1@example.test', 'x', 'U')`);
    await pool.query(`INSERT INTO organizations (id, name, slug, owner_id) VALUES ('o1', 'One', 'one', 'u1')`);
    await pool.query(
      `INSERT INTO assets (id, org_id, status, title, playback_id) VALUES
        ('a-none', 'o1', 'ready', 'No AI', 'p1'),
        ('a-skip', 'o1', 'ready', 'Skipped AI', 'p2'),
        ('a-ai', 'o1', 'ready', 'AI run', 'p3')`,
    );

    /** What `GET /v1/playback/:id` reads: the newest run, hidden when skipped. */
    const servedRun = async (assetId) => {
      const [rows] = await pool.query(
        'SELECT * FROM ai_jobs WHERE asset_id = ? ORDER BY created_at DESC LIMIT 1',
        [assetId],
      );
      const run = rows[0];
      return run && run.status !== AI_JOB_STATUS.SKIPPED ? run : null;
    };

    await t.test('chapters of a video without an AI run are served after a reload', async () => {
      assert.equal(await servedRun('a-none'), null);
      await recordTextTrackPaths(db, 'a-none', { chaptersPath: 'playback/a-none/ai/chapters.json' });
      const run = await servedRun('a-none');
      assert.ok(run, 'a run is now served');
      assert.equal(run.status, AI_JOB_STATUS.COMPLETED);
      assert.equal(run.chapters_path, 'playback/a-none/ai/chapters.json');
      assert.equal(run.chapters_status, AI_STEP_STATUS.COMPLETED);
      assert.equal(run.transcript_path, null);
      assert.equal(run.transcription_status, AI_STEP_STATUS.SKIPPED);

      // Saving again reuses that run instead of piling up rows.
      await recordTextTrackPaths(db, 'a-none', { chaptersPath: 'playback/a-none/ai/chapters.json' });
      const [rows] = await pool.query('SELECT COUNT(*) AS n FROM ai_jobs WHERE asset_id = ?', ['a-none']);
      assert.equal(Number(rows[0].n), 1);
    });

    await t.test('a skipped AI run does not hide saved chapters', async () => {
      await pool.query(
        `INSERT INTO ai_jobs (id, asset_id, status, created_at) VALUES ('j-skip', 'a-skip', 'skipped', '2026-01-01 00:00:00')`,
      );
      assert.equal(await servedRun('a-skip'), null);
      await recordTextTrackPaths(db, 'a-skip', { chaptersPath: 'playback/a-skip/ai/chapters.json' });
      const run = await servedRun('a-skip');
      assert.ok(run);
      assert.notEqual(run.id, 'j-skip');
      assert.equal(run.chapters_path, 'playback/a-skip/ai/chapters.json');
    });

    await t.test('an AI run keeps its other tracks when chapters are saved', async () => {
      await pool.query(
        `INSERT INTO ai_jobs (id, asset_id, status, transcription_status, subtitles_status, chapters_status, transcript_path, subtitles_path)
         VALUES ('j-ai', 'a-ai', 'completed', 'completed', 'completed', 'skipped', 'playback/a-ai/ai/transcript.json', 'playback/a-ai/ai/subtitles.vtt')`,
      );
      await recordTextTrackPaths(db, 'a-ai', { chaptersPath: 'playback/a-ai/ai/chapters.json' });
      const run = await servedRun('a-ai');
      assert.equal(run.id, 'j-ai');
      assert.equal(run.chapters_path, 'playback/a-ai/ai/chapters.json');
      assert.equal(run.transcript_path, 'playback/a-ai/ai/transcript.json');
      assert.equal(run.subtitles_path, 'playback/a-ai/ai/subtitles.vtt');
    });

    /** A save as the routes run it: lock, then queries, all on the one connection the asset write holds. */
    const onOwnConnection = async (fn) => {
      const conn = await pool.getConnection();
      try {
        return await fn(Object.assign(drizzle(conn), { discard: () => assert.fail('unexpected unlock failure') }));
      } finally {
        conn.release();
      }
    };

    await t.test('saves of one asset never interleave', async () => {
      let inside = 0;
      let maxInside = 0;
      const save = () => onOwnConnection((connection) => withTextTrackLock(connection, 'a-ai', async () => {
        inside += 1;
        maxInside = Math.max(maxInside, inside);
        await new Promise((r) => setTimeout(r, 50));
        inside -= 1;
      }));
      await Promise.all([save(), save(), save()]);
      assert.equal(maxInside, 1);

      // Another asset is not blocked.
      const holder = await pool.getConnection();
      try {
        await holder.query('SELECT GET_LOCK(?, 1)', ['hovod_text_track_a-ai']);
        await onOwnConnection(async (connection) => {
          await assert.rejects(withTextTrackLock(connection, 'a-ai', async () => 'never', 0), TextTrackLockError);
          assert.equal(await withTextTrackLock(connection, 'a-none', async () => 'other asset', 0), 'other asset');
        });
        await holder.query('SELECT RELEASE_LOCK(?)', ['hovod_text_track_a-ai']);
      } finally {
        holder.release();
      }
      assert.equal(await onOwnConnection((connection) => withTextTrackLock(connection, 'a-ai', async () => 'free again', 0)), 'free again');
    });

    await t.test('a save needs no second connection from the pool', async () => {
      // A pool of one connection, already held by the save itself.
      const single = createDb(url.toString(), { connectionLimit: 1 });
      try {
        const conn = await single.pool.getConnection();
        try {
          const connection = Object.assign(drizzle(conn), { discard: () => assert.fail('unexpected unlock failure') });
          const saved = withTextTrackLock(connection, 'a-skip', async () => {
            await recordTextTrackPaths(connection, 'a-skip', { transcriptPath: 'playback/a-skip/ai/transcript.json' });
            return 'saved';
          });
          const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('the save waited for a second connection')), 5000).unref());
          assert.equal(await Promise.race([saved, timeout]), 'saved');
        } finally {
          conn.release();
        }
        const run = await servedRun('a-skip');
        assert.equal(run.transcript_path, 'playback/a-skip/ai/transcript.json');
      } finally {
        await single.pool.end();
      }
    });
  } finally {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
});
