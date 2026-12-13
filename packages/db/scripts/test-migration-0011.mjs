#!/usr/bin/env node
/**
 * Reaction uniqueness against a real MySQL or MariaDB (after npm run build -w @hovod/db).
 * Uses a new temporary database and drops it in finally.
 *
 * HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql node packages/db/scripts/test-migration-0011.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { MIGRATIONS_DIR, runMigrations, listMigrationFiles } = await import(path.join(PKG_ROOT, 'dist', 'index.js'));
const MIGRATION = '0011_reaction_unique.sql';

const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
if (!rootUrl) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping 0011 database checks');
  process.exit(0);
}

const quiet = { info() {}, warn() {} };
const database = `hovod_reactions_${randomUUID().replaceAll('-', '')}`;
const dbUrl = new URL(rootUrl);
dbUrl.pathname = `/${database}`;
const admin = await mysql.createConnection(rootUrl);
const beforeDir = await mkdtemp(path.join(os.tmpdir(), 'hovod-0011-'));
let pool;
let passed = 0;
const ok = (label) => { passed++; console.log(`  ok   ${label}`); };

try {
  await admin.query(`CREATE DATABASE \`${database}\``);
  pool = mysql.createPool({ uri: dbUrl.toString(), connectionLimit: 3, dateStrings: true });
  await cp(MIGRATIONS_DIR, beforeDir, { recursive: true });
  for (const file of await readdir(beforeDir)) {
    if (file >= '0011') await rm(path.join(beforeDir, file));
  }
  await runMigrations(pool, { migrationsDir: beforeDir, logger: quiet });
  ok('upgrade fixture runs all migrations before 0011');

  await pool.query("INSERT INTO assets (id, org_id, title, playback_id) VALUES ('a1', 'org', 'A', 'pb1')");
  const rows = [
    // Same viewer, same emoji, three times: the earliest survives.
    ['r3', 'heart', 'v1', '2026-01-01 10:00:02'],
    ['r1', 'heart', 'v1', '2026-01-01 10:00:00'],
    ['r2', 'heart', 'v1', '2026-01-01 10:00:01'],
    // Equal timestamps: the smallest id survives.
    ['r5', 'fire', 'v1', '2026-01-01 10:00:00'],
    ['r4', 'fire', 'v1', '2026-01-01 10:00:00'],
    // Distinct viewers and emojis are kept.
    ['r6', 'heart', 'v2', '2026-01-01 10:00:00'],
    ['r7', 'clap', 'v1', '2026-01-01 10:00:00'],
  ];
  for (const [id, emoji, session, at] of rows) {
    await pool.query(
      "INSERT INTO reactions (id, asset_id, playback_id, emoji, session_id, created_at) VALUES (?, 'a1', 'pb1', ?, ?, ?)",
      [id, emoji, session, at],
    );
  }

  const result = await runMigrations(pool, { logger: quiet });
  assert.deepEqual(result.applied, (await listMigrationFiles(MIGRATIONS_DIR)).filter((file) => file >= MIGRATION));
  ok('0011 is recorded by the versioned runner');

  const [left] = await pool.query('SELECT id FROM reactions ORDER BY id');
  assert.deepEqual(left.map((r) => r.id), ['r1', 'r4', 'r6', 'r7']);
  ok('duplicates folded into the earliest reaction, others kept');

  const [ignored] = await pool.query(
    "INSERT IGNORE INTO reactions (id, asset_id, playback_id, emoji, session_id) VALUES ('r8', 'a1', 'pb1', 'heart', 'v1')",
  );
  assert.equal(ignored.affectedRows, 0);
  await assert.rejects(
    pool.query("INSERT INTO reactions (id, asset_id, playback_id, emoji, session_id) VALUES ('r9', 'a1', 'pb1', 'heart', 'v1')"),
    (err) => err.code === 'ER_DUP_ENTRY',
  );
  ok('the unique index refuses a second identical reaction');

  // A boot that stopped after the ALTER but before recording the file re-runs it safely.
  await pool.query('DELETE FROM schema_migrations WHERE name = ?', [MIGRATION]);
  assert.deepEqual((await runMigrations(pool, { logger: quiet })).applied, [MIGRATION]);
  const [indexes] = await pool.query(
    "SELECT COUNT(DISTINCT INDEX_NAME) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reactions' AND INDEX_NAME = 'uq_reactions_playback_session_emoji'",
  );
  assert.equal(Number(indexes[0].n), 1);
  ok('re-running 0011 keeps a single unique index');

  console.log(`\n${passed} reaction uniqueness checks passed`);
} finally {
  if (pool) await pool.end();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
  await rm(beforeDir, { recursive: true, force: true });
}
