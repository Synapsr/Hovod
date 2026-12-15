#!/usr/bin/env node
/**
 * Entitlement state machine (pure `computeEntitlement`) + route exemptions.
 *
 * Run with: node --test apps/api/scripts/test-entitlements.mjs   (after `npm run build -w @hovod/api`)
 * Env vars are only needed because the module graph pulls in the Zod-validated env.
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

const {
  computeEntitlement, canMutate, rateLimitFor, isEntitlementExempt, SELFHOST_RATE_LIMIT_PER_MIN,
} = await import('../dist/services/entitlements.js');

const NOW = new Date('2026-09-04T12:00:00Z');
const day = (n) => new Date(NOW.getTime() + n * 86_400_000);
const org = (over = {}) => ({ plan: 'pro', subscriptionStatus: null, graceUntil: null, currentPeriodEnd: null, cancelAtPeriodEnd: 0, ...over });

test('self-host is always selfhost, unlimited, 600 req/min', () => {
  const e = computeEntitlement(org({ subscriptionStatus: 'canceled' }), NOW, false);
  assert.equal(e.mode, 'selfhost');
  assert.equal(e.limits, null);
  assert.equal(canMutate(e), true);
  assert.equal(rateLimitFor(e), SELFHOST_RATE_LIMIT_PER_MIN);
  assert.equal(rateLimitFor(e), 600);
});

test('cloud: active → active with the plan limits, no trial', () => {
  const e = computeEntitlement(org({ subscriptionStatus: 'active', currentPeriodEnd: day(30) }), NOW, true);
  assert.equal(e.mode, 'active');
  assert.equal(canMutate(e), true);
  assert.equal(e.limits.encodingMinutes, 500);
  assert.equal(e.limits.aiMinutes, 500);
  assert.equal(e.limits.storageGb, 500);
  assert.equal(e.limits.members, 3);
  assert.equal(e.trial, null);
  assert.equal(rateLimitFor(e), 300);
  assert.equal(rateLimitFor(computeEntitlement(org({ plan: 'business', subscriptionStatus: 'active' }), NOW, true)), 600);
});

test('cloud: trialing → active with the trial limits and trial.endsAt', () => {
  for (const plan of ['pro', 'business']) {
    const e = computeEntitlement(org({ plan, subscriptionStatus: 'trialing', currentPeriodEnd: day(14) }), NOW, true);
    assert.equal(e.mode, 'active', plan);
    assert.equal(canMutate(e), true);
    assert.equal(e.plan, plan, 'the chosen plan is kept');
    assert.equal(e.limits.encodingMinutes, 120);
    assert.equal(e.limits.storageGb, 25);
    assert.equal(e.limits.apiKeys, 2);
    assert.equal(e.limits.members, 2);
    assert.equal(rateLimitFor(e), 300);
    assert.equal(e.trial.endsAt.toISOString(), day(14).toISOString());
  }
  assert.equal(computeEntitlement(org({ plan: 'pro', subscriptionStatus: 'trialing' }), NOW, true).limits.aiMinutes, 60);
  assert.equal(computeEntitlement(org({ plan: 'business', subscriptionStatus: 'trialing' }), NOW, true).limits.aiMinutes, 60);
  assert.equal(computeEntitlement(org({ plan: 'business', subscriptionStatus: 'trialing' }), NOW, true).limits.members, 2,
    'the trial caps seats on a plan without a member limit');
});

test('cloud: the trial converts → the plan limits apply again', () => {
  const trialing = computeEntitlement(org({ plan: 'business', subscriptionStatus: 'trialing', currentPeriodEnd: day(1) }), NOW, true);
  const converted = computeEntitlement(org({ plan: 'business', subscriptionStatus: 'active', currentPeriodEnd: day(31) }), NOW, true);
  assert.equal(trialing.limits.storageGb, 25);
  assert.equal(converted.limits.storageGb, 2_000);
  assert.equal(trialing.limits.members, 2);
  assert.equal(converted.limits.members, null, 'business sets no member limit once paid');
  assert.equal(converted.trial, null);
});

test('self-host never reports a trial', () => {
  assert.equal(computeEntitlement(org({ subscriptionStatus: 'trialing' }), NOW, false).trial, null);
});

test('cloud: past_due inside grace → grace (still mutating), after → readonly', () => {
  const inGrace = computeEntitlement(org({ subscriptionStatus: 'past_due', graceUntil: day(3) }), NOW, true);
  assert.equal(inGrace.mode, 'grace');
  assert.equal(canMutate(inGrace), true);
  assert.equal(inGrace.graceUntil.toISOString(), day(3).toISOString());

  const expired = computeEntitlement(org({ subscriptionStatus: 'past_due', graceUntil: day(-1) }), NOW, true);
  assert.equal(expired.mode, 'readonly');
  assert.equal(canMutate(expired), false);

  const noGrace = computeEntitlement(org({ subscriptionStatus: 'past_due', graceUntil: null }), NOW, true);
  assert.equal(noGrace.mode, 'readonly', 'past_due without a grace deadline is read-only');
});

test('cloud: lapsed statuses → readonly', () => {
  for (const status of ['unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused', 'something_new']) {
    const e = computeEntitlement(org({ subscriptionStatus: status }), NOW, true);
    assert.equal(e.mode, 'readonly', status);
    assert.equal(canMutate(e), false, status);
  }
});

test('cloud: no subscription → pending (limits of the chosen plan still exposed)', () => {
  const e = computeEntitlement(org({ subscriptionStatus: null }), NOW, true);
  assert.equal(e.mode, 'pending');
  assert.equal(canMutate(e), false);
  assert.equal(e.limits.storageGb, 500);
  const noPlan = computeEntitlement(org({ plan: null }), NOW, true);
  assert.equal(noPlan.mode, 'pending');
  assert.equal(noPlan.limits, null);
  assert.equal(rateLimitFor(noPlan), 600, 'pending orgs fall back to the default budget');
});

test('cloud: unknown plan string never grants limits', () => {
  const e = computeEntitlement(org({ plan: 'enterprise', subscriptionStatus: 'active' }), NOW, true);
  assert.equal(e.mode, 'active');
  assert.equal(e.plan, null);
  assert.equal(e.limits, null);
});

test('guard exemptions', () => {
  assert.equal(isEntitlementExempt('POST', '/v1/auth/login'), true);
  assert.equal(isEntitlementExempt('POST', '/v1/auth/logout-all'), true);
  assert.equal(isEntitlementExempt('POST', '/v1/billing/checkout'), true);
  assert.equal(isEntitlementExempt('POST', '/v1/billing/webhook'), true);
  assert.equal(isEntitlementExempt('POST', '/v1/invitations/abc/accept'), true);
  assert.equal(isEntitlementExempt('GET', '/v1/orgs'), true);
  assert.equal(isEntitlementExempt('POST', '/v1/orgs?x=1'), true);
  assert.equal(isEntitlementExempt('PATCH', '/v1/orgs/abc'), false);
  assert.equal(isEntitlementExempt('POST', '/v1/orgs/abc/api-keys'), false);
  assert.equal(isEntitlementExempt('POST', '/v1/assets'), false);
  assert.equal(isEntitlementExempt('POST', '/v1/playback/x/view'), true, 'public routes are exempt');
  assert.equal(isEntitlementExempt('GET', '/assets/index-abc.js'), true, 'dashboard static files are exempt');
  assert.equal(isEntitlementExempt('POST', '/v1/analytics/events'), true);
  // Revoking a key only removes access, so a lapsed org may still do it.
  assert.equal(isEntitlementExempt('DELETE', '/v1/orgs/abc/api-keys/key1'), true);
  assert.equal(isEntitlementExempt('DELETE', '/v1/orgs/abc/api-keys'), false);
  assert.equal(isEntitlementExempt('DELETE', '/v1/orgs/abc/members/m1'), false);
});

test('only explicit read-only key creation bypasses the subscription guard', () => {
  const path = '/v1/orgs/abc/api-keys';
  const read = { scopes: ['read'] };
  assert.equal(isEntitlementExempt('POST', path + '?x=1', read), true);
  for (const scopes of [undefined, null, [], 'read', ['write'], ['read', 'write'], ['read', 'read']]) {
    assert.equal(isEntitlementExempt('POST', path, { scopes }), false);
  }
  // Revocation is exempt for any key (it only removes access), whatever the body says.
  assert.equal(isEntitlementExempt('DELETE', path + '/key', read), true);
  assert.equal(isEntitlementExempt('POST', '/v1/assets', read), false);
});

test('only legacy or explicitly writable keys may write', async () => {
  const { scopesAllowWrite } = await import('../dist/services/cloud.js');
  assert.equal(scopesAllowWrite(null), true);
  assert.equal(scopesAllowWrite(['read', 'write']), true);
  for (const scopes of [[], ['read'], '["read"]', {}]) assert.equal(scopesAllowWrite(scopes), false);
});

test('stored scopes, decoded by the column, never let a malformed, empty or string scope write', async () => {
  const { scopesAllowWrite } = await import('../dist/services/cloud.js');
  const { apiKeys } = await import('@hovod/db');
  const read = (raw) => scopesAllowWrite(raw === null ? null : apiKeys.scopes.mapFromDriverValue(raw));
  // SQL NULL is the legacy full-access key.
  assert.equal(read(null), true);
  for (const raw of [['read', 'write'], '["read","write"]', JSON.stringify('["read","write"]')]) {
    assert.equal(read(raw), true, `write scopes ${JSON.stringify(raw)}`);
  }
  for (const raw of [
    [], '[]', JSON.stringify('[]'), // empty
    ['read'], '["read"]', JSON.stringify('["read"]'), // read-only, plain or double-encoded
    '"write"', JSON.stringify('"write"'), '"read"', // a string instead of a list
    '{}', '{"write":true}', '42', 'true', 'null', 'not json', '[1, 2]', // malformed
    '[1, "write"]', [1, 'write'], '["write", null]', // a corrupted list never salvages "write"
  ]) {
    assert.equal(read(raw), false, `scopes ${JSON.stringify(raw)}`);
  }
});

test('cloud: a trial mirror still trialing days after its end no longer grants writes', () => {
  // Stripe has converted or canceled it by then; the webhook was lost. Up to two days of slack.
  const justEnded = computeEntitlement(org({ subscriptionStatus: 'trialing', currentPeriodEnd: day(-1) }), NOW, true);
  assert.equal(justEnded.mode, 'active');
  const stale = computeEntitlement(org({ subscriptionStatus: 'trialing', currentPeriodEnd: day(-3) }), NOW, true);
  assert.equal(stale.mode, 'readonly');
  assert.equal(canMutate(stale), false);
});
