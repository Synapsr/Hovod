#!/usr/bin/env node
/**
 * Unit tests for the asset-list cursor + LIKE escaping.
 *
 * Run with: node --test apps/api/scripts/test-pagination.mjs
 * (needs env vars only because services/asset.ts pulls in the Zod-validated env)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL ??= 'mysql://u:p@127.0.0.1:3306/db';
process.env.S3_ENDPOINT ??= 'http://127.0.0.1:9000';
process.env.S3_REGION ??= 'us-east-1';
process.env.S3_BUCKET ??= 'hovod-vod';
process.env.S3_ACCESS_KEY_ID ??= 'x';
process.env.S3_SECRET_ACCESS_KEY ??= 'y';
process.env.S3_PUBLIC_BASE_URL ??= 'http://127.0.0.1:9000/hovod-vod';
process.env.JWT_SECRET ??= 'x'.repeat(40);

const { encodeCursor, decodeCursor, escapeLikePattern } = await import('../dist/services/asset.js');

test('a cursor round-trips', () => {
  const cursor = { key: '2026-01-02T03:04:05.000Z', id: 'aBcD1234efGh' };
  const token = encodeCursor(cursor, '-created_at');
  assert.deepEqual(JSON.parse(Buffer.from(token, 'base64url')), [cursor.key, cursor.id]);
  // base64url — safe to put in a query string unencoded
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeCursor(token, '-created_at'), cursor);
});

test('the cursor is opaque but not a security boundary', () => {
  const token = encodeCursor({ key: '2026-01-02T03:04:05.000Z', id: 'x1' }, '-created_at');
  assert.ok(!token.includes('2026'));
});

test('malformed cursors decode to null instead of throwing', () => {
  for (const bad of [
    '',
    'not-base64!!',
    Buffer.from('{}').toString('base64url'),
    Buffer.from('[1,2]').toString('base64url'),
    Buffer.from('["2026-01-02T03:04:05.000Z"]').toString('base64url'),
    Buffer.from('["nonsense","id"]').toString('base64url'),
    Buffer.from('["2026-01-02T03:04:05.000Z",""]').toString('base64url'),
    Buffer.from(`["2026-01-02T03:04:05.000Z","${'x'.repeat(40)}"]`).toString('base64url'),
    'a'.repeat(600),
  ]) {
    assert.equal(decodeCursor(bad, '-created_at'), null, `expected null for ${JSON.stringify(bad).slice(0, 40)}`);
  }
});

test('cursor ordering matches (created_at DESC, id DESC)', () => {
  // Rows as the query returns them.
  const rows = [
    { key: '2026-01-03T00:00:00.000Z', id: 'ccc' },
    { key: '2026-01-02T00:00:00.000Z', id: 'bbb' },
    { key: '2026-01-02T00:00:00.000Z', id: 'aaa' }, // same timestamp, lower id
    { key: '2026-01-01T00:00:00.000Z', id: 'zzz' },
  ];
  const after = decodeCursor(encodeCursor(rows[1], '-created_at'), '-created_at');
  const remaining = rows.filter((r) => {
    const t = new Date(r.key).getTime();
    const c = new Date(after.key).getTime();
    return t < c || (t === c && r.id < after.id);
  });
  assert.deepEqual(remaining.map((r) => r.id), ['aaa', 'zzz']);
});

test('LIKE wildcards in a search term are escaped', () => {
  assert.equal(escapeLikePattern('100%'), '100\\%');
  assert.equal(escapeLikePattern('a_b'), 'a\\_b');
  assert.equal(escapeLikePattern('back\\slash'), 'back\\\\slash');
  assert.equal(escapeLikePattern('plain title'), 'plain title');
  assert.equal(escapeLikePattern('%_%'), '\\%\\_\\%');
});

test('sort cursors validate direction, key type and id', () => {
  for (const [sort, key] of [['duration', 0], ['duration', null], ['duration', 12], ['title', '雪'.repeat(255)],
    ['created_at', '2026-01-02T03:04:05.000Z']]) {
    const cursor = { key, id: 'a' };
    const token = encodeCursor(cursor, sort);
    assert.deepEqual(decodeCursor(token, sort), cursor);
    assert.equal(decodeCursor(token, '-' + sort), null);
    assert.equal(decodeCursor(token, '-created_at'), null);
  }
  for (const [sort, key] of [['duration', -1], ['duration', '4'], ['duration', 1.1],
    ['title', 9], ['title', 'a'.repeat(256)], ['created_at', '2026-02-31T00:00:00.000Z']]) {
    assert.equal(decodeCursor(encodeCursor({ key, id: 'a' }, sort), sort), null);
  }
});

test('creation cursors accept only years from 1970 through 2038', () => {
  for (const sort of ['created_at', '-created_at']) {
    for (const year of ['-000001', '1969', '1970', '2038', '2039', '+275760']) {
      const cursor = { key: `${year}-01-01T00:00:00.000Z`, id: 'a' };
      const expected = year === '1970' || year === '2038' ? cursor : null;
      assert.deepEqual(decodeCursor(encodeCursor(cursor, sort), sort), expected);
    }
  }
});
