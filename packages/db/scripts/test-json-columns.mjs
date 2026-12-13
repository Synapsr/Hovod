#!/usr/bin/env node
/**
 * JSON column decoding (src/json-columns.ts and the column types in
 * src/schema.ts): the same value whether the engine returned an object
 * (MySQL) or JSON text (MariaDB), and whether or not an older release wrapped
 * it in an extra JSON string. Public settings get their defaults from
 * readPublicSettings.
 *
 * Run with: node --test packages/db/scripts/test-json-columns.mjs   (after `npm run build`)
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { decodeJsonObject, decodeJsonArray } = await import(path.join(PKG_ROOT, 'dist', 'json-columns.js'));
const { assets, apiKeys, readPublicSettings, DEFAULT_PUBLIC_SETTINGS } =
  await import(path.join(PKG_ROOT, 'dist', 'index.js'));

const stored = { showComments: false, allowDownload: true };
const asText = JSON.stringify(stored);
const doubleEncoded = JSON.stringify(asText);

test('objects decode the same from MySQL, MariaDB and legacy double-encoded rows', () => {
  for (const raw of [stored, asText, doubleEncoded]) {
    assert.deepEqual(decodeJsonObject(raw), stored);
  }
});

test('malformed and non-object values decode as null', () => {
  for (const raw of [null, undefined, '', 'not json', '{"open":', '[1,2]', [1, 2], '"text"', '42', 42, 'null', true]) {
    assert.equal(decodeJsonObject(raw), null, `decodeJsonObject(${JSON.stringify(raw)})`);
  }
});

test('arrays decode the same from every storage shape', () => {
  for (const raw of [['read', 'write'], '["read","write"]', JSON.stringify('["read","write"]')]) {
    assert.deepEqual(decodeJsonArray(raw), ['read', 'write']);
  }
  for (const raw of [null, undefined, 'read', '{"a":1}', { a: 1 }, '[broken']) {
    assert.equal(decodeJsonArray(raw), null, `decodeJsonArray(${JSON.stringify(raw)})`);
  }
});

test('every JSON column of the schema decodes driver values', () => {
  for (const column of [assets.metadata, assets.publicSettings, assets.customMetadata]) {
    assert.equal(column.getSQLType(), 'json');
    for (const raw of [{ genre: 'Talk' }, '{"genre":"Talk"}', JSON.stringify('{"genre":"Talk"}')]) {
      assert.deepEqual(column.mapFromDriverValue(raw), { genre: 'Talk' }, column.name);
    }
    for (const raw of ['[1]', '"text"', '42', 'not json']) {
      assert.equal(column.mapFromDriverValue(raw), null, `${column.name} ${raw}`);
    }
    assert.equal(column.mapToDriverValue({ genre: 'Talk' }), '{"genre":"Talk"}');
  }
  // Custom metadata only ever holds string values.
  assert.equal(assets.customMetadata.mapFromDriverValue('{"views":3}'), null);
  assert.deepEqual(assets.metadata.mapFromDriverValue('{"views":3}'), { views: 3 });
});

test('API key scopes decode to a list, and malformed scopes to an empty one', () => {
  assert.equal(apiKeys.scopes.getSQLType(), 'json');
  for (const raw of [['read'], '["read"]', JSON.stringify('["read"]')]) {
    assert.deepEqual(apiKeys.scopes.mapFromDriverValue(raw), ['read']);
  }
  for (const raw of ['[]', [], '"read"', JSON.stringify('"read"'), '{}', { write: true }, '42', 'null', 'not json']) {
    assert.deepEqual(apiKeys.scopes.mapFromDriverValue(raw), [], `scopes ${JSON.stringify(raw)}`);
  }
  // A list with any entry that is not a string is corrupted as a whole: none
  // of its entries is trusted.
  for (const raw of ['["read", 1, null, "write"]', '[1, "write"]', [1, 'write'], ['write', null]]) {
    assert.deepEqual(apiKeys.scopes.mapFromDriverValue(raw), [], `scopes ${JSON.stringify(raw)}`);
  }
});

test('API key scopes are written as a JSON list or SQL NULL, never as a JSON null', () => {
  assert.equal(apiKeys.scopes.mapToDriverValue(['read', 'write']), '["read","write"]');
  assert.equal(apiKeys.scopes.mapToDriverValue([]), '[]');
  assert.equal(apiKeys.scopes.mapToDriverValue(null), null);
  assert.equal(apiKeys.scopes.mapToDriverValue('write'), '[]', 'a value that is not a list never becomes a legacy key');
});

test('public settings fill defaults and keep only boolean values of known keys', () => {
  assert.deepEqual(readPublicSettings(stored), { ...DEFAULT_PUBLIC_SETTINGS, ...stored });
  for (const raw of [null, undefined, {}]) {
    assert.deepEqual(readPublicSettings(raw), DEFAULT_PUBLIC_SETTINGS);
  }
  // A string or number never stands in for a boolean, and unknown keys are dropped.
  assert.deepEqual(
    readPublicSettings({ showComments: 'false', allowDownload: 1, showChapters: false, extra: true }),
    { ...DEFAULT_PUBLIC_SETTINGS, showChapters: false },
  );
  // Decoded through the column, the legacy shapes give the same settings.
  for (const raw of [stored, asText, doubleEncoded]) {
    assert.deepEqual(readPublicSettings(assets.publicSettings.mapFromDriverValue(raw)), { ...DEFAULT_PUBLIC_SETTINGS, ...stored });
  }
});

test('the defaults cannot be changed by a caller', () => {
  const settings = readPublicSettings(null);
  settings.allowDownload = true;
  assert.equal(DEFAULT_PUBLIC_SETTINGS.allowDownload, false);
  assert.ok(Object.isFrozen(DEFAULT_PUBLIC_SETTINGS));
});
