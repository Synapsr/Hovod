#!/usr/bin/env node
/**
 * 0013_mcp_confirmations against a real MySQL or MariaDB (after npm run build -w @hovod/db):
 * fresh install, upgrade from the previous release with data in place, re-run,
 * resume after a boot that stopped part-way, single-use claims (first wins,
 * case-sensitive ids, concurrent claims, errors surface) and the daily purge.
 * Uses new temporary databases and drops them in finally.
 *
 * HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql node packages/db/scripts/test-migration-0013.mjs
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  MIGRATIONS_DIR, MIGRATIONS_TABLE, runMigrations, listMigrationFiles, createDb, claimMcpConfirmation, purgeMcpConfirmations,
} = await import(path.join(PKG_ROOT, 'dist', 'index.js'));
const MIGRATION = '0013_mcp_confirmations.sql';

const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
if (!rootUrl) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping 0013 database checks');
  process.exit(0);
}

const quiet = { info() {}, warn() {} };
const suffix = randomUUID().replaceAll('-', '');
const databases = { upgrade: `hovod_confirm_up_${suffix}`, fresh: `hovod_confirm_new_${suffix}` };
const urlOf = (database) => {
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  return url.toString();
};
const admin = await mysql.createConnection(rootUrl);
const previousRelease = await mkdtemp(path.join(os.tmpdir(), 'hovod-0013-'));
const pools = [];
let passed = 0;
const ok = (label) => { passed++; console.log(`  ok   ${label}`); };
const HOUR = 3_600_000;

/** The pool the API and the worker use: pinned to UTC. */
function open(database, connectionLimit = 5) {
  const { pool } = createDb(urlOf(database), { connectionLimit });
  pools.push(pool);
  return pool;
}
async function hasTable(pool) {
  const [rows] = await pool.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mcp_confirmations'");
  return Number(rows[0].n) === 1;
}
async function columns(pool) {
  const [rows] = await pool.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation, COLUMN_KEY AS ckey
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mcp_confirmations' ORDER BY ORDINAL_POSITION`,
  );
  return rows;
}

