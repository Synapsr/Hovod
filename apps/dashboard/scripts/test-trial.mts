#!/usr/bin/env tsx
/**
 * Hovod Cloud free trial in the dashboard: the days-left indicator, the plan
 * cards' trial line, when the paywall promises a trial, when a limit dialog
 * offers "Start my subscription now", and the Billing tab's trial wording.
 * Run with: npx tsx --test apps/dashboard/scripts/test-trial.mts
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { canOfferEndTrial, paywallTrialDays, trialDaysLeft, trialLeftLabel, trialLine } from '../src/lib/trial.js';
import { en } from '../src/lib/i18n/messages/en/index.js';
import fr from '../src/lib/i18n/messages/fr/index.js';
import de from '../src/lib/i18n/messages/de/index.js';
import es from '../src/lib/i18n/messages/es/index.js';
import type { Translations } from '../src/lib/i18n/types.js';

const NOW = new Date('2026-12-13T10:00:00Z');
const inDays = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
/** A locale's strings, English where it has none (what the app shows). */
const withFallback = (messages: typeof fr) => ({
  billing: { ...en.billing, ...messages.billing },
  plans: { ...en.plans, ...messages.plans },
}) as Pick<Translations, 'billing' | 'plans'>;

test('days left are rounded up and never negative', () => {
  assert.equal(trialDaysLeft(inDays(14), NOW), 14);
  assert.equal(trialDaysLeft(inDays(13.2), NOW), 14);
  assert.equal(trialDaysLeft(inDays(0.5), NOW), 1);
  assert.equal(trialDaysLeft(inDays(-2), NOW), 0);
  assert.equal(trialDaysLeft(null, NOW), null);
  assert.equal(trialDaysLeft('not a date', NOW), null);
});

test('indicator wording: plural, singular, last day, in each translated locale', () => {
  assert.equal(trialLeftLabel(9, en, 'en'), 'Free trial · 9 days left');
  assert.equal(trialLeftLabel(1, en, 'en'), 'Free trial · 1 day left');
  assert.equal(trialLeftLabel(0, en, 'en'), 'Free trial · ends today');
  assert.equal(trialLeftLabel(9, withFallback(fr), 'fr'), 'Essai gratuit · 9 jours restants');
  assert.equal(trialLeftLabel(1, withFallback(fr), 'fr'), 'Essai gratuit · 1 jour restant');
  assert.equal(trialLeftLabel(9, withFallback(de), 'de'), 'Testphase · noch 9 Tage');
  assert.equal(trialLeftLabel(1, withFallback(es), 'es'), 'Prueba gratuita · queda 1 día');
  // A language with more forms gets the one its rules pick (Polish "few" for 2 to 4).
  const pl = { billing: { ...en.billing, trialLeft: { one: '{count} dzień', few: '{count} dni (few)', many: '{count} dni (many)', other: '{count} dnia' } } };
  assert.equal(trialLeftLabel(3, pl, 'pl'), '3 dni (few)');
  assert.equal(trialLeftLabel(5, pl, 'pl'), '5 dni (many)');
});

test('plan card trial line names the length, and only when a trial is offered', () => {
  assert.equal(trialLine(14, en, 'en'), '14-day free trial · card required · cancel anytime');
  assert.equal(trialLine(14, withFallback(fr), 'fr'), 'Essai gratuit de 14 jours · carte requise · résiliable à tout moment');
  assert.equal(trialLine(1, withFallback(de), 'de'), '1 Tag kostenlos testen · Karte erforderlich · jederzeit kündbar');
  for (const none of [0, -1, null, undefined]) assert.equal(trialLine(none, en, 'en'), null, String(none));
});

