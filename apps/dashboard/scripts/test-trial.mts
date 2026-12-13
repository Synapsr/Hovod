/**
 * Free-trial indicator helpers (lib/trial.ts): days left and their wording.
 *
 * Run with: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { trialDaysLeft, trialLeftLabel } from '../src/lib/trial.js';
import { en } from '../src/lib/i18n/en.js';
import { fr } from '../src/lib/i18n/fr.js';

const NOW = new Date('2026-12-13T10:00:00Z');
const inDays = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

test('days left are rounded up and never negative', () => {
  assert.equal(trialDaysLeft(inDays(14), NOW), 14);
  assert.equal(trialDaysLeft(inDays(13.2), NOW), 14);
  assert.equal(trialDaysLeft(inDays(0.5), NOW), 1);
  assert.equal(trialDaysLeft(inDays(-2), NOW), 0);
  assert.equal(trialDaysLeft(null, NOW), null);
  assert.equal(trialDaysLeft('not a date', NOW), null);
});

test('indicator wording: plural, singular, last day', () => {
  assert.equal(trialLeftLabel(9, en), 'Free trial · 9 days left');
  assert.equal(trialLeftLabel(1, en), 'Free trial · 1 day left');
  assert.equal(trialLeftLabel(0, en), 'Free trial · ends today');
  assert.equal(trialLeftLabel(9, fr), 'Essai gratuit · 9 jours restants');
});

test('plan card trial line names the length', () => {
  assert.equal(en.plans.trialLine.replace('{days}', '14'), '14-day free trial · card required · cancel anytime');
});
