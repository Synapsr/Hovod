#!/usr/bin/env node
/**
 * Comment moderation (`DELETE /v1/assets/:id/comments/:commentId`): who may
 * delete, and that a delete never reaches another asset's comments.
 * Run after the db/API builds: node --test apps/api/scripts/test-comment-moderation.mjs
 * Set HOVOD_TEST_DATABASE_URL (a server URL whose user may CREATE DATABASE) for
 * the MySQL/MariaDB checks; they use a new database and drop it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { ORG_ROLE, createDb, runMigrations } from '@hovod/db';
import { COMMENT_MODERATOR_ROLES, canModerateComments, deleteAssetComment } from '../dist/services/comment-moderation.js';

test('only owners and admins moderate', () => {
  assert.deepEqual([...COMMENT_MODERATOR_ROLES].sort(), [ORG_ROLE.ADMIN, ORG_ROLE.OWNER].sort());
  assert.ok(!COMMENT_MODERATOR_ROLES.includes(ORG_ROLE.MEMBER));
});

test('roles, API keys and asset scoping against a real database', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async (t) => {
  const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
  const database = `hovod_comments_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  const admin = await mysql.createConnection(rootUrl);
  await admin.query(`CREATE DATABASE \`${database}\``);
  const { db, pool } = createDb(url.toString(), { connectionLimit: 2 });
  try {
    await runMigrations(pool, { logger: { info() {}, warn() {} } });

    await pool.query(
      `INSERT INTO users (id, email, password_hash, name) VALUES
        ('owner', 'owner@example.test', 'x', 'Owner'),
        ('admin', 'admin@example.test', 'x', 'Admin'),
        ('member', 'member@example.test', 'x', 'Member'),
        ('outsider', 'outsider@example.test', 'x', 'Outsider')`,
    );
    await pool.query(
      `INSERT INTO organizations (id, name, slug, owner_id) VALUES
        ('org1', 'One', 'one', 'owner'),
        ('org2', 'Two', 'two', 'outsider')`,
    );
    await pool.query(
      `INSERT INTO org_members (id, org_id, user_id, role) VALUES
        ('m1', 'org1', 'owner', 'owner'),
        ('m2', 'org1', 'admin', 'admin'),
        ('m3', 'org1', 'member', 'member'),
        ('m4', 'org2', 'outsider', 'owner')`,
    );
    await pool.query(
      `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, created_by) VALUES
        ('k-admin', 'org1', 'admin key', 'h1', 'mk_1', 'admin'),
        ('k-member', 'org1', 'member key', 'h2', 'mk_2', 'member'),
        ('k-legacy', 'org1', 'legacy key', 'h3', 'mk_3', NULL),
        ('k-other', 'org2', 'other key', 'h4', 'mk_4', 'outsider')`,
    );
    await pool.query(
      `INSERT INTO assets (id, org_id, status, title, playback_id) VALUES
        ('a1', 'org1', 'ready', 'First', 'p1'),
        ('a2', 'org1', 'ready', 'Second', 'p2')`,
    );
    await pool.query(
      `INSERT INTO comments (id, asset_id, playback_id, author_name, author_email, body) VALUES
        ('c1', 'a1', 'p1', 'Ada', 'ada@example.test', 'one'),
        ('c2', 'a1', 'p1', 'Bob', 'bob@example.test', 'two'),
        ('c3', 'a2', 'p2', 'Cy', 'cy@example.test', 'three')`,
    );

    await t.test('sessions follow the current role in the organization', async () => {
      assert.equal(await canModerateComments(db, { orgId: 'org1', userId: 'owner' }), true);
      assert.equal(await canModerateComments(db, { orgId: 'org1', userId: 'admin' }), true);
      assert.equal(await canModerateComments(db, { orgId: 'org1', userId: 'member' }), false);
      assert.equal(await canModerateComments(db, { orgId: 'org1', userId: 'outsider' }), false, 'owner of another org');
      assert.equal(await canModerateComments(db, { orgId: 'org1' }), false, 'no credential');

      await pool.query(`UPDATE org_members SET role = 'member' WHERE id = 'm2'`);
      assert.equal(await canModerateComments(db, { orgId: 'org1', userId: 'admin' }), false, 'demoted admin');
      await pool.query(`UPDATE org_members SET role = 'admin' WHERE id = 'm2'`);
    });

    await t.test("API keys follow their creator's current role", async () => {
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'k-admin' }), true);
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'k-member' }), false);
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'k-legacy' }), true, 'key without a recorded creator');
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'k-other' }), false, 'key of another org');
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'missing' }), false);

      await pool.query(`UPDATE org_members SET role = 'member' WHERE id = 'm2'`);
      assert.equal(await canModerateComments(db, { orgId: 'org1', apiKeyId: 'k-admin' }), false, 'creator demoted');
    });

    await t.test('a delete removes that comment of that asset only', async () => {
      assert.equal(await deleteAssetComment(db, 'a2', 'c1'), false, 'comment of another asset');
      assert.equal(await deleteAssetComment(db, 'a1', 'missing'), false);
      assert.equal(await deleteAssetComment(db, 'a1', 'c1'), true);
      assert.equal(await deleteAssetComment(db, 'a1', 'c1'), false, 'already gone');
      const [rows] = await pool.query('SELECT id FROM comments ORDER BY id');
      assert.deepEqual(rows.map((r) => r.id), ['c2', 'c3']);
    });
  } finally {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
});
