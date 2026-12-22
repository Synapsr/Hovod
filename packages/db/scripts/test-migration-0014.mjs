#!/usr/bin/env node
/**
 * 0014_encoding against a real MySQL or MariaDB (after npm run build -w @hovod/db):
 * fresh install, upgrade with renditions in place, re-run, and resume after a
 * boot that stopped after any of its steps.
 * Uses new temporary databases and drops them in finally.
 *
 * HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql node packages/db/scripts/test-migration-0014.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { MIGRATIONS_DIR, MIGRATIONS_TABLE, runMigrations, listMigrationFiles, createDb } = await import(path.join(PKG_ROOT, 'dist', 'index.js'));
const MIGRATION = '0014_encoding.sql';

const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
if (!rootUrl) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping 0014 database checks');
  process.exit(0);
}

const quiet = { info() {}, warn() {} };
const suffix = randomUUID().replaceAll('-', '');
const databases = { upgrade: `hovod_encoding_up_${suffix}`, fresh: `hovod_encoding_new_${suffix}` };
const urlOf = (database) => {
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  return url.toString();
};
const admin = await mysql.createConnection(rootUrl);
const previousRelease = await mkdtemp(path.join(os.tmpdir(), 'hovod-0014-'));
const pools = [];
let passed = 0;
const ok = (label) => { passed++; console.log(`  ok   ${label}`); };

function open(database) {
  const { pool } = createDb(urlOf(database), { connectionLimit: 3 });
  pools.push(pool);
  return pool;
}

/** Columns and unique indexes of the two tables, as the application needs them. */
async function shape(pool) {
  const [columns] = await pool.query(
    `SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS name, LOWER(COLUMN_TYPE) AS type, IS_NULLABLE AS nullable
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND ((TABLE_NAME = 'renditions' AND COLUMN_NAME = 'encoder') OR (TABLE_NAME = 'jobs' AND COLUMN_NAME = 'progress'))
      ORDER BY name`,
  );
  const [indexes] = await pool.query(
    `SELECT INDEX_NAME AS name, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'renditions' AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY'
      GROUP BY INDEX_NAME`,
  );
  return {
    columns: columns.map((c) => `${c.name} ${c.type.startsWith('tinyint') ? c.type.replace(/\(\d+\)/, '') : c.type} ${c.nullable}`),
    unique: indexes.map((i) => `${i.name}(${i.cols})`),
  };
}
const EXPECTED = {
  columns: ['jobs.progress tinyint unsigned YES', 'renditions.encoder varchar(32) YES'],
  unique: ['uq_renditions_asset_quality_codec(asset_id,quality,codec)'],
};
const addRendition = (pool, id, quality, codec) => pool.query(
  "INSERT INTO renditions (id, asset_id, quality, width, height, bitrate_kbps, codec, playlist_path) VALUES (?, 'a1', ?, 640, 360, 1000, ?, 'x')",
  [id, quality, codec],
);

try {
  for (const database of Object.values(databases)) await admin.query(`CREATE DATABASE \`${database}\``);

  const fresh = open(databases.fresh);
  const all = await listMigrationFiles(MIGRATIONS_DIR);
  assert.deepEqual((await runMigrations(fresh, { logger: quiet })).applied, all);
  assert.deepEqual(await shape(fresh), EXPECTED);
  ok(`fresh install applies all ${all.length} migrations`);

  const upgrade = open(databases.upgrade);
  await cp(MIGRATIONS_DIR, previousRelease, { recursive: true });
  for (const file of await readdir(previousRelease)) {
    if (file >= '0014') await rm(path.join(previousRelease, file));
  }
  await runMigrations(upgrade, { migrationsDir: previousRelease, logger: quiet });
  await upgrade.query("INSERT INTO users (id, email, password_hash, name) VALUES ('u1', 'a@example.test', 'x', 'A')");
  await upgrade.query("INSERT INTO organizations (id, name, slug, owner_id) VALUES ('o1', 'Acme', 'acme', 'u1')");
  await upgrade.query("INSERT INTO assets (id, org_id, title, playback_id, status) VALUES ('a1', 'o1', 'Clip', 'p1', 'ready')");
  await addRendition(upgrade, 'r1', '360p', 'h264');
  await addRendition(upgrade, 'r2', '720p', 'h264');
  await assert.rejects(addRendition(upgrade, 'r3', '720p', 'av1'), (err) => err.code === 'ER_DUP_ENTRY');

  assert.equal((await runMigrations(upgrade, { logger: quiet })).applied[0], MIGRATION);
  assert.deepEqual(await shape(upgrade), EXPECTED);
  const [kept] = await upgrade.query('SELECT id, codec, encoder FROM renditions ORDER BY id');
  assert.deepEqual(kept.map((r) => [r.id, r.codec, r.encoder]), [['r1', 'h264', null], ['r2', 'h264', null]]);
  ok('upgrade keeps the renditions in place and ends with the same tables as a fresh install');

  await addRendition(upgrade, 'r3', '720p', 'av1');
  await assert.rejects(addRendition(upgrade, 'r4', '720p', 'av1'), (err) => err.code === 'ER_DUP_ENTRY');
  ok('a quality can now exist once per codec, and only once');

  await upgrade.query("DELETE FROM assets WHERE id = 'a1'");
  const [[{ n: left }]] = await upgrade.query('SELECT COUNT(*) AS n FROM renditions');
  assert.equal(Number(left), 0);
  ok('deleting a video still deletes its renditions');

  assert.deepEqual((await runMigrations(upgrade, { logger: quiet })).applied, []);
  ok('second boot is a no-op');

  // A boot can stop after any statement: each state left behind is completed.
  const forget = () => upgrade.query(`DELETE FROM \`${MIGRATIONS_TABLE}\` WHERE name = ?`, [MIGRATION]);
  const undo = [
    [],
    ['ALTER TABLE renditions ADD UNIQUE INDEX uq_renditions_asset_quality (asset_id, quality)'],
    ['ALTER TABLE renditions ADD UNIQUE INDEX uq_renditions_asset_quality (asset_id, quality)', 'ALTER TABLE renditions DROP INDEX uq_renditions_asset_quality_codec'],
    ['ALTER TABLE renditions ADD UNIQUE INDEX uq_renditions_asset_quality (asset_id, quality)', 'ALTER TABLE renditions DROP INDEX uq_renditions_asset_quality_codec', 'ALTER TABLE jobs DROP COLUMN progress'],
  ];
  for (const statements of undo) {
    await forget();
    for (const statement of statements) await upgrade.query(statement);
    assert.deepEqual((await runMigrations(upgrade, { logger: quiet })).applied, [MIGRATION]);
    assert.deepEqual(await shape(upgrade), EXPECTED);
  }
  ok('a boot stopped after any step completes the migration on the next start');

  console.log(`\n${passed} checks passed (0014 on ${(await admin.query('SELECT VERSION() AS v'))[0][0].v})`);
} finally {
  for (const pool of pools) await pool.end().catch(() => {});
  for (const database of Object.values(databases)) await admin.query(`DROP DATABASE IF EXISTS \`${database}\``).catch(() => {});
  await admin.end();
  await rm(previousRelease, { recursive: true, force: true });
}