test('every trial string is translated in fr, de and es, with the same placeholders as English', () => {
  const keys = {
    plans: ['trialLine', 'startTrial'],
    billing: ['trialEndsOn', 'trialUsage', 'trialLeft', 'trialLeftToday', 'trialLeftTitle', 'endTrialNow',
      'failedEndTrial', 'endTrialConfirm', 'endTrialConfirmButton', 'endTrialPaymentPending', 'trialUnavailable'],
  } as const;
  // Plural entries are compared by their `other` form.
  const text = (value: unknown) => (typeof value === 'object' && value !== null ? (value as { other: string }).other : value);
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [name, messages] of Object.entries({ fr, de, es })) {
    for (const ns of ['plans', 'billing'] as const) {
      for (const key of keys[ns]) {
        const source = text((en[ns] as Record<string, unknown>)[key]);
        const translated = text((messages[ns] as Record<string, unknown> | undefined)?.[key]);
        assert.equal(typeof source, 'string', `en ${ns}.${key}`);
        assert.equal(typeof translated, 'string', `${name} ${ns}.${key}`);
        assert.notEqual(translated, source, `${name} ${ns}.${key} is translated`);
        assert.deepEqual(placeholders(translated as string), placeholders(source as string), `${name} ${ns}.${key} placeholders`);
      }
    }
  }
});

test('the paywall promises a trial only when the server offers one and this organization can still get it', () => {
  const config = { trial: { days: 14 } };
  assert.equal(paywallTrialDays(config, { trialAvailable: true }, false), 14);
  assert.equal(paywallTrialDays(config, { trialAvailable: false }, false), null, 'owner already used a trial');
  assert.equal(paywallTrialDays(config, {}, false), null, 'older API without the flag');
  assert.equal(paywallTrialDays(config, { trialAvailable: true }, true), null, 'Checkout refused the trial: paid wording');
  assert.equal(paywallTrialDays({ trial: null }, { trialAvailable: true }, false), null, 'trial disabled on the server');
  assert.equal(paywallTrialDays({ trial: { days: 0 } }, { trialAvailable: true }, false), null);
  assert.equal(paywallTrialDays(undefined, { trialAvailable: true }, false), null, 'config not loaded yet');
});

test('a limit dialog offers to start the subscription only to owners and admins of a trialing org with a plan', () => {
  const org = { trial: { endsAt: inDays(5) }, plan: 'pro', role: 'owner' };
  assert.equal(canOfferEndTrial(org, 'encoding_limit', false), true);
  assert.equal(canOfferEndTrial({ ...org, role: 'admin' }, 'storage_limit', false), true);
  assert.equal(canOfferEndTrial({ ...org, role: 'member' }, 'encoding_limit', false), false, 'members cannot be charged');
  assert.equal(canOfferEndTrial({ ...org, trial: null }, 'encoding_limit', false), false, 'not on a trial: the portal instead');
  assert.equal(canOfferEndTrial({ ...org, plan: null }, 'encoding_limit', false), false);
  assert.equal(canOfferEndTrial(org, 'subscription_required', false), false, 'a lapsed subscription is not lifted by ending a trial');
  assert.equal(canOfferEndTrial(org, 'encoding_limit', true), false, 'the first payment already waits on the card');
  assert.equal(canOfferEndTrial(null, 'encoding_limit', false), false, 'no organization captured');
});

/* ─── Rendered components (through Vite, as the app loads them) ─────────── */

const root = fileURLToPath(new URL('..', import.meta.url));
const DEPS = 'virtual:trial-test-deps';
const deps: Plugin = {
  name: 'trial-test-deps',
  resolveId: (id) => (id === DEPS ? `\0${DEPS}` : undefined),
  load: (id) => (id === `\0${DEPS}`
    ? ["export { createElement } from 'react';", "export { renderToString } from 'react-dom/server';"].join('\n')
    : undefined),
};

let vite: ViteDevServer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let createElement: any, renderToString: (node: unknown) => string, PlanCards: any, SubscriptionCard: any;

before(async () => {
  vite = await createServer({ root, logLevel: 'error', appType: 'custom', plugins: [deps], server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ createElement, renderToString } = await vite.ssrLoadModule(DEPS));
  ({ PlanCards } = await vite.ssrLoadModule('/src/components/PlanCards.tsx'));
  ({ SubscriptionCard } = await vite.ssrLoadModule('/src/components/settings/SubscriptionCard.tsx'));
});

after(async () => {
  await vite?.close();
});

const plans = [
  { id: 'pro', name: 'Pro', amount: 29, currency: 'eur', limits: { storageGb: 500, encodingMinutes: 500, aiMinutes: 500, apiKeys: 5, members: 3, rateLimitPerMin: 300 } },
  { id: 'business', name: 'Business', amount: 99, currency: 'eur', limits: { storageGb: 2000, encodingMinutes: 2000, aiMinutes: 2000, apiKeys: 20, members: null, rateLimitPerMin: 600 } },
];

