/**
 * Session tokens: expiry and the mid-request re-check.
 * Run with: tsx apps/api/scripts/test-jwt.mts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { signJwt, verifyJwt } from '../src/services/cloud.js';

const SECRET = 'test-secret-that-is-long-enough-for-hs256-0123456789';
const DAY_MS = 24 * 60 * 60 * 1000;

/** A token signed 25 hours ago, so it expired an hour ago. */
function expiredToken(t: test.TestContext): string {
  const realNow = Date.now();
  t.mock.method(Date, 'now', () => realNow - DAY_MS - 60 * 60 * 1000);
  const token = signJwt({ sub: 'user_1', org: 'org_1', tv: 0 }, SECRET);
  t.mock.restoreAll();
  return token;
}

test('a valid token is accepted', () => {
  const token = signJwt({ sub: 'user_1', org: 'org_1', tv: 0 }, SECRET);
  assert.equal(verifyJwt(token, SECRET).sub, 'user_1');
});

test('an expired token is refused by default', (t) => {
  assert.throws(() => verifyJwt(expiredToken(t), SECRET), /Token expired/);
});

test('the mid-request re-check may ignore expiry but still checks the signature', (t) => {
  const token = expiredToken(t);
  assert.equal(verifyJwt(token, SECRET, { ignoreExpiration: true }).org, 'org_1');
  const tampered = `${token.slice(0, -2)}xx`;
  assert.throws(() => verifyJwt(tampered, SECRET, { ignoreExpiration: true }), /Invalid token signature/);
  assert.throws(() => verifyJwt(token, 'another-secret-that-is-long-enough-0123456789', { ignoreExpiration: true }), /Invalid token signature/);
});
