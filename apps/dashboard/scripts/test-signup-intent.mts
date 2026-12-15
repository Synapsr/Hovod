#!/usr/bin/env tsx
/**
 * The site's signup link (`/signup?plan=&cur=&lang=&src=&placement=`): what is
 * read from it, what the tab keeps, how the prices are shown in the asked
 * currency, and which currency is passed on to Checkout. Plus the default
 * organization name, the administrator's reset command, and the auth strings
 * in the four complete languages.
 * Run with: node --import tsx --test apps/dashboard/scripts/test-signup-intent.mts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  billedInCurrency,
  defaultOrgName,
  intentQuery,
  mergeSignupIntent,
  offerCurrency,
  ORG_NAME_MAX,
  parseSignupIntent,
  planInCurrency,
  plansInCurrency,
  readSignupIntent,
  rememberSignupIntent,
  resolveOffer,
  signupAttribution,
} from '../src/lib/signup-intent.js';
import { resetCommand, shellArg } from '../src/lib/reset-command.js';
import { isPluralForms } from '../src/lib/i18n/plural.js';
import { en } from '../src/lib/i18n/messages/en/index.js';
import fr from '../src/lib/i18n/messages/fr/index.js';
import de from '../src/lib/i18n/messages/de/index.js';
import es from '../src/lib/i18n/messages/es/index.js';
import type { PlanInfo } from '../src/lib/types.js';

const pro: PlanInfo = {
  id: 'pro', name: 'Pro', amount: 29, currency: 'usd', currencies: { usd: 29, eur: 27 },
  limits: { encodingMinutes: 500, aiMinutes: 500, storageGb: 500, apiKeys: 5, members: 3, rateLimitPerMin: 300 },
};
const business: PlanInfo = {
  id: 'business', name: 'Business', amount: 99, currency: 'usd', currencies: { usd: 99 },
  limits: { encodingMinutes: 2000, aiMinutes: 2000, storageGb: 2000, apiKeys: 20, members: null, rateLimitPerMin: 600 },
};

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

test('every plan is shown in one currency: the asked one only when all plans support it', () => {
  const euroBusiness: PlanInfo = { ...business, currencies: { usd: 99, eur: 92 } };
  // Both support EUR: both shown in EUR, and Checkout asked for EUR.
  assert.equal(offerCurrency([pro, euroBusiness], 'EUR'), 'eur');
  assert.deepEqual(plansInCurrency([pro, euroBusiness], 'eur').map((p) => [p.currency, p.amount]), [['eur', 27], ['eur', 92]]);
  // Only Pro supports EUR: no mix (Pro in EUR, Business in USD), both in their own currency.
  assert.equal(offerCurrency([pro, business], 'eur'), undefined);
  assert.deepEqual(plansInCurrency([pro, business], 'eur').map((p) => [p.currency, p.amount]), [['usd', 29], ['usd', 99]]);
  // The price's own currency, an unknown one, none at all.
  assert.equal(offerCurrency([pro, business], 'USD'), 'usd');
  assert.equal(offerCurrency([pro, business], 'gbp'), undefined);
  assert.equal(offerCurrency([pro, business], undefined), undefined);
  assert.equal(offerCurrency([], 'eur'), undefined);
});

test('a "billed in" note names the shown currency only when the link asked for another', () => {
  assert.equal(billedInCurrency(plansInCurrency([pro, business], 'eur'), 'eur'), 'USD');
  assert.equal(billedInCurrency([pro], 'eur'), 'USD');
  assert.equal(billedInCurrency(plansInCurrency([pro], 'eur'), 'eur'), null);
  assert.equal(billedInCurrency([pro, business], 'usd'), null);
  assert.equal(billedInCurrency([pro, business], undefined), null);
  // Plans in different currencies: no single currency to name.
  assert.equal(billedInCurrency([pro, { ...business, currency: 'eur' }], 'gbp'), null);
});

test('a billing account locked to a currency is offered in it, whatever the link asked for', () => {
  const euroBusiness: PlanInfo = { ...business, currencies: { usd: 99, eur: 92 } };
  // Locked to EUR, no link currency: both plans in EUR, Checkout asked for EUR, the note names it.
  let offer = resolveOffer([pro, euroBusiness], undefined, 'eur');
  assert.deepEqual(offer.plans.map((p) => [p.currency, p.amount]), [['eur', 27], ['eur', 92]]);
  assert.equal(offer.currency, 'eur');
  assert.equal(offer.billedIn, 'EUR');
  // The link asked for USD: the lock still wins, and the note says so.
  offer = resolveOffer([pro, euroBusiness], 'usd', 'EUR');
  assert.deepEqual(offer.plans.map((p) => p.currency), ['eur', 'eur']);
  assert.equal(offer.currency, 'eur');
  assert.equal(offer.billedIn, 'EUR');
  // The link asked for the locked currency: nothing to point out.
  assert.equal(resolveOffer([pro, euroBusiness], 'eur', 'eur').billedIn, null);
  // Locked to USD (the prices' own) while the link asks for EUR: shown and charged in USD.
  offer = resolveOffer([pro, euroBusiness], 'eur', 'usd');
  assert.deepEqual(offer.plans.map((p) => [p.currency, p.amount]), [['usd', 29], ['usd', 99]]);
  assert.equal(offer.currency, 'usd');
  assert.equal(offer.billedIn, 'USD');
  assert.equal(resolveOffer([pro, euroBusiness], undefined, 'usd').billedIn, null);
  // A plan whose price lacks the locked currency is shown in its own, as Checkout charges it.
  offer = resolveOffer([pro, business], undefined, 'eur');
  assert.deepEqual(offer.plans.map((p) => [p.currency, p.amount]), [['eur', 27], ['usd', 99]]);
  assert.equal(offer.billedIn, null);
});

test('without a locked currency the offer follows the link, as before', () => {
  const euroBusiness: PlanInfo = { ...business, currencies: { usd: 99, eur: 92 } };
  for (const locked of [null, undefined, '']) {
    const offer = resolveOffer([pro, euroBusiness], 'eur', locked);
    assert.deepEqual(offer.plans.map((p) => p.currency), ['eur', 'eur']);
    assert.equal(offer.currency, 'eur');
    assert.equal(offer.billedIn, null);
  }
  const mixed = resolveOffer([pro, business], 'eur', null);
  assert.deepEqual(mixed.plans.map((p) => p.currency), ['usd', 'usd']);
  assert.equal(mixed.currency, undefined);
  assert.equal(mixed.billedIn, 'USD');
});

test('the tab keeps plan, currency and attribution, never the language', () => {
  const store = new Map<string, string>();
  const previous = (globalThis as { sessionStorage?: unknown }).sessionStorage;
  (globalThis as { sessionStorage?: unknown }).sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    assert.deepEqual(rememberSignupIntent('?plan=pro&cur=EUR&lang=fr&src=pricing'), { plan: 'pro', currency: 'eur', src: 'pricing' });
    assert.ok(![...store.values()].some((v) => v.includes('lang')));
    // Back on /signup without `lang` (after picking English): nothing brings French back.
    assert.deepEqual(rememberSignupIntent('?plan=pro&cur=EUR'), { plan: 'pro', currency: 'eur', src: 'pricing' });
    // Storage written by an earlier version with `lang` in it: still not applied.
    store.set('hovod_signup_intent', JSON.stringify({ plan: 'business', lang: 'fr' }));
    assert.deepEqual(readSignupIntent(), { plan: 'business' });
    assert.equal(rememberSignupIntent('').lang, undefined);
    // The incoming address still carries it for the page that applies it.
    assert.equal(parseSignupIntent('?lang=fr').lang, 'fr');
  } finally {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = previous;
  }
});

test('the default organization name fits the API limit and takes the name literally', () => {
  assert.equal(defaultOrgName("{name}'s workspace", '  Ada ', 'My workspace'), "Ada's workspace");
  assert.equal(defaultOrgName("{name}'s workspace", '   ', 'My workspace'), 'My workspace');
  // `$&`, `$'` and `$$` are replacement patterns for String#replace with a string.
  assert.equal(defaultOrgName('Arbeitsbereich von {name}', "A$&B$'C$$", 'x'), "Arbeitsbereich von A$&B$'C$$");
  const long = defaultOrgName('Arbeitsbereich von {name}', 'n'.repeat(255), 'x');
  assert.equal(long.length, ORG_NAME_MAX);
  // Never cut in the middle of a character made of two UTF-16 units.
  const emoji = defaultOrgName('{name}', 'a' + '😀'.repeat(200), 'x');
  assert.ok(emoji.length <= ORG_NAME_MAX);
  assert.ok(!/[\uD800-\uDBFF]$/.test(emoji));
});

test('the administrator reset command quotes the typed email', () => {
  assert.equal(resetCommand(''), 'docker exec hovod hovod-cli reset-password <email>');
  assert.equal(resetCommand(' ada@example.com '), 'docker exec hovod hovod-cli reset-password ada@example.com');
  assert.equal(resetCommand("o'brien@example.com"), "docker exec hovod hovod-cli reset-password 'o'\\''brien@example.com'");
  assert.equal(resetCommand('user@example.com; rm -rf ~'), "docker exec hovod hovod-cli reset-password 'user@example.com; rm -rf ~'");
  assert.equal(resetCommand('$(curl evil.test)@x.y'), "docker exec hovod hovod-cli reset-password '$(curl evil.test)@x.y'");
  // A pasted line break cannot end the command early.
  assert.equal(resetCommand('a@b.c\nreboot\r\n'), 'docker exec hovod hovod-cli reset-password a@b.creboot');
  assert.equal(resetCommand('a b@c.d\n; reboot'), "docker exec hovod hovod-cli reset-password 'a b@c.d; reboot'");
  assert.equal(shellArg('`id`@x.y'), "'`id`@x.y'");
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

test('placeholders survive translation, in every plural form', () => {
  const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join(',');
  const forms = (v: unknown): string[] => (typeof v === 'string' ? [v] : isPluralForms(v) ? Object.values(v).filter((x): x is string => typeof x === 'string') : []);
  for (const [name, messages] of Object.entries({ fr, de, es })) {
    for (const ns of ['auth', 'password', 'invite', 'billing', 'plans'] as const) {
      for (const [key, value] of Object.entries(en[ns])) {
        const expected = placeholders(forms(value)[0] ?? '');
        for (const translated of forms((messages[ns] as Record<string, unknown> | undefined)?.[key])) {
          assert.equal(placeholders(translated), expected, `${name}.${ns}.${key}`);
        }
      }
    }
  }
});

test('the trial summary is one plural message with {count} and {price}', () => {
  for (const [name, messages] of Object.entries({ en, fr, de, es })) {
    const entry = messages.auth?.summaryTrial;
    assert.ok(isPluralForms(entry), `${name}.auth.summaryTrial`);
    for (const form of Object.values(entry)) {
      assert.match(form as string, /\{count\}/);
      assert.match(form as string, /\{price\}/);
    }
  }
});

test('the streaming feature line says up to 8K, the top of the ladder', () => {
  for (const [name, messages] of Object.entries({ en, fr, de, es })) {
    assert.match(messages.plans?.featureStreaming ?? '', /8K/, name);
    assert.doesNotMatch(messages.plans?.featureStreaming ?? '', /1080p/, name);
  }
});
