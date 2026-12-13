#!/usr/bin/env node
/**
 * 0012_oauth against a real MySQL or MariaDB (after npm run build -w @hovod/db):
 * upgrade from the previous release with data in place, re-run, resume after a
 * boot that stopped part-way, foreign-key cascades, and the daily OAuth cleanup.
 * Uses a new temporary database and drops it in finally.
 *
 * HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql node packages/db/scripts/test-migration-0012.mjs
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { MIGRATIONS_DIR, runMigrations, listMigrationFiles, purgeOAuthState } = await import(path.join(PKG_ROOT, 'dist', 'index.js'));
const MIGRATION = '0012_oauth.sql';
const TABLES = ['mcp_activity', 'oauth_clients', 'oauth_codes', 'oauth_grant_orgs', 'oauth_grants', 'oauth_tokens'];

const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
if (!rootUrl) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping 0012 database checks');
  process.exit(0);
}

const quiet = { info() {}, warn() {} };
const database = `hovod_oauth_${randomUUID().replaceAll('-', '')}`;
const dbUrl = new URL(rootUrl);
dbUrl.pathname = `/${database}`;
const admin = await mysql.createConnection(rootUrl);
const previousRelease = await mkdtemp(path.join(os.tmpdir(), 'hovod-0012-'));
let pool;
let passed = 0;
const ok = (label) => { passed++; console.log(`  ok   ${label}`); };
const sha = (value) => createHash('sha256').update(value).digest('hex');
const DAY = 86_400_000;
const ago = (ms) => new Date(Date.now() - ms);

async function oauthTables() {
  const [rows] = await pool.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND (TABLE_NAME LIKE 'oauth\\_%' OR TABLE_NAME = 'mcp_activity') ORDER BY TABLE_NAME",
  );
  return rows.map((r) => r.name).sort();
}
async function count(sql, params = []) {
  const [[row]] = await pool.query(sql, params);
  return Number(Object.values(row)[0]);
}

try {
  await admin.query(`CREATE DATABASE \`${database}\``);
  pool = mysql.createPool({ uri: dbUrl.toString(), connectionLimit: 3, timezone: 'Z' });
  await pool.query("SET time_zone = '+00:00'");

  /* ─── Upgrade from the previous release ─────────────── */
  await cp(MIGRATIONS_DIR, previousRelease, { recursive: true });
  for (const file of await readdir(previousRelease)) {
    if (file >= '0012') await rm(path.join(previousRelease, file));
  }
  const earlier = await listMigrationFiles(previousRelease);
  assert.deepEqual((await runMigrations(pool, { migrationsDir: previousRelease, logger: quiet })).applied, earlier);
  assert.deepEqual(await oauthTables(), []);
  ok(`previous release installed (${earlier.length} migrations, no OAuth tables)`);

  await pool.query("INSERT INTO users (id, email, password_hash, name, token_version) VALUES ('u1', 'a@example.test', 'x', 'A', 3), ('u2', 'b@example.test', 'x', 'B', 0)");
  await pool.query("INSERT INTO organizations (id, name, slug, owner_id) VALUES ('o1', 'Acme', 'acme', 'u1'), ('o2', 'Studio', 'studio', 'u2')");
  await pool.query("INSERT INTO org_members (id, org_id, user_id, role) VALUES ('m1', 'o1', 'u1', 'owner'), ('m2', 'o2', 'u2', 'owner'), ('m3', 'o2', 'u1', 'member')");

  const upgrade = await runMigrations(pool, { logger: quiet });
  // 0012 and anything newer, in order (later releases add migrations after it).
  assert.deepEqual(upgrade.applied, (await listMigrationFiles(MIGRATIONS_DIR)).filter((f) => f >= '0012'));
  assert.equal(upgrade.applied[0], MIGRATION);
  assert.deepEqual(await oauthTables(), TABLES);
  assert.equal(await count('SELECT COUNT(*) FROM users'), 2, 'existing rows untouched');
  ok('upgrade applies 0012 (then any newer migration) on top of existing data');

  assert.deepEqual((await runMigrations(pool, { logger: quiet })).applied, []);
  ok('second boot is a no-op');

  /* ─── Resume after a boot that stopped part-way ─────── */
  await pool.query('DROP TABLE mcp_activity');
  await pool.query('DELETE FROM schema_migrations WHERE name = ?', [MIGRATION]);
  const resumed = await runMigrations(pool, { logger: quiet });
  assert.deepEqual(resumed.applied, [MIGRATION]);
  assert.deepEqual(await oauthTables(), TABLES);
  ok('a partly applied 0012 completes on the next boot');

  /* ─── Cascades ──────────────────────────────────────── */
  const client = (id, clientId, kind, createdAt, lastUsedAt = null) => pool.query(
    'INSERT INTO oauth_clients (id, client_id, client_id_hash, kind, name, redirect_uris, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, clientId, sha(clientId), kind, clientId, JSON.stringify(['https://x.test/cb']), createdAt, lastUsedAt],
  );
  await client('c1', 'hvd_dcr_used', 'dcr', ago(2 * DAY));
  await client('c2', 'hvd_dcr_unused_old', 'dcr', ago(2 * DAY));
  await client('c3', 'hvd_dcr_unused_new', 'dcr', ago(3_600_000));
  await client('c4', 'https://old.example.test/client.json', 'cimd', ago(40 * DAY), ago(40 * DAY));
  await assert.rejects(client('c5', 'hvd_dcr_used', 'dcr', new Date()), /Duplicate/i, 'client ids are unique');

  await pool.query(
    `INSERT INTO oauth_grants (id, user_id, client_pk, access, active_org_id, token_version, revoked_at) VALUES
      ('g1', 'u1', 'c1', 'write', 'o1', 3, NULL),
      ('g2', 'u2', 'c1', 'read', 'o2', 0, NULL),
      ('g3', 'u1', 'c4', 'read', 'o1', 2, NULL),
      ('g4', 'u2', 'c4', 'read', 'o2', 0, ?)`,
    [ago(31 * DAY)],
  );
  await assert.rejects(
    pool.query("INSERT INTO oauth_grants (id, user_id, client_pk, access, active_org_id, token_version) VALUES ('g5', 'u1', 'c1', 'read', 'o1', 3)"),
    /Duplicate/i,
    'one connection per user and client',
  );
  await pool.query("INSERT INTO oauth_grant_orgs (grant_id, org_id, member_id) VALUES ('g1', 'o1', 'm1'), ('g1', 'o2', 'm3'), ('g2', 'o2', 'm2'), ('g3', 'o1', 'm1')");
  await assert.rejects(
    pool.query("INSERT INTO oauth_grant_orgs (grant_id, org_id, member_id) VALUES ('g2', 'o1', 'nope')"),
    /foreign key/i,
    'a grant organization needs a real membership',
  );
  await pool.query('DELETE FROM org_members WHERE id = ?', ['m3']);
  assert.equal(await count("SELECT COUNT(*) FROM oauth_grant_orgs WHERE grant_id = 'g1'"), 1);
  ok('removing a member removes the organization from their connections');

  const token = (id, grant, kind, family, expiresAt, extra = {}) => pool.query(
    'INSERT INTO oauth_tokens (id, grant_id, kind, token_hash, family_id, expires_at, rotated_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, grant, kind, sha(id), family, expiresAt, extra.rotatedAt ?? null, extra.revokedAt ?? null],
  );
  await token('t-live-access', 'g1', 'access', 'f1', new Date(Date.now() + 3_600_000));
  await token('t-live-refresh', 'g1', 'refresh', 'f1', new Date(Date.now() + 80 * DAY));
  await token('t-expired-access', 'g1', 'access', 'f1', ago(2 * DAY));
  await token('t-revoked-old', 'g1', 'refresh', 'f0', new Date(Date.now() + 80 * DAY), { revokedAt: ago(2 * DAY) });
  await token('t-rotated-old', 'g1', 'refresh', 'f1', new Date(Date.now() + 80 * DAY), { rotatedAt: ago(15 * DAY) });
  await token('t-rotated-recent', 'g1', 'refresh', 'f1', new Date(Date.now() + 80 * DAY), { rotatedAt: ago(DAY) });
  await token('t-g2', 'g2', 'refresh', 'f2', new Date(Date.now() + 80 * DAY));
  await pool.query(
    `INSERT INTO oauth_codes (code_hash, grant_id, client_pk, redirect_uri, code_challenge, resource, scope, expires_at) VALUES
      (?, 'g1', 'c1', 'https://x.test/cb', 'c', 'https://app.test/mcp', '', ?),
      (?, 'g1', 'c1', 'https://x.test/cb', 'c', 'https://app.test/mcp', '', ?)`,
    [sha('old-code'), ago(2 * DAY), sha('new-code'), new Date(Date.now() + 60_000)],
  );
  await pool.query(
    "INSERT INTO mcp_activity (grant_id, org_id, tool, outcome, created_at) VALUES ('g1', 'o1', 'delete_video', 'success', ?), ('g1', 'o1', 'update_video', 'success', ?)",
    [ago(31 * DAY), ago(DAY)],
  );

  /* ─── Daily cleanup ─────────────────────────────────── */
  const summary = await purgeOAuthState(pool);
  assert.equal(summary.codes, 1, 'expired code');
  assert.deepEqual(
    (await pool.query('SELECT id FROM oauth_tokens ORDER BY id'))[0].map((r) => r.id),
    ['t-g2', 't-live-access', 't-live-refresh', 't-rotated-recent'],
    'expired, long-revoked and long-rotated tokens purged',
  );
  assert.equal(summary.endedGrants, 1, 'g3 (stale token_version) ended');
  assert.notEqual((await pool.query("SELECT revoked_at FROM oauth_grants WHERE id = 'g3'"))[0][0].revoked_at, null);
  assert.equal(summary.deletedGrants, 1, 'g4 revoked over 30 days ago deleted');
  assert.deepEqual(
    (await pool.query('SELECT id FROM oauth_clients ORDER BY id'))[0].map((r) => r.id),
    ['c1', 'c3', 'c4'],
    'unused registration older than 24 h purged; used, recent and still-connected clients kept',
  );
  assert.equal(summary.activity, 1, 'activity kept 30 days');
  ok('daily cleanup: codes, tokens, ended connections, registrations, activity');

  // A connection whose last organization went is ended, and its tokens with it.
  await pool.query("DELETE FROM oauth_grant_orgs WHERE grant_id = 'g2'");
  await purgeOAuthState(pool);
  assert.notEqual((await pool.query("SELECT revoked_at FROM oauth_grants WHERE id = 'g2'"))[0][0].revoked_at, null);
  assert.notEqual((await pool.query("SELECT revoked_at FROM oauth_tokens WHERE id = 't-g2'"))[0][0].revoked_at, null);
  ok('a connection left without organizations is ended with its tokens');

  await pool.query("UPDATE organizations SET owner_id = 'u2' WHERE id = 'o1'");
  await pool.query("DELETE FROM users WHERE id = 'u1'");
  assert.equal(await count("SELECT COUNT(*) FROM oauth_grants WHERE user_id = 'u1'"), 0);
  assert.equal(await count("SELECT COUNT(*) FROM oauth_tokens WHERE grant_id = 'g1'"), 0);
  assert.equal(await count("SELECT COUNT(*) FROM mcp_activity WHERE grant_id = 'g1'"), 0);
  ok('deleting a user removes their connections, tokens and activity');

  console.log(`\n${passed} checks passed`);
} finally {
  await pool?.end();
  await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await admin.end();
  await rm(previousRelease, { recursive: true, force: true });
}
