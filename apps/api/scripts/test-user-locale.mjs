#!/usr/bin/env node
/**
 * Account profile: language preference (`users.locale`) and display name
 * (`users.name`), both saved through `PATCH /v1/auth/me`.
 * Run after the db/API builds: node --test apps/api/scripts/test-user-locale.mjs
 * Set HOVOD_TEST_DATABASE_URL (a server URL whose user may CREATE DATABASE) for
 * the MySQL/MariaDB checks; they use a new database and drop it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { APP_LOCALES, MIGRATIONS_TABLE, MigrationError, createDb, runMigrations } from '@hovod/db';
import { publicLocale, setUserLocale, updateMeBody, updateUserProfile } from '../dist/services/user-locale.js';

test('the body accepts each interface language and null, nothing else', () => {
  assert.equal(APP_LOCALES.length, 25);
  for (const locale of APP_LOCALES) assert.deepEqual(updateMeBody.parse({ locale }), { locale });
  assert.deepEqual(updateMeBody.parse({ locale: null }), { locale: null });
  for (const body of [{}, { locale: 'xx' }, { locale: 'EN' }, { locale: 'en-US' }, { locale: '' }, { locale: 3 },
    { locale: 'fr', email: 'someone@example.test' }, { tokenVersion: 0 }]) {
    assert.throws(() => updateMeBody.parse(body), { name: 'ZodError' }, JSON.stringify(body));
  }
});

test('the body accepts a display name, trimmed, alone or with the language', () => {
  assert.deepEqual(updateMeBody.parse({ name: 'Ada Lovelace' }), { name: 'Ada Lovelace' });
  assert.deepEqual(updateMeBody.parse({ name: '  Ada  ' }), { name: 'Ada' });
  assert.deepEqual(updateMeBody.parse({ name: 'Ada', locale: 'fr' }), { name: 'Ada', locale: 'fr' });
  assert.deepEqual(updateMeBody.parse({ name: 'É'.repeat(255) }), { name: 'É'.repeat(255) });
  for (const body of [{ name: '' }, { name: '   ' }, { name: 'x'.repeat(256) }, { name: null }, { name: 42 }]) {
    assert.throws(() => updateMeBody.parse(body), { name: 'ZodError' }, JSON.stringify(body));
  }
});

test('a stored value the API does not support reads as not chosen', () => {
  assert.equal(publicLocale('pl'), 'pl');
  assert.equal(publicLocale(null), null);
  assert.equal(publicLocale(undefined), null);
  assert.equal(publicLocale('ja'), null);
});

test('the preference is stored, cleared and isolated per user', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async () => {
  const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
  const database = `hovod_locale_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  const admin = await mysql.createConnection(rootUrl);
  await admin.query(`CREATE DATABASE \`${database}\``);
  const { db, pool } = createDb(url.toString(), { connectionLimit: 2 });
  try {
    await runMigrations(pool, { logger: { info() {}, warn() {} } });

    const [[column]] = await pool.query(
      `SELECT COLUMN_TYPE AS type, IS_NULLABLE AS nullable FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'locale'`,
    );
    assert.equal(String(column.type).toLowerCase(), 'varchar(16)');
    assert.equal(column.nullable, 'YES');

    await pool.query(
      `INSERT INTO users (id, email, password_hash, name) VALUES ('u1', 'one@example.test', 'x', 'One'), ('u2', 'two@example.test', 'x', 'Two')`,
    );
    const [[fresh]] = await pool.query(`SELECT locale FROM users WHERE id = 'u1'`);
    assert.equal(fresh.locale, null, 'existing accounts start without a preference');

    assert.deepEqual(await setUserLocale(db, 'u1', 'pl'), { found: true, locale: 'pl' });
    assert.deepEqual(await setUserLocale(db, 'u1', 'el'), { found: true, locale: 'el' });
    const [[other]] = await pool.query(`SELECT locale FROM users WHERE id = 'u2'`);
    assert.equal(other.locale, null, 'another account is untouched');

    assert.deepEqual(await setUserLocale(db, 'u1', null), { found: true, locale: null });
    assert.deepEqual(await setUserLocale(db, 'missing', 'fr'), { found: false, locale: null });

    // Display name: saved alone or with the language, never touching the other field or user.
    assert.deepEqual(await updateUserProfile(db, 'u1', { locale: 'de' }), { found: true, name: 'One', locale: 'de' });
    assert.deepEqual(await updateUserProfile(db, 'u1', { name: 'Ünïcödé — 名前' }), { found: true, name: 'Ünïcödé — 名前', locale: 'de' });
    assert.deepEqual(await updateUserProfile(db, 'u1', { name: 'Ada', locale: null }), { found: true, name: 'Ada', locale: null });
    const longName = 'é'.repeat(255);
    assert.deepEqual(await updateUserProfile(db, 'u1', { name: longName }), { found: true, name: longName, locale: null });
    const [[stored]] = await pool.query(`SELECT name, token_version AS tv FROM users WHERE id = 'u1'`);
    assert.equal(stored.name, longName, '255 characters fit (utf8mb4)');
    assert.equal(stored.tv, 0, 'renaming never signs the user out');
    const [[untouched]] = await pool.query(`SELECT name, locale FROM users WHERE id = 'u2'`);
    assert.deepEqual({ ...untouched }, { name: 'Two', locale: null }, 'another account is untouched');
    assert.deepEqual(await updateUserProfile(db, 'missing', { name: 'Ghost' }), { found: false, name: null, locale: null });
  } finally {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
});

test('a boot interrupted after adding the column (before recording 0008) recovers and keeps the values', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async () => {
  const rootUrl = process.env.HOVOD_TEST_DATABASE_URL;
  const database = `hovod_locale_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(rootUrl);
  url.pathname = `/${database}`;
  const admin = await mysql.createConnection(rootUrl);
  await admin.query(`CREATE DATABASE \`${database}\``);
  const { pool } = createDb(url.toString(), { connectionLimit: 2 });
  const logger = { info() {}, warn() {} };
  const MIGRATION = '0008_user_locale.sql';
  try {
    await runMigrations(pool, { logger });
    await pool.query(`INSERT INTO users (id, email, password_hash, name, locale) VALUES ('u1', 'one@example.test', 'x', 'One', 'nl')`);

    // The column exists but the journal does not know: the next boot must not fail on it.
    await pool.query(`DELETE FROM ${MIGRATIONS_TABLE} WHERE name = ?`, [MIGRATION]);
    const recovered = await runMigrations(pool, { logger });
    assert.deepEqual(recovered.applied, [MIGRATION]);
    const [[row]] = await pool.query(`SELECT locale FROM users WHERE id = 'u1'`);
    assert.equal(row.locale, 'nl', 'the saved language survives');
    const [recorded] = await pool.query(`SELECT name FROM ${MIGRATIONS_TABLE} WHERE name = ?`, [MIGRATION]);
    assert.equal(recorded.length, 1, 'recorded again');
    assert.deepEqual((await runMigrations(pool, { logger })).applied, [], 'a normal boot applies nothing');

    // A `locale` column of another shape is not silently reused.
    await pool.query(`DELETE FROM ${MIGRATIONS_TABLE} WHERE name = ?`, [MIGRATION]);
    await pool.query('ALTER TABLE `users` MODIFY COLUMN `locale` VARCHAR(8) NULL');
    await assert.rejects(runMigrations(pool, { logger }), (err) => err instanceof MigrationError && err.file === MIGRATION);
  } finally {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await admin.end();
  }
});
