#!/usr/bin/env tsx
/**
 * The plan table the dashboard falls back on mirrors `PLAN_LIMITS` of
 * `@hovod/db`, and a ceiling the plan leaves open (`null`) reads as
 * "No seat limit" on the plan cards, in every language.
 * Run with: npx tsx --test apps/dashboard/scripts/test-plan-limits.mts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAN_LIMITS } from '../../../packages/db/src/constants.ts';
import { PLANS, planFeatures, resolvePlans } from '../src/lib/plans.js';
import { en } from '../src/lib/i18n/messages/en/index.js';
import fr from '../src/lib/i18n/messages/fr/index.js';
import de from '../src/lib/i18n/messages/de/index.js';
import es from '../src/lib/i18n/messages/es/index.js';
import type { Translations } from '../src/lib/i18n/types.js';

const merged = (partial: object) => ({ ...en, ...partial, plans: { ...en.plans, ...(partial as Translations).plans } }) as Translations;

test('the fallback plan table is the one the server enforces', () => {
  assert.deepEqual(PLANS.pro.limits, { ...PLAN_LIMITS.pro });
  assert.deepEqual(PLANS.business.limits, { ...PLAN_LIMITS.business });
  assert.equal(PLANS.business.limits.members, null);
});

test('plan cards: the new limits, and no seat limit on Business', () => {
  const pro = planFeatures(PLANS.pro, en, 'en');
  assert.ok(pro.includes('500 encoding minutes per month'), pro.join(' | '));
  assert.ok(pro.includes('500 AI minutes per month (transcripts, subtitles, chapters)'));
  assert.ok(pro.includes('500 GB of storage'));
  assert.ok(pro.includes('3 team members'));
  assert.ok(pro.includes('5 API keys'));

  const business = planFeatures(PLANS.business, en, 'en');
  assert.ok(business.includes('2,000 AI minutes per month (transcripts, subtitles, chapters)'), business.join(' | '));
  assert.ok(business.includes('2,000 GB of storage'));
  assert.ok(business.includes('No seat limit'));
  assert.ok(!business.some((line) => /null|team member/i.test(line)), business.join(' | '));
  assert.equal(business.length, pro.length + 1, 'same lines as Pro, plus priority support');
});

test('a null limit from the server is kept over the built-in number', () => {
  const [pro] = resolvePlans([{ ...PLANS.pro, limits: { ...PLANS.pro.limits, members: null } }]);
  assert.equal(pro.limits.members, null);
  assert.ok(planFeatures(pro, en, 'en').includes('No seat limit'));
});

test('"No seat limit" is translated in fr, de and es', () => {
  for (const [locale, messages, text] of [['fr', fr, 'Sans limite de places'], ['de', de, 'Kein Platzlimit'], ['es', es, 'Sin límite de plazas']] as const) {
    assert.ok(planFeatures(PLANS.business, merged(messages), locale).includes(text), locale);
  }
});
