#!/usr/bin/env node
/**
 * Quota arithmetic + month rollover (pure helpers from src/usage.ts).
 *
 * Run with: node --test packages/db/scripts/test-usage.mjs   (after `npm run build`)
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  usageMonthKey, usageResetDate, storageLimitBytes, quotaReached, quotaWouldExceed, quotaMessage, PLAN_LIMITS, GRACE_DAYS,
  TRIAL, TRIAL_DAYS_DEFAULT, isTrialing, limitsForSubscription, trialQuotaMessage, minutesQuotaRefusal,
  subscriptionMode, modeAllowsWrites, storageLimitMessage, isDeadlock, withDeadlockRetry, DEADLOCK_ATTEMPTS,
  stagingKeyAsset, sourceKeyAsset,
} = await import(path.join(PKG_ROOT, 'dist', 'index.js'));

test('month key is UTC YYYY-MM', () => {
  assert.equal(usageMonthKey(new Date('2026-09-04T12:00:00Z')), '2026-09');
  // 23:30 in UTC-2 is already the next day/month in local time; the key must stay UTC.
  assert.equal(usageMonthKey(new Date('2026-09-30T23:59:59Z')), '2026-09');
  assert.equal(usageMonthKey(new Date('2026-10-01T00:00:00Z')), '2026-10');
});

test('reset date rolls over at month and year boundaries', () => {
  assert.equal(usageResetDate(new Date('2026-09-04T00:00:00Z')), '2026-10-01');
  assert.equal(usageResetDate(new Date('2026-12-31T23:59:59Z')), '2027-01-01');
  assert.equal(usageResetDate(new Date('2028-02-29T10:00:00Z')), '2028-03-01');
});

test('counters live in seconds, limits in minutes', () => {
  assert.equal(quotaReached(500 * 60 - 1, 500), false);
  assert.equal(quotaReached(500 * 60, 500), true);
  assert.equal(quotaWouldExceed(0, 500 * 60, 500), false, 'exactly the limit still fits');
  assert.equal(quotaWouldExceed(1, 500 * 60, 500), true);
  assert.equal(quotaWouldExceed(29_000, 1_000, 500), false);
  assert.equal(quotaWouldExceed(29_500, 1_000, 500), true);
  assert.equal(quotaWouldExceed(10, -5, 500), false, 'negative durations never count');
});

test('storage limits are decimal gigabytes', () => {
  assert.equal(storageLimitBytes(50), 50_000_000_000);
  assert.equal(storageLimitBytes(PLAN_LIMITS.business.storageGb), 250_000_000_000);
});

test('quota message names the reset day', () => {
  assert.equal(
    quotaMessage('encoding', 500, new Date('2026-09-04T00:00:00Z')),
    'Monthly encoding quota reached (500 min). Resets on 2026-10-01.',
  );
  assert.match(quotaMessage('AI', PLAN_LIMITS.pro.aiMinutes), /Monthly AI quota reached \(50 min\)/);
});

test('plan table + grace constant match the design', () => {
  assert.deepEqual(Object.keys(PLAN_LIMITS), ['pro', 'business', 'trial']);
  assert.equal(PLAN_LIMITS.pro.encodingMinutes, 500);
  assert.equal(PLAN_LIMITS.business.rateLimitPerMin, 600);
  assert.equal(GRACE_DAYS, 7);
});

test('trial table: reduced limits, 14 days by default', () => {
  assert.equal(TRIAL, 'trial');
  assert.equal(TRIAL_DAYS_DEFAULT, 14);
  assert.deepEqual({ ...PLAN_LIMITS.trial }, {
    encodingMinutes: 120, aiMinutes: 60, storageGb: 10, apiKeys: 2, members: 2, rateLimitPerMin: 300,
  });
});

test('limits follow the plan, and the trial while trialing (never above the plan)', () => {
  assert.equal(isTrialing('trialing'), true);
  assert.equal(isTrialing('active'), false);
  assert.equal(isTrialing(null), false);

  assert.deepEqual(limitsForSubscription('pro', 'active'), PLAN_LIMITS.pro);
  assert.deepEqual(limitsForSubscription('business', 'past_due'), PLAN_LIMITS.business);
  assert.deepEqual(limitsForSubscription('pro', null), PLAN_LIMITS.pro, 'pending orgs see the plan they picked');
  assert.equal(limitsForSubscription(null, 'trialing'), null);
  assert.equal(limitsForSubscription('enterprise', 'active'), null);

  const biz = limitsForSubscription('business', 'trialing');
  assert.deepEqual(biz, { ...PLAN_LIMITS.trial });
  const pro = limitsForSubscription('pro', 'trialing');
  assert.equal(pro.encodingMinutes, 120);
  assert.equal(pro.storageGb, 10);
  assert.equal(pro.aiMinutes, 50, 'capped by the Pro plan (50 AI min)');
  assert.equal(pro.apiKeys, 2);
  assert.equal(pro.members, 2);
});

test('trial quota refusals say it is the trial and that subscribing lifts it', () => {
  const now = new Date('2026-09-04T00:00:00Z');
  assert.equal(
    trialQuotaMessage('encoding', 120),
    'Free-trial encoding quota reached (120 min). This is a free-trial limit: start your paid subscription now to lift it.',
  );
  // Fits → no refusal.
  assert.equal(minutesQuotaRefusal('encoding', { usedSec: 0, limitMinutes: 120, trial: true }, 120 * 60, now), null);
  // Crosses the ceiling: trial wording (no monthly reset) vs plan wording.
  assert.equal(
    minutesQuotaRefusal('encoding', { usedSec: 119 * 60, limitMinutes: 120, trial: true }, 120, now),
    trialQuotaMessage('encoding', 120),
  );
  assert.equal(
    minutesQuotaRefusal('AI', { usedSec: 50 * 60, limitMinutes: 50, trial: false }, 1, now),
    'Monthly AI quota reached (50 min). Resets on 2026-10-01.',
  );
});

test('one state machine for the API guard and the worker', () => {
  const now = new Date('2026-09-04T12:00:00Z');
  const day = (n) => new Date(now.getTime() + n * 86_400_000);
  const mode = (subscriptionStatus, over = {}) => subscriptionMode({ subscriptionStatus, graceUntil: null, currentPeriodEnd: null, ...over }, now);
  assert.equal(mode(null), 'pending');
  assert.equal(mode('active'), 'active');
  assert.equal(mode('trialing', { currentPeriodEnd: day(3) }), 'active');
  assert.equal(mode('trialing', { currentPeriodEnd: day(-1) }), 'active', 'a day of slack for the conversion webhook');
  assert.equal(mode('trialing', { currentPeriodEnd: day(-3) }), 'readonly');
  assert.equal(mode('past_due', { graceUntil: day(2) }), 'grace');
  assert.equal(mode('past_due', { graceUntil: day(-1) }), 'readonly');
  for (const s of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']) assert.equal(mode(s), 'readonly', s);
  assert.deepEqual(['selfhost', 'active', 'grace', 'readonly', 'pending'].map(modeAllowsWrites), [true, true, true, false, false]);
});

test('storage refusal is worded for the trial', () => {
  assert.equal(storageLimitMessage(10, true), 'Free-trial storage limit reached (10 GB). This is a free-trial limit: start your paid subscription now to lift it.');
  assert.equal(storageLimitMessage(50, false), 'Storage limit reached (50 GB). Delete videos or upgrade your plan.');
});

test('a deadlocked transaction is retried a bounded number of times, nothing else is', async () => {
  const deadlock = () => Object.assign(new Error('Deadlock found when trying to get lock'), { errno: 1213, code: 'ER_LOCK_DEADLOCK' });
  assert.equal(isDeadlock(deadlock()), true);
  assert.equal(isDeadlock(new Error('wrapped', { cause: deadlock() })), true);
  assert.equal(isDeadlock(Object.assign(new Error('Lock wait timeout'), { errno: 1205 })), false);

  let calls = 0;
  assert.equal(await withDeadlockRetry(async () => { calls += 1; if (calls < 3) throw deadlock(); return 'done'; }), 'done');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(withDeadlockRetry(async () => { calls += 1; throw deadlock(); }), { errno: 1213 });
  assert.equal(calls, DEADLOCK_ATTEMPTS);

  calls = 0;
  await assert.rejects(withDeadlockRetry(async () => { calls += 1; throw new Error('quota'); }), /quota/);
  assert.equal(calls, 1);
});

test('upload keys: only the exact shapes Hovod writes name an asset', () => {
  assert.equal(stagingKeyAsset('uploads/a1b2c3d4e5f6/Zx9_-Yw8Vu7T.mp4'), 'a1b2c3d4e5f6');
  assert.equal(sourceKeyAsset('sources/a1b2c3d4e5f6/input.Zx9_-Yw8Vu7T.mp4'), 'a1b2c3d4e5f6');
  assert.equal(sourceKeyAsset('sources/a1b2c3d4e5f6/input.mp4'), 'a1b2c3d4e5f6', 'uploads made before attempts existed');
  for (const foreign of [
    'uploads/other-app/report.pdf',
    'uploads/a1b2c3d4e5f6/notes.txt',
    'uploads/a1b2c3d4e5f6/Zx9_-Yw8Vu7T.mp4.bak',
    'uploads/a1b2c3d4e5f/Zx9_-Yw8Vu7T.mp4',
    'uploads/a1b2c3d4e5f6/sub/Zx9_-Yw8Vu7T.mp4',
    'backup/uploads/a1b2c3d4e5f6/Zx9_-Yw8Vu7T.mp4',
    '',
    null,
  ]) assert.equal(stagingKeyAsset(foreign), null, String(foreign));
  for (const foreign of [
    'sources/other-app/backup.tar',
    'sources/a1b2c3d4e5f6/input.mp4.tmp',
    'sources/a1b2c3d4e5f6/other.mp4',
    'sources/a1b2c3d4e5f6/input.short.mp4',
    'sources/a1b2c3d4e5f6/input.Zx9_-Yw8Vu7T.mov',
    'uploads/a1b2c3d4e5f6/Zx9_-Yw8Vu7T.mp4',
    undefined,
  ]) assert.equal(sourceKeyAsset(foreign), null, String(foreign));
});
