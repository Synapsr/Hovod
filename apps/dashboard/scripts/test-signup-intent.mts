#!/usr/bin/env tsx
/**
 * The site's signup link (`/signup?plan=&cur=&lang=&src=&placement=`): what is
 * read from it, how the price is shown in the asked currency, and which
 * currency is passed on to Checkout. Plus the auth strings in the four
 * complete languages.
 * Run with: node --import tsx --test apps/dashboard/scripts/test-signup-intent.mts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkoutCurrencyFor,
  intentQuery,
  mergeSignupIntent,
  parseSignupIntent,
  planInCurrency,
  signupAttribution,
} from '../src/lib/signup-intent.js';
import { en } from '../src/lib/i18n/messages/en/index.js';
import fr from '../src/lib/i18n/messages/fr/index.js';
import de from '../src/lib/i18n/messages/de/index.js';
import es from '../src/lib/i18n/messages/es/index.js';
import type { PlanInfo } from '../src/lib/types.js';

const limits = { encodingMinutes: 500, aiMinutes: 50, storageGb: 50, apiKeys: 5, members: 3, rateLimitPerMin: 300 };
const pro: PlanInfo = { id: 'pro', name: 'Pro', amount: 29, currency: 'usd', currencies: { usd: 29, eur: 27 }, limits };
const business: PlanInfo = { id: 'business', name: 'Business', amount: 99, currency: 'usd', currencies: { usd: 99 }, limits };

test('the site link is read: plan, currency, language and attribution', () => {
  assert.deepEqual(
    parseSignupIntent('?plan=pro&cur=EUR&lang=fr&src=pricing&placement=card'),
    { plan: 'pro', currency: 'eur', lang: 'fr', src: 'pricing', placement: 'card' },
  );
});

test('malformed values are dropped, never guessed', () => {
  assert.deepEqual(parseSignupIntent('?plan=enterprise&cur=EURO&lang=xx&src=<script>&placement='), {});
  assert.deepEqual(parseSignupIntent('?lang=DE'), { lang: 'de' });
  assert.deepEqual(parseSignupIntent(''), {});
});

test('a newer link wins key by key over what the tab already knew', () => {
  assert.deepEqual(
    mergeSignupIntent({ plan: 'pro', currency: 'eur', src: 'home' }, { plan: 'business' }),
    { plan: 'business', currency: 'eur', src: 'home' },
  );
});

test('the price is shown in the asked currency only when the plan price supports it', () => {
  assert.deepEqual(planInCurrency(pro, 'eur'), { ...pro, amount: 27, currency: 'eur' });
  assert.equal(planInCurrency(business, 'eur'), business);
  assert.equal(planInCurrency(pro, 'gbp'), pro);
  assert.equal(planInCurrency(pro, undefined), pro);
  // A price without currency options (an older API) stays as it is.
  const bare = { ...pro, currencies: undefined };
  assert.equal(planInCurrency(bare, 'eur'), bare);
});

test('Checkout is asked for a currency only when the plan price supports it', () => {
  assert.equal(checkoutCurrencyFor(pro, 'eur'), 'eur');
  assert.equal(checkoutCurrencyFor(pro, 'USD'), 'usd');
  assert.equal(checkoutCurrencyFor(business, 'eur'), undefined);
  assert.equal(checkoutCurrencyFor(pro, undefined), undefined);
  assert.equal(checkoutCurrencyFor(undefined, 'eur'), undefined);
});

test('attribution goes to the signup request only when the link carried some', () => {
  assert.deepEqual(signupAttribution({ src: 'pricing', placement: 'card' }), { src: 'pricing', placement: 'card' });
  assert.deepEqual(signupAttribution({ src: 'pricing' }), { src: 'pricing' });
  assert.equal(signupAttribution({ plan: 'pro' }), undefined);
});

test('the intent travels between sign-in and sign-up as a query string', () => {
  assert.equal(intentQuery({ plan: 'business', currency: 'eur', src: 'pricing', placement: 'card', lang: 'fr' }), '?plan=business&cur=EUR&src=pricing&placement=card');
  assert.equal(intentQuery({}), '');
  assert.deepEqual(parseSignupIntent(intentQuery({ plan: 'pro', currency: 'eur' })), { plan: 'pro', currency: 'eur' });
});

test('fr, de and es carry every auth, password, invite and billing string', () => {
  for (const [name, messages] of Object.entries({ fr, de, es })) {
    for (const ns of ['auth', 'password', 'invite', 'billing'] as const) {
      const missing = Object.keys(en[ns]).filter((key) => !(key in (messages[ns] ?? {})));
      assert.deepEqual(missing, [], `${name}.${ns} lacks ${missing.join(', ')}`);
    }
  }
});

test('placeholders survive translation', () => {
  const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const [name, messages] of Object.entries({ fr, de, es })) {
    for (const ns of ['auth', 'password', 'invite', 'billing'] as const) {
      for (const [key, value] of Object.entries(en[ns])) {
        const translated = (messages[ns] as Record<string, string> | undefined)?.[key];
        if (typeof translated !== 'string') continue;
        assert.equal(placeholders(translated), placeholders(value), `${name}.${ns}.${key}`);
      }
    }
  }
});