test('plan cards show the trial line on every plan when a trial is offered, and nothing otherwise', () => {
  const card = (trialDays?: number | null) => renderToString(createElement(PlanCards, {
    plans, selected: 'pro', onSelect: () => {}, ctaLabel: en.plans.startTrial, trialDays,
  }));
  const offered = card(14);
  assert.equal(offered.match(/data-testid="plan-trial"/g)?.length, 2);
  assert.match(offered, /14-day free trial · card required · cancel anytime/);
  assert.match(offered, /Start free trial/);
  for (const none of [undefined, null, 0]) assert.doesNotMatch(card(none), /plan-trial/, String(none));
});

test('plan cards say "No seat limit" for a plan without a member limit', () => {
  const html = renderToString(createElement(PlanCards, { plans, selected: 'pro', onSelect: () => {}, ctaLabel: en.plans.selectPlan }));
  assert.match(html, />3 team members</);
  assert.match(html, />2,000 GB of storage</);
  assert.match(html, />No seat limit</);
  assert.doesNotMatch(html, /null team members/);
});

test('the Billing tab shows the use alone for a ceiling without a limit', () => {
  const me = {
    user: { id: 'u1', email: 'owner@example.test', name: 'Owner', emailVerified: true },
    cloud: true,
    org: {
      id: 'o1', name: 'Acme', slug: 'acme', role: 'owner', plan: 'business',
      subscriptionStatus: 'active', currentPeriodEnd: '2027-01-27T10:00:00Z',
      cancelAtPeriodEnd: false, graceUntil: null, entitlement: 'active', trial: null,
    },
    limits: { storageGb: null, encodingMinutes: 2000, aiMinutes: 2000, apiKeys: 20, members: null },
    usage: { period: 'month', encodingMinutes: 412, aiMinutes: 23, storageBytes: 31_500_000_000 },
  };
  const html = renderToString(createElement(SubscriptionCard, { me, portal: { mutate: () => {}, isPending: false } }));
  assert.match(html, /412<!-- --> \/ <!-- -->2,000<!-- --> <!-- -->min/);
  assert.match(html, /32<!-- --> <!-- -->GB<!-- --> · <!-- -->no limit/);
  assert.equal(html.match(/rounded-full transition-all/g)?.length, 2, 'no bar for the open ceiling');
  assert.equal(html.match(/bg-surface-raised rounded-full/g)?.length, 2, 'no empty track either');
});

test('the Billing tab names the trial end and the trial quotas while the subscription is trialing', () => {
  const me = (trial: { endsAt: string } | null) => ({
    user: { id: 'u1', email: 'owner@example.test', name: 'Owner', emailVerified: true },
    cloud: true,
    org: {
      id: 'o1', name: 'Acme', slug: 'acme', role: 'owner', plan: 'pro',
      subscriptionStatus: trial ? 'trialing' : 'active', currentPeriodEnd: '2027-01-27T10:00:00Z',
      cancelAtPeriodEnd: false, graceUntil: null, entitlement: 'active', trial,
    },
    limits: { storageGb: 25, encodingMinutes: 120, aiMinutes: 60, apiKeys: 2, members: 2, rateLimitPerMin: 300 },
    usage: { period: trial ? 'trial' : 'month', encodingMinutes: 12, aiMinutes: 0, storageBytes: 1_000_000_000 },
  });
  const portal = { mutate: () => {}, isPending: false };
  const trialing = renderToString(createElement(SubscriptionCard, { me: me({ endsAt: '2026-12-27T10:00:00Z' }), portal }));
  assert.match(trialing, /Free trial ends on [^<]*2026, then your plan starts/);
  assert.match(trialing, /Free-trial quotas count over the whole trial/);
  assert.doesNotMatch(trialing, /Renews on/);
  const active = renderToString(createElement(SubscriptionCard, { me: me(null), portal }));
  assert.match(active, /Renews on/);
  assert.match(active, /reset on the 1st of each month/);
  assert.doesNotMatch(active, /Free trial/);
});
