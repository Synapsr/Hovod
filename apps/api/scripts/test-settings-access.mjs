#!/usr/bin/env node
/**
 * Who may change an organization's branding, logo and AI defaults: owners and
 * admins, and API keys created by one of them.
 * Run after the db/API builds: node --test apps/api/scripts/test-settings-access.mjs
 * Set HOVOD_TEST_DATABASE_URL (a server URL whose user may CREATE DATABASE); the
 * test uses a new database and drops it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { createDb, runMigrations } from '@hovod/db';
import { canManageSettings } from '../dist/services/settings-access.js';

test('owners and admins may, members and outsiders may not; API keys follow their creator', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async () => {
  const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
  const database = `hovod_settings_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  const admin = await mysql.createConnection(rootUrl);
  await admin.query(`CREATE DATABASE \`${database}\``);
  const { db, pool } = createDb(url.toString(), { connectionLimit: 2 });
  try {
    await runMigrations(pool, { logger: { info() {}, warn() {} } });
    await pool.query(
      `INSERT INTO users (id, email, password_hash, name) VALUES
        ('owner', 'owner@example.test', 'x', 'Owner'), ('admin', 'admin@example.test', 'x', 'Admin'),
        ('member', 'member@example.test', 'x', 'Member'), ('other', 'other@example.test', 'x', 'Other')`,
    );
    await pool.query(
      `INSERT INTO organizations (id, name, slug, owner_id) VALUES ('orgA', 'A', 'a', 'owner'), ('orgB', 'B', 'b', 'other')`,
    );
    await pool.query(
      `INSERT INTO org_members (id, org_id, user_id, role) VALUES
        ('m1', 'orgA', 'owner', 'owner'), ('m2', 'orgA', 'admin', 'admin'), ('m3', 'orgA', 'member', 'member'),
        ('m4', 'orgB', 'other', 'owner'), ('m5', 'orgB', 'member', 'admin')`,
    );
    await pool.query(
      `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, created_by) VALUES
        ('kOwner', 'orgA', 'owner key', 'h1', 'mk_1', 'owner'), ('kAdmin', 'orgA', 'admin key', 'h2', 'mk_2', 'admin'),
        ('kMember', 'orgA', 'member key', 'h3', 'mk_3', 'member'), ('kLegacy', 'orgA', 'no creator', 'h4', 'mk_4', NULL),
        ('kOther', 'orgB', 'other org', 'h5', 'mk_5', 'other')`,
    );

    const can = (actor) => canManageSettings(db, actor);
    assert.equal(await can({ orgId: 'orgA', userId: 'owner' }), true, 'owner');
    assert.equal(await can({ orgId: 'orgA', userId: 'admin' }), true, 'admin');
    assert.equal(await can({ orgId: 'orgA', userId: 'member' }), false, 'member');
    assert.equal(await can({ orgId: 'orgA', userId: 'other' }), false, 'not a member of this org');
    assert.equal(await can({ orgId: 'orgB', userId: 'member' }), true, 'the role is read per organization');
    assert.equal(await can({ orgId: null, userId: 'owner' }), false, 'no organization');
    assert.equal(await can({ orgId: 'orgA' }), false, 'no user and no key');

    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kOwner' }), true, 'key created by the owner');
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kAdmin' }), true, 'key created by an admin');
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kMember' }), false, 'key created by a member');
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kLegacy' }), false, 'key without a known creator');
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kOther' }), false, 'key of another organization');

    // The creator's role now counts, not the one they had when creating the key.
    await pool.query(`UPDATE org_members SET role = 'member' WHERE id = 'm2'`);
    assert.equal(await can({ orgId: 'orgA', userId: 'admin' }), false, 'demoted admin');
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kAdmin' }), false, 'key of a demoted admin');
    await pool.query(`UPDATE org_members SET role = 'admin' WHERE id = 'm3'`);
    assert.equal(await can({ orgId: 'orgA', apiKeyId: 'kMember' }), true, 'key of a promoted member');
  } finally {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
});