try {
  for (const database of Object.values(databases)) await admin.query(`CREATE DATABASE \`${database}\``);

  /* ─── Fresh install ─────────────────────────────────── */
  const fresh = open(databases.fresh);
  const all = await listMigrationFiles(MIGRATIONS_DIR);
  assert.ok(all.includes(MIGRATION));
  assert.deepEqual((await runMigrations(fresh, { logger: quiet })).applied, all);
  const cols = await columns(fresh);
  assert.deepEqual(cols.map((c) => c.name), ['id', 'expires_at', 'used_at']);
  const id = cols[0];
  assert.equal(id.type.toLowerCase(), 'varchar(32)'); assert.equal(id.charset, 'ascii'); assert.equal(id.collation, 'ascii_bin');
  assert.equal(id.ckey, 'PRI'); assert.equal(id.nullable, 'NO');
  assert.ok(cols.slice(1).every((c) => c.type.toLowerCase() === 'timestamp' && c.nullable === 'NO'));
  const [indexes] = await fresh.query("SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mcp_confirmations' ORDER BY INDEX_NAME");
  assert.deepEqual(indexes.map((r) => r.name).sort(), ['PRIMARY', 'idx_mcp_confirmations_expires_at'].sort());
  ok(`fresh install applies all ${all.length} migrations: mcp_confirmations (ascii_bin primary key, two timestamps, expiry index)`);

  /* ─── Upgrade from the previous release ─────────────── */
  const upgrade = open(databases.upgrade);
  await cp(MIGRATIONS_DIR, previousRelease, { recursive: true });
  for (const file of await readdir(previousRelease)) {
    if (file >= '0013') await rm(path.join(previousRelease, file));
  }
  const earlier = await listMigrationFiles(previousRelease);
  assert.deepEqual((await runMigrations(upgrade, { migrationsDir: previousRelease, logger: quiet })).applied, earlier);
  assert.equal(await hasTable(upgrade), false);
  await assert.rejects(claimMcpConfirmation(upgrade, 't:before-the-upgrade', new Date(Date.now() + 300_000)), (err) => err.code === 'ER_NO_SUCH_TABLE');
  ok(`previous release installed (${earlier.length} migrations); without the table a claim throws instead of answering`);

  await upgrade.query("INSERT INTO users (id, email, password_hash, name) VALUES ('u1', 'a@example.test', 'x', 'A')");
  await upgrade.query("INSERT INTO organizations (id, name, slug, owner_id) VALUES ('o1', 'Acme', 'acme', 'u1')");
  const result = await runMigrations(upgrade, { logger: quiet });
  assert.deepEqual(result.applied, all.filter((f) => f >= '0013'), 'only 0013 and anything newer');
  assert.equal(result.applied[0], MIGRATION);
  assert.equal(await hasTable(upgrade), true);
  const [[{ n: users }]] = await upgrade.query('SELECT COUNT(*) AS n FROM users');
  assert.equal(Number(users), 1, 'existing rows untouched');
  assert.deepEqual(await columns(upgrade), cols, 'upgrade and fresh install give the same table');
  ok('upgrade applies 0013 on top of existing data, same table as a fresh install');

  assert.deepEqual((await runMigrations(upgrade, { logger: quiet })).applied, []);
  ok('second boot is a no-op');

  // A boot that created the table but stopped before recording the file finishes it.
  await upgrade.query(`DELETE FROM \`${MIGRATIONS_TABLE}\` WHERE name = ?`, [MIGRATION]);
  assert.deepEqual((await runMigrations(upgrade, { logger: quiet })).applied, [MIGRATION]);
  ok('a boot that stopped after creating the table completes 0013 on the next start');

  /* ─── Single-use claims ─────────────────────────────── */
  const soon = new Date(Date.now() + 300_000);
  assert.equal(await claimMcpConfirmation(upgrade, 't:AAAAAAAAAAAAAAAAAAAAAA', soon), true);
  assert.equal(await claimMcpConfirmation(upgrade, 't:AAAAAAAAAAAAAAAAAAAAAA', soon), false);
  assert.equal(await claimMcpConfirmation(upgrade, 'e:AAAAAAAAAAAAAAAAAAAAAA', soon), true, 'a token and a request state are separate');
  assert.equal(await claimMcpConfirmation(upgrade, 't:aAAAAAAAAAAAAAAAAAAAAA', soon), true, 'ids differing in case are different nonces');
  await assert.rejects(claimMcpConfirmation(upgrade, `t:${'A'.repeat(31)}`, soon), RangeError);
  const [[stored]] = await upgrade.query("SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), expires_at) AS left_sec, TIMESTAMPDIFF(SECOND, used_at, UTC_TIMESTAMP()) AS age FROM mcp_confirmations WHERE id = 't:AAAAAAAAAAAAAAAAAAAAAA'");
  assert.ok(Math.abs(Number(stored.left_sec) - 300) <= 5, `expiry stored in UTC (${stored.left_sec} s left)`);
  assert.ok(Number(stored.age) <= 5);
  ok('first claim wins, a repeat answers false, ids are case-sensitive, expiry stored in UTC');

  const racers = [open(databases.upgrade, 3), open(databases.upgrade, 3)];
  const outcomes = await Promise.all(Array.from({ length: 12 }, (_, i) => claimMcpConfirmation(racers[i % 2], 't:RaceRaceRaceRaceRace00', soon)));
  assert.equal(outcomes.filter(Boolean).length, 1);
  ok('12 concurrent claims of one nonce from two pools: exactly one wins');

  /* ─── Daily purge ───────────────────────────────────── */
  const now = Date.now();
  const rows = [
    ['t:expired-three-hours', new Date(now - 3 * HOUR)],
    ['t:expired-two-hours', new Date(now - 2 * HOUR)],
    ['t:expired-ten-minutes', new Date(now - 600_000)],
  ];
  for (const [rowId, expiresAt] of rows) assert.equal(await claimMcpConfirmation(upgrade, rowId, expiresAt), true);
  const [[{ n: before }]] = await upgrade.query('SELECT COUNT(*) AS n FROM mcp_confirmations');
  assert.equal(await purgeMcpConfirmations(upgrade), 2);
  const [left] = await upgrade.query('SELECT id FROM mcp_confirmations ORDER BY id');
  assert.equal(left.length, Number(before) - 2);
  assert.ok(left.some((r) => r.id === 't:expired-ten-minutes'), 'kept for an hour after expiry');
  assert.ok(!left.some((r) => r.id.startsWith('t:expired-t') && r.id !== 't:expired-ten-minutes'));
  assert.equal(await claimMcpConfirmation(upgrade, 't:expired-ten-minutes', soon), false, 'still used until purged');
  assert.equal(await purgeMcpConfirmations(upgrade, new Date(now + 2 * HOUR)), Number(before) - 2, 'later, everything expired is gone');
  ok('daily purge removes confirmations expired for more than an hour, and only those');

  console.log(`\n${passed} checks passed (0013 on ${(await admin.query('SELECT VERSION() AS v'))[0][0].v})`);
} finally {
  for (const pool of pools) await pool.end().catch(() => {});
  for (const database of Object.values(databases)) await admin.query(`DROP DATABASE IF EXISTS \`${database}\``).catch(() => {});
  await admin.end();
  await rm(previousRelease, { recursive: true, force: true });
}
