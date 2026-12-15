#!/usr/bin/env tsx
/**
 * `syncSubscription()` mapping against a real (migrated) MySQL with a fake
 * Stripe client, plus the `/v1/auth/me`-facing entitlement after each sync.
 *
 *   HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/hovod_c_fresh \
 *     npx tsx apps/api/scripts/test-billing.mts
 *
 * Skips (exit 0) when HOVOD_TEST_DATABASE_URL is unset. The database must have
 * the migrations applied (run packages/db/scripts/test-migration-0004.mjs first).
 */
import { reportSkipped } from '../../../scripts/report-skipped.mjs';
import assert from 'node:assert/strict';

const DB_URL = process.env.HOVOD_TEST_DATABASE_URL;
if (!DB_URL) {
  reportSkipped('billing sync tests', 'HOVOD_TEST_DATABASE_URL not set');
  process.exit(0);
}

// Cloud-mode env with placeholders (no network call is made: Stripe is faked, Resend is stubbed).
Object.assign(process.env, {
  DATABASE_URL: DB_URL,
  S3_ENDPOINT: 'http://127.0.0.1:9000', S3_REGION: 'us-east-1', S3_BUCKET: 'hovod-vod',
  S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/hovod-vod',
  JWT_SECRET: 'x'.repeat(40),
  HOVOD_CLOUD: 'true', APP_URL: 'https://app.example.test',
  STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
  STRIPE_PRICE_PRO: 'price_pro_test', STRIPE_PRICE_BUSINESS: 'price_biz_test',
  RESEND_API_KEY: 're_placeholder', EMAIL_FROM: 'Hovod <no-reply@example.test>',
});

// Capture outgoing emails instead of hitting Resend.
const sentEmails: { to: string; subject: string }[] = [];
globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
  const body = JSON.parse(init?.body ?? '{}');
  sentEmails.push({ to: body.to?.[0], subject: body.subject });
  return new Response(JSON.stringify({ id: `email_${sentEmails.length}` }), { status: 200 });
}) as typeof fetch;

const { db, pool } = await import('../src/db.js');
const { users, organizations, usageMonthly, usageReservations, assets, trialClaims, checkoutReservations, GRACE_DAYS, PLAN_LIMITS, reserveUsage, settleUsage, releaseUsage, reserveStorage, commitUploadedSource, orgWriteRefusal, sweepExpiredUsageReservations, RESERVATION_SWEEP_AFTER_MS } = await import('@hovod/db');
const { and, eq, inArray } = await import('drizzle-orm');
const billing = await import('../src/services/billing.js');
const { getOrgEntitlement, clearEntitlementCache, LimitError } = await import('../src/services/entitlements.js');
const usage = await import('../src/services/usage.js');

/* ─── Fake Stripe ────────────────────────────────────────── */

type FakeSub = {
  id: string; status: string; customer: string; cancel_at_period_end: boolean;
  metadata?: Record<string, string>;
  items: { data: { price: { id: string }; current_period_end?: number }[] };
  current_period_end?: number;
  trial_start?: number | null;
};
const subs = new Map<string, FakeSub>();
/** Subscription ids whose next retrieve() answers the state read now, but only after a delay (a slow refresh). */
const slowRetrieves = new Map<string, number>();
/** Subscription ids whose retrieve() fails with a transient error (Stripe unreachable). */
const failingRetrieves = new Set<string>();
/** Session ids whose expire() fails with a transient error while the session stays open. */
const failingExpires = new Set<string>();
/** Lifetime of the next Checkout sessions (Stripe's default is 24 h). */
let sessionTtlSec = 86_400;
const transient = () => Object.assign(new Error('An error occurred with our connection to Stripe.'), { type: 'StripeConnectionError' });
/** Every Checkout / subscription-update call, with its idempotency key. */
const checkoutCreates: { params: Record<string, any>; idempotencyKey?: string }[] = [];
const subscriptionUpdates: { id: string; params: Record<string, any>; idempotencyKey?: string }[] = [];
/** Checkout sessions as Stripe holds them: open → complete | expired. */
type FakeSession = { id: string; url: string; status: 'open' | 'complete' | 'expired'; expires_at: number; subscription: string | null; client_reference_id: string; customer: string; currency: string; params: Record<string, any> };
const sessions = new Map<string, FakeSession>();
const sessionExpires: string[] = [];
/** Customers Stripe knows about, plus every create() call, so the tests can assert both. */
const customers = new Map<string, { id: string; deleted?: boolean; currency?: string | null }>();
const customerCreates: { email: string; idempotencyKey?: string; metadata?: Record<string, string> }[] = [];
/** Stripe replays an idempotency key for 24 h: the same customer comes back for the same key. */
const customerByKey = new Map<string, { id: string }>();
/** The next customers.retrieve() of `id` waits for `release` (a slow Stripe answer), then answers as Stripe does then. */
let customerGate: { id: string; reached: () => void; release: Promise<void> } | null = null;
const missing = (what: string, id: string) => Object.assign(new Error(`No such ${what}: ${id}`), { code: 'resource_missing', statusCode: 404 });
/** customers.retrieve() calls, per id. */
const customerRetrieves = new Map<string, number>();
/** Customer ids whose retrieve() fails with a transient error. */
const failingCustomers = new Set<string>();
const fakeStripe = {
  subscriptions: {
    retrieve: async (id: string) => {
      if (failingRetrieves.has(id)) throw transient();
      const sub = subs.get(id);
      if (!sub) throw missing('subscription', id);
      const snapshot = structuredClone(sub);
      const delay = slowRetrieves.get(id);
      if (delay) {
        slowRetrieves.delete(id);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      return snapshot;
    },
    list: async (params: { customer: string; status?: string; limit?: number }) => {
      const data = [...subs.values()].filter((sub) => sub.customer === params.customer).slice(0, params.limit ?? 10);
      return { data, has_more: false };
    },
    update: async (id: string, params: Record<string, any>, opts?: { idempotencyKey?: string }) => {
      subscriptionUpdates.push({ id, params, idempotencyKey: opts?.idempotencyKey });
      const sub = subs.get(id);
      if (!sub) throw missing('subscription', id);
      // trial_end: 'now' → Stripe invoices right away and the subscription turns active.
      const next = { ...sub, ...(params.trial_end === 'now' ? { status: 'active' } : {}) };
      subs.set(id, next);
      return next;
    },
  },
  // Pro can also be charged in euros (a currency option); Business only in its own currency.
  prices: {
    retrieve: async (id: string) => id === 'price_pro_test'
      ? { id, unit_amount: 2900, currency: 'usd', currency_options: { usd: { unit_amount: 2900 }, eur: { unit_amount: 2700 } } }
      : { id, unit_amount: 9900, currency: 'usd', currency_options: { usd: { unit_amount: 9900 } } },
  },
  checkout: {
    sessions: {
      create: async (params: Record<string, any>, opts?: { idempotencyKey?: string }) => {
        checkoutCreates.push({ params, idempotencyKey: opts?.idempotencyKey });
        const n = checkoutCreates.length;
        const session: FakeSession = {
          id: `cs_${n}`, url: `https://checkout.example.test/${n}`, status: 'open',
          expires_at: Math.floor(Date.now() / 1000) + sessionTtlSec, subscription: null,
          client_reference_id: params.client_reference_id, customer: params.customer, currency: params.currency ?? 'usd', params,
        };
        sessions.set(session.id, session);
        return { ...session };
      },
      retrieve: async (id: string) => {
        const session = sessions.get(id);
        if (!session) throw missing('checkout.session', id);
        return { ...session };
      },
      expire: async (id: string) => {
        if (failingExpires.has(id)) throw transient();
        const session = sessions.get(id);
        if (!session) throw missing('checkout.session', id);
        if (session.status !== 'open') throw new Error('Only Checkout Sessions with a status of open can be expired.');
        sessionExpires.push(id);
        session.status = 'expired';
        return { ...session };
      },
    },
  },
  customers: {
    retrieve: async (id: string) => {
      customerRetrieves.set(id, (customerRetrieves.get(id) ?? 0) + 1);
      if (failingCustomers.has(id)) throw transient();
      if (customerGate?.id === id) {
        const gate = customerGate;
        customerGate = null;
        gate.reached();
        await gate.release;
      }
      const found = customers.get(id);
      if (!found) {
        // Shape of the real error, including the test/live wording Stripe adds.
        const err = Object.assign(new Error(`No such customer: '${id}'; a similar object exists in test mode, but a live mode key was used to make this request.`), {
          type: 'StripeInvalidRequestError', code: 'resource_missing', statusCode: 404,
        });
        throw err;
      }
      return found;
    },
    create: async (params: { email: string; metadata?: Record<string, string> }, opts?: { idempotencyKey?: string }) => {
      customerCreates.push({ email: params.email, idempotencyKey: opts?.idempotencyKey, metadata: params.metadata });
      const replayed = opts?.idempotencyKey ? customerByKey.get(opts.idempotencyKey) : undefined;
      if (replayed) return { ...replayed };
      const created = { id: `cus_new${customerCreates.length}` };
      customers.set(created.id, created);
      if (opts?.idempotencyKey) customerByKey.set(opts.idempotencyKey, created);
      return { ...created };
    },
  },
};

/** The customer completes a Checkout session: Stripe creates its subscription. */
function completeSession(url: string, subId: string): FakeSession {
  const session = [...sessions.values()].find((x) => x.url === url)!;
  const trialDays = session.params.subscription_data?.trial_period_days;
  const nowSec = Math.floor(Date.now() / 1000);
  subs.set(subId, {
    id: subId, status: trialDays ? 'trialing' : 'active', customer: session.customer, cancel_at_period_end: false,
    metadata: session.params.subscription_data?.metadata, trial_start: trialDays ? nowSec : null,
    items: { data: [{ price: { id: session.params.line_items[0].price }, current_period_end: nowSec + (trialDays ?? 30) * 86_400 }] },
  });
  session.status = 'complete';
  session.subscription = subId;
  return session;
}
const openSessionsOf = (orgId: string) => [...sessions.values()].filter((x) => x.client_reference_id === orgId && x.status === 'open');

billing.setStripeClient(fakeStripe as never);

// Anchored to the real clock, not a literal date. `syncSubscription` takes the
// "now" it should write, but `getOrgEntitlement` reads the system clock, so a
// fixed NOW made the grace-window assertion pass for exactly GRACE_DAYS after
// the date was written and fail silently on every run after that.
// Truncated to the second: MySQL TIMESTAMP keeps no milliseconds, so a NOW with
// any would never match what comes back out.
const NOW = new Date(Math.floor(Date.now() / 1000) * 1000);
const PERIOD_END = Math.floor((NOW.getTime() + 30 * 86_400_000) / 1000);

/* ─── Fixture ────────────────────────────────────────────── */

async function cleanup() {
  await pool.query('DELETE FROM users WHERE email LIKE ?', ['%@bt-invite.example.test']);
  await pool.query('DELETE FROM assets WHERE id LIKE ?', ['bt_%']);
  await pool.query('DELETE FROM organizations WHERE id LIKE ?', ['bt_%']);
  await pool.query('DELETE FROM trial_claims WHERE owner_id LIKE ?', ['bt_%']);
  await pool.query('DELETE FROM users WHERE id LIKE ?', ['bt_%']);
  await pool.query('DELETE FROM stripe_events WHERE id LIKE ?', ['evt_bt_%']);
}
await cleanup();
await db.insert(users).values({ id: 'bt_u1', email: 'owner@example.test', passwordHash: 'h', name: 'Owner' });
await db.insert(organizations).values({ id: 'bt_o1', name: 'Acme', slug: 'bt-acme', ownerId: 'bt_u1', plan: 'pro', stripeCustomerId: 'cus_bt1' });

async function org(id = 'bt_o1') {
  clearEntitlementCache();
  const [row] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
  return row;
}

let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ok   ${label}`); };

/* 1. active (period end on the item, as in recent API versions) */
subs.set('sub_bt1', { id: 'sub_bt1', status: 'active', customer: 'cus_bt1', cancel_at_period_end: false, metadata: { orgId: 'bt_o1' }, items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: PERIOD_END }] } });
let r = await billing.syncSubscription('sub_bt1', NOW);
assert.equal(r?.orgId, 'bt_o1'); assert.equal(r?.activated, true);
let o = await org();
assert.equal(o.subscriptionStatus, 'active'); assert.equal(o.plan, 'pro'); assert.equal(o.stripeSubscriptionId, 'sub_bt1'); assert.equal(o.stripePriceId, 'price_pro_test');
assert.equal(o.currentPeriodEnd?.toISOString(), new Date(PERIOD_END * 1000).toISOString());
assert.equal(o.activatedAt?.toISOString(), NOW.toISOString()); assert.equal(o.graceUntil, null); assert.equal(o.cancelAtPeriodEnd, 0);
ok('active → status/plan/price/period_end/activated_at mirrored (found via metadata.orgId)');
assert.equal((await getOrgEntitlement('bt_o1')).mode, 'active'); ok('entitlement active');
const [owner] = await db.select({ v: users.emailVerifiedAt }).from(users).where(eq(users.id, 'bt_u1'));
assert.ok(owner.v); ok('owner email_verified_at set at activation');
assert.deepEqual(sentEmails.map((e) => e.subject), ['Welcome to Hovod — your subscription is active']); ok('welcome email sent once');

/* 2. business price via legacy top-level current_period_end, cancel_at_period_end */
subs.set('sub_bt1', { ...subs.get('sub_bt1')!, cancel_at_period_end: true, items: { data: [{ price: { id: 'price_biz_test' } }] }, current_period_end: PERIOD_END + 86_400 });
r = await billing.syncSubscription('sub_bt1', NOW);
o = await org();
assert.equal(o.plan, 'business'); assert.equal(o.cancelAtPeriodEnd, 1);
assert.equal(o.currentPeriodEnd?.toISOString(), new Date((PERIOD_END + 86_400) * 1000).toISOString());
assert.equal(r?.activated, false); assert.equal(o.activatedAt?.toISOString(), NOW.toISOString());
ok('plan switch → business, cancel_at_period_end, legacy current_period_end, activated_at untouched');
assert.equal(sentEmails.length, 1); ok('no second welcome email');

/* 3. past_due → grace_until = now + 7 d, stable on re-sync */
subs.set('sub_bt1', { ...subs.get('sub_bt1')!, status: 'past_due', cancel_at_period_end: false });
r = await billing.syncSubscription('sub_bt1', NOW);
o = await org();
assert.equal(o.subscriptionStatus, 'past_due');
assert.equal(o.graceUntil?.toISOString(), new Date(NOW.getTime() + GRACE_DAYS * 86_400_000).toISOString());
assert.equal(r?.becamePastDue, true);
ok('past_due → grace_until = now + 7 days');
assert.equal((await getOrgEntitlement('bt_o1')).mode, 'grace'); ok('entitlement grace (inside the window)');
assert.equal(sentEmails.at(-1)?.subject, 'Payment failed for Acme'); ok('payment-failed email sent');
const later = new Date(NOW.getTime() + 2 * 86_400_000);
r = await billing.syncSubscription('sub_bt1', later);
o = await org();
assert.equal(o.graceUntil?.toISOString(), new Date(NOW.getTime() + GRACE_DAYS * 86_400_000).toISOString());
assert.equal(r?.becamePastDue, false);
ok('re-sync while past_due keeps the original grace deadline and sends no new email');
assert.equal(sentEmails.length, 2);

/* 4. recovery → grace cleared */
subs.set('sub_bt1', { ...subs.get('sub_bt1')!, status: 'active' });
await billing.syncSubscription('sub_bt1', later);
o = await org();
assert.equal(o.subscriptionStatus, 'active'); assert.equal(o.graceUntil, null);
ok('payment recovered → active, grace_until cleared');

/* 5. unknown price → plan kept, status still applied */
subs.set('sub_bt1', { ...subs.get('sub_bt1')!, items: { data: [{ price: { id: 'price_unknown' }, current_period_end: PERIOD_END }] } });
await billing.syncSubscription('sub_bt1', later);
o = await org();
assert.equal(o.plan, 'business'); assert.equal(o.stripePriceId, 'price_unknown');
ok('unknown price → current plan kept (logged), price id recorded');

/* 6. canceled → readonly + email */
subs.set('sub_bt1', { ...subs.get('sub_bt1')!, status: 'canceled', items: { data: [{ price: { id: 'price_biz_test' } }] } });
r = await billing.syncSubscription('sub_bt1', later);
o = await org();
assert.equal(o.subscriptionStatus, 'canceled'); assert.equal(r?.becameCanceled, true);
assert.equal((await getOrgEntitlement('bt_o1')).mode, 'readonly'); ok('canceled → readonly');
assert.equal(sentEmails.at(-1)?.subject, 'Your Hovod subscription for Acme has ended'); ok('canceled email sent');

/* 7. lookup by customer id when metadata and subscription id are unknown */
await db.insert(users).values({ id: 'bt_u2', email: 'two@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ id: 'bt_o2', name: 'Two', slug: 'bt-two', ownerId: 'bt_u2', plan: 'pro', stripeCustomerId: 'cus_bt2' });
subs.set('sub_bt2', { id: 'sub_bt2', status: 'trialing', customer: 'cus_bt2', cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: PERIOD_END }] } });
r = await billing.syncSubscription('sub_bt2', NOW);
assert.equal(r?.orgId, 'bt_o2'); assert.equal((await org('bt_o2')).subscriptionStatus, 'trialing');
assert.equal((await getOrgEntitlement('bt_o2')).mode, 'active');
ok('org resolved through stripe_customer_id; trialing → active entitlement');

/* 8. orphan subscription → null, no throw */
subs.set('sub_none', { id: 'sub_none', status: 'active', customer: 'cus_nobody', cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro_test' } }] } });
assert.equal(await billing.syncSubscription('sub_none', NOW), null); ok('subscription without an org → null (logged, not thrown)');

/* 9. event bookkeeping */
assert.equal(await billing.claimStripeEvent('evt_bt_1', 'invoice.paid'), true);
assert.equal(await billing.claimStripeEvent('evt_bt_1', 'invoice.paid'), false);
await billing.releaseStripeEvent('evt_bt_1');
assert.equal(await billing.claimStripeEvent('evt_bt_1', 'invoice.paid'), true);
ok('stripe_events claim/duplicate/release');

assert.equal(billing.subscriptionIdOfEvent({ type: 'invoice.paid', data: { object: { parent: { subscription_details: { subscription: 'sub_x' } } } } } as never), 'sub_x');
assert.equal(billing.subscriptionIdOfEvent({ type: 'invoice.paid', data: { object: { subscription: { id: 'sub_y' } } } } as never), 'sub_y');
assert.equal(billing.subscriptionIdOfEvent({ type: 'checkout.session.completed', data: { object: { subscription: 'sub_z' } } } as never), 'sub_z');
assert.equal(billing.subscriptionIdOfEvent({ type: 'customer.created', data: { object: {} } } as never), null);
ok('subscription id extracted from checkout / subscription / invoice (old and new shapes) events');

/* 10. The Stripe customer is resolved under the checkout locks */
await db.insert(users).values([
  { id: 'bt_u85', email: 'eightyfive@example.test', passwordHash: 'h' },
  { id: 'bt_u86', email: 'eightysix@example.test', passwordHash: 'h' },
  { id: 'bt_u87', email: 'eightyseven@example.test', passwordHash: 'h' },
]);
await db.insert(organizations).values([
  { id: 'bt_o85', name: 'Known', slug: 'bt-known', ownerId: 'bt_u85', plan: 'pro', stripeCustomerId: 'cus_live_ok' },
  // The test → live case: the customer and the (ended) subscription were recorded in test mode.
  { id: 'bt_o86', name: 'Stale', slug: 'bt-stale', ownerId: 'bt_u86', plan: 'pro', stripeCustomerId: 'cus_stale_test_mode', stripeSubscriptionId: 'sub_stale', subscriptionStatus: 'canceled', activatedAt: NOW },
  { id: 'bt_o87', name: 'First', slug: 'bt-first', ownerId: 'bt_u87', plan: 'pro' },
]);
customers.set('cus_live_ok', { id: 'cus_live_ok' });
const before = customerCreates.length;
await billing.startCheckout({ id: 'bt_o85', name: 'Known', stripeCustomerId: 'cus_live_ok', ownerId: 'bt_u85' }, 'pro', { email: 'eightyfive@example.test', userId: 'bt_u85' }, { trialDays: 0 });
assert.equal(customerCreates.length, before);
assert.equal(checkoutCreates.at(-1)!.params.customer, 'cus_live_ok');
ok('known customer reused, no second customer created');

const stale = await billing.startCheckout({ id: 'bt_o86', name: 'Stale', stripeCustomerId: 'cus_stale_test_mode', ownerId: 'bt_u86' }, 'business', { email: 'eightysix@example.test', userId: 'bt_u86' }, { trialDays: 14 });
assert.equal(customerCreates.length, before + 1);
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o86:cus_stale_test_mode');
const [replaced] = await db.select().from(organizations).where(eq(organizations.id, 'bt_o86'));
assert.notEqual(replaced.stripeCustomerId, 'cus_stale_test_mode');
assert.equal(checkoutCreates.at(-1)!.params.customer, replaced.stripeCustomerId);
ok('customer missing in this mode → replaced under the lock instead of a 502, idempotency key discriminated by the stale id');
assert.equal(replaced.stripeSubscriptionId, 'sub_stale'); assert.equal(replaced.subscriptionStatus, 'canceled');
assert.equal(replaced.plan, 'business'); assert.ok(replaced.activatedAt);
assert.equal(stale.trial, false);
ok('the subscription mirror is never cleared by a replacement: its history still refuses a second trial');

await billing.startCheckout({ id: 'bt_o87', name: 'First', stripeCustomerId: null, ownerId: 'bt_u87' }, 'pro', { email: 'eightyseven@example.test', userId: 'bt_u87' }, { trialDays: 0 });
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o87');
ok('first customer of an org keeps the plain idempotency key');

/* 11. Checkout with the free trial (card required, cancel when no card at the end) */
await cleanup();
await db.insert(users).values([
  { id: 'bt_u1', email: 'owner@example.test', passwordHash: 'h', name: 'Owner' },
  { id: 'bt_u3', email: 'new@example.test', passwordHash: 'h', name: 'New' },
  { id: 'bt_u5', email: 'nodays@example.test', passwordHash: 'h', name: 'No days' },
  { id: 'bt_u6', email: 'returning@example.test', passwordHash: 'h', name: 'Returning' },
  { id: 'bt_u9', email: 'other@example.test', passwordHash: 'h', name: 'Other' },
]);
// bt_o1: an org of bt_u1 that already had a (now canceled) subscription.
await db.insert(organizations).values([
  { id: 'bt_o1', name: 'Acme', slug: 'bt-acme', ownerId: 'bt_u1', plan: 'pro', stripeCustomerId: 'cus_bt1', stripeSubscriptionId: 'sub_bt1', subscriptionStatus: 'canceled', activatedAt: NOW },
  { id: 'bt_o3', name: 'Fresh', slug: 'bt-fresh', ownerId: 'bt_u3', stripeCustomerId: 'cus_bt3' },
  { id: 'bt_o4', name: 'Second', slug: 'bt-second', ownerId: 'bt_u1', stripeCustomerId: 'cus_bt4' },
  { id: 'bt_o5', name: 'No days', slug: 'bt-nodays', ownerId: 'bt_u5', stripeCustomerId: 'cus_bt5' },
  { id: 'bt_o6', name: 'Back', slug: 'bt-back', ownerId: 'bt_u6', stripeCustomerId: 'cus_bt6' },
  { id: 'bt_o9', name: 'Other', slug: 'bt-other', ownerId: 'bt_u9', stripeCustomerId: 'cus_bt9' },
]);
for (const id of ['cus_bt3', 'cus_bt4', 'cus_bt5', 'cus_bt6', 'cus_bt9']) customers.set(id, { id });
subs.delete('sub_bt1');
const freshOrg = { id: 'bt_o3', name: 'Fresh', stripeCustomerId: 'cus_bt3', ownerId: 'bt_u3' };
const contact3 = { email: 'new@example.test', userId: 'bt_u3' };

let started = await billing.startCheckout(freshOrg, 'pro', contact3, { trialDays: 14 });
assert.equal(started.trial, true);
assert.equal(started.url, `https://checkout.example.test/${checkoutCreates.length}`);
let call = checkoutCreates.at(-1)!;
assert.equal(call.params.mode, 'subscription');
assert.equal(call.params.customer, 'cus_bt3');
assert.equal(call.params.payment_method_collection, 'always');
assert.deepEqual(call.params.payment_method_types, ['card']);
assert.deepEqual(call.params.line_items, [{ price: 'price_pro_test', quantity: 1 }]);
assert.deepEqual(call.params.subscription_data, {
  metadata: { orgId: 'bt_o3' },
  trial_period_days: 14,
  trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
});
assert.match(call.idempotencyKey ?? '', /^checkout:bt_o3:pro:trial14:[0-9a-f-]{36}$/);
ok('first checkout: 14-day trial, card-only, card always collected, cancel without a card');

const createsBefore = checkoutCreates.length;
const again = await billing.startCheckout(freshOrg, 'pro', contact3, { trialDays: 14 });
assert.equal(again.url, started.url); assert.equal(again.trial, true);
assert.equal(checkoutCreates.length, createsBefore);
ok('a second click reuses the open session instead of creating another one');

const noDays = await billing.startCheckout({ id: 'bt_o5', name: 'No days', stripeCustomerId: 'cus_bt5', ownerId: 'bt_u5' }, 'pro', { email: 'nodays@example.test', userId: 'bt_u5' }, { trialDays: 0 });
call = checkoutCreates.at(-1)!;
assert.equal(noDays.trial, false);
assert.deepEqual(call.params.subscription_data, { metadata: { orgId: 'bt_o5' } });
assert.equal(call.params.payment_method_collection, 'always');
assert.equal(call.params.payment_method_types, undefined);
assert.match(call.idempotencyKey ?? '', /^checkout:bt_o5:pro:paid:/);
ok('STRIPE_TRIAL_DAYS=0 → plain checkout');

/* 12. One trial per org and per owner */
assert.equal(await billing.trialEligibleInDb('bt_o3', ['bt_u3']), true, 'its own reservation does not count against the org');
assert.equal(await billing.trialEligibleInDb('bt_o1', ['bt_u1']), false);
assert.equal(await billing.trialEligibleInDb('bt_o4', ['bt_u1']), false, 'the owner already subscribed with another org');

started = await billing.startCheckout({ id: 'bt_o4', name: 'Second', stripeCustomerId: 'cus_bt4', ownerId: 'bt_u1' }, 'business', { email: 'owner@example.test', userId: 'bt_u1' }, { trialDays: 14 });
call = checkoutCreates.at(-1)!;
assert.equal(started.trial, false);
assert.equal(call.params.subscription_data.trial_period_days, undefined);
assert.equal(call.params.subscription_data.trial_settings, undefined);
ok('second trial refused: the owner already had a subscription on another org (database)');

started = await billing.startCheckout({ id: 'bt_o9', name: 'Other', stripeCustomerId: 'cus_bt9', ownerId: 'bt_u9' }, 'pro', { email: 'owner@example.test', userId: 'bt_u1' }, { trialDays: 14 });
assert.equal(started.trial, false);
assert.equal(checkoutCreates.at(-1)!.params.subscription_data.trial_period_days, undefined);
ok('second trial refused: the user starting the checkout already had a subscription');

// No trace in our database, but the Stripe customer already had one (canceled).
subs.set('sub_bt6_old', { id: 'sub_bt6_old', status: 'canceled', customer: 'cus_bt6', cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro_test' } }] } });
assert.equal(await billing.trialEligibleInDb('bt_o6', ['bt_u6']), true);
started = await billing.startCheckout({ id: 'bt_o6', name: 'Back', stripeCustomerId: 'cus_bt6', ownerId: 'bt_u6' }, 'pro', { email: 'returning@example.test', userId: 'bt_u6' }, { trialDays: 14 });
assert.equal(started.trial, false);
ok('second trial refused: the Stripe customer already had a subscription');

/* 12b. The trial is reserved until Stripe settles the session, across plans, orgs, retries */
await db.insert(users).values([
  { id: 'bt_u7', email: 'seven@example.test', passwordHash: 'h' },
  { id: 'bt_u10', email: 'ten@example.test', passwordHash: 'h' },
  { id: 'bt_u12', email: 'twelve@example.test', passwordHash: 'h' },
  { id: 'bt_u14', email: 'fourteen@example.test', passwordHash: 'h' },
  { id: 'bt_u16', email: 'sixteen@example.test', passwordHash: 'h' },
  { id: 'bt_u18', email: 'eighteen@example.test', passwordHash: 'h' },
]);
const mkOrg = (id: string, ownerId: string) => ({ id, name: id, slug: id.replace('_', '-'), ownerId, stripeCustomerId: `cus_${id.slice(3)}` });
await db.insert(organizations).values([
  mkOrg('bt_o7', 'bt_u7'), mkOrg('bt_o8', 'bt_u7'), mkOrg('bt_o10', 'bt_u10'), mkOrg('bt_o11', 'bt_u10'),
  mkOrg('bt_o12', 'bt_u12'), mkOrg('bt_o13', 'bt_u12'), mkOrg('bt_o14', 'bt_u14'),
  mkOrg('bt_o16', 'bt_u16'), mkOrg('bt_o17', 'bt_u16'), mkOrg('bt_o18', 'bt_u18'),
]);
for (const n of ['o7', 'o8', 'o10', 'o11', 'o12', 'o13', 'o14', 'o16', 'o17', 'o18']) customers.set(`cus_${n}`, { id: `cus_${n}` });
const billingOrg = (id: string, ownerId: string) => ({ id, name: id, stripeCustomerId: `cus_${id.slice(3)}`, ownerId });
const contactOf = (userId: string) => ({ email: `${userId}@example.test`, userId });

// One owner: org A on Pro, then A on Business, then org B on Business — no Checkout completed yet.
const aPro = await billing.startCheckout(billingOrg('bt_o7', 'bt_u7'), 'pro', contactOf('bt_u7'), { trialDays: 14 });
const aBiz = await billing.startCheckout(billingOrg('bt_o7', 'bt_u7'), 'business', contactOf('bt_u7'), { trialDays: 14 });
assert.equal(aPro.trial, true); assert.equal(aBiz.trial, true);
assert.notEqual(aBiz.url, aPro.url);
assert.ok(sessionExpires.includes([...sessions.values()].find((x) => x.url === aPro.url)!.id), 'the Pro session was expired at Stripe');
assert.equal(openSessionsOf('bt_o7').length, 1);
ok('changing plan expires the open session first: one open Checkout per org');

const bBiz = await billing.startCheckout(billingOrg('bt_o8', 'bt_u7'), 'business', contactOf('bt_u7'), { trialDays: 14 });
assert.equal(bBiz.trial, false);
assert.equal(checkoutCreates.at(-1)!.params.subscription_data.trial_period_days, undefined);
ok('a second org of the same owner gets no trial while the first one holds it (open session)');

const createsBeforeRefusal = checkoutCreates.length;
await assert.rejects(
  billing.startCheckout(billingOrg('bt_o8', 'bt_u7'), 'pro', contactOf('bt_u7'), { trialDays: 14, expectTrial: true }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'trial_unavailable',
);
assert.equal(checkoutCreates.length, createsBeforeRefusal);
ok('a paywall that promised a trial gets 409 trial_unavailable instead of a paid Checkout');

const completed7 = completeSession(aBiz.url, 'sub_bt7');
await billing.syncSubscription('sub_bt7', NOW, { checkout: { orgId: 'bt_o7', sessionId: completed7.id } });
const [claim7] = await db.select().from(trialClaims).where(eq(trialClaims.ownerId, 'bt_u7'));
assert.ok(claim7.consumedAt); assert.equal(claim7.orgId, 'bt_o7');
assert.equal((await org('bt_o7')).subscriptionStatus, 'trialing');
const [checkout7] = await db.select().from(checkoutReservations).where(eq(checkoutReservations.orgId, 'bt_o7'));
assert.equal(checkout7.sessionId, completed7.id); assert.equal(checkout7.status, 'mirrored'); assert.equal(checkout7.subscriptionId, 'sub_bt7');
ok('completing the trial Checkout consumes the owner\'s trial; the org\'s checkout is mirrored');

// Abandoned: Stripe expires the session at its expiry; only then is the reservation released.
// A's trial session lives 2 s here; B, opened meanwhile, gets a paid session.
sessionTtlSec = 2;
const abandoned = await billing.startCheckout(billingOrg('bt_o10', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
sessionTtlSec = 86_400;
assert.equal(abandoned.trial, true);
const paidB = await billing.startCheckout(billingOrg('bt_o11', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
assert.equal(paidB.trial, false);
assert.equal(await billing.trialEligibleInDb('bt_o11', ['bt_u10']), false, 'A\'s open trial session holds the trial');
const reusedB = await billing.startCheckout(billingOrg('bt_o11', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
assert.equal(reusedB.url, paidB.url); assert.equal(reusedB.trial, false);
ok('while another org\'s trial session is open, the paid session is reused');
await new Promise((resolve) => setTimeout(resolve, 2_200));
[...sessions.values()].find((x) => x.url === abandoned.url)!.status = 'expired';
assert.equal(await billing.trialEligibleInDb('bt_o11', ['bt_u10']), true, 'a claim past its session expiry no longer counts');
ok('/me reports the trial available again once the other org\'s session is past its expiry');
const retried = await billing.startCheckout(billingOrg('bt_o11', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
assert.equal(retried.trial, true);
assert.notEqual(retried.url, paidB.url);
assert.equal([...sessions.values()].find((x) => x.url === paidB.url)!.status, 'expired', 'the paid offer was expired at Stripe first');
assert.equal(openSessionsOf('bt_o11').length, 1);
const [claim10] = await db.select().from(trialClaims).where(eq(trialClaims.ownerId, 'bt_u10'));
assert.equal(claim10.orgId, 'bt_o11'); assert.equal(claim10.consumedAt, null);
ok('an expired owner claim is reconciled before a paid offer is reused: the paid session gives way to a trial');

// Concurrent: two orgs of one owner, two plans of one org.
const parallelOrgs = await Promise.all([
  billing.startCheckout(billingOrg('bt_o12', 'bt_u12'), 'pro', contactOf('bt_u12'), { trialDays: 14 }),
  billing.startCheckout(billingOrg('bt_o13', 'bt_u12'), 'pro', contactOf('bt_u12'), { trialDays: 14 }),
]);
assert.equal(parallelOrgs.filter((x) => x.trial).length, 1);
ok('two simultaneous checkouts for two orgs of one owner: exactly one trial');
await Promise.all([
  billing.startCheckout(billingOrg('bt_o14', 'bt_u14'), 'pro', contactOf('bt_u14'), { trialDays: 14 }),
  billing.startCheckout(billingOrg('bt_o14', 'bt_u14'), 'business', contactOf('bt_u14'), { trialDays: 14 }),
]);
assert.equal(openSessionsOf('bt_o14').length, 1);
ok('two simultaneous checkouts for two plans of one org: one open session');

// The marker outlives the org and the customer it was claimed with.
await pool.query('DELETE FROM organizations WHERE id = ?', ['bt_o8']);
await pool.query('UPDATE organizations SET stripe_subscription_id = NULL, subscription_status = NULL, activated_at = NULL, stripe_customer_id = NULL WHERE id = ?', ['bt_o7']);
assert.equal(await billing.trialEligibleInDb('bt_o7', ['bt_u7']), false);
ok('a consumed trial stays consumed when the subscription and customer traces are gone');

// Stripe history is read on every customer the owner had, not only the new org's.
subs.set('sub_bt16_old', { id: 'sub_bt16_old', status: 'canceled', customer: 'cus_o16', cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro_test' } }] } });
assert.equal((await billing.startCheckout(billingOrg('bt_o17', 'bt_u16'), 'pro', contactOf('bt_u16'), { trialDays: 14 })).trial, false);
ok('a subscription on another customer of the same owner refuses the trial');

// A session paid meanwhile is mirrored instead of opening a second subscription.
const paid = await billing.startCheckout(billingOrg('bt_o18', 'bt_u18'), 'pro', contactOf('bt_u18'), { trialDays: 0 });
completeSession(paid.url, 'sub_bt18');
await assert.rejects(
  billing.startCheckout(billingOrg('bt_o18', 'bt_u18'), 'business', contactOf('bt_u18'), { trialDays: 0 }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'already_subscribed',
);
assert.equal((await org('bt_o18')).stripeSubscriptionId, 'sub_bt18');
assert.equal(openSessionsOf('bt_o18').length, 0);
ok('a session completed meanwhile is mirrored and no second Checkout is opened');

/* 13. Trialing → trial limits and trial.endsAt; conversion → plan limits */
const TRIAL_END = Math.floor((NOW.getTime() + 14 * 86_400_000) / 1000);
subs.set('sub_bt3', { id: 'sub_bt3', status: 'trialing', customer: 'cus_bt3', cancel_at_period_end: false, metadata: { orgId: 'bt_o3' }, items: { data: [{ price: { id: 'price_biz_test' }, current_period_end: TRIAL_END }] } });
const emailsBefore = sentEmails.length;
r = await billing.syncSubscription('sub_bt3', NOW);
assert.equal(r?.activated, true);
let ent = await getOrgEntitlement('bt_o3');
assert.equal(ent.mode, 'active'); assert.equal(ent.plan, 'business');
assert.deepEqual({ ...ent.limits }, { ...PLAN_LIMITS.trial });
assert.equal(ent.trial?.endsAt?.toISOString(), new Date(TRIAL_END * 1000).toISOString());
ok('trialing → active entitlement, trial limits, trial.endsAt = Stripe period end');
assert.equal(sentEmails.length, emailsBefore + 1);
assert.equal(sentEmails.at(-1)?.subject, 'Welcome to Hovod — your free trial has started');
ok('welcome email announces the trial');
assert.equal(await billing.trialEligibleInDb('bt_o3', ['bt_u3']), false);
ok('an org on its trial is no longer eligible for another one');

/* 14. API limit checks under trial: minutes count over the whole trial */
const thisMonth = NOW.toISOString().slice(0, 7);
const lastMonth = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
await db.insert(usageMonthly).values([
  { orgId: 'bt_o3', month: lastMonth, encodingSec: 100 * 60, aiSec: 0 },
  { orgId: 'bt_o3', month: thisMonth, encodingSec: 30 * 60, aiSec: 0 },
]);
let summary = await usage.getUsageSummary('bt_o3', ent);
assert.equal(summary.period, 'trial'); assert.equal(summary.encodingMinutes, 130);
ok('usage while trialing sums every month (130 min)');
await assert.rejects(usage.assertCanStartEncoding('bt_o3', ent), (err: unknown) => {
  assert.ok(err instanceof LimitError);
  assert.equal((err as InstanceType<typeof LimitError>).statusCode, 402);
  assert.equal((err as InstanceType<typeof LimitError>).code, 'encoding_limit');
  assert.equal((err as Error).message, 'Free-trial encoding quota reached (120 min). This is a free-trial limit: start your paid subscription now to lift it.');
  return true;
});
ok('402 encoding_limit names the trial and how to lift it');
assert.match(usage.countLimitMessage('api_keys', ent, ent.limits!.apiKeys!), /^Free-trial API key limit reached \(2 keys\)\. This is a free-trial limit/);
assert.match(usage.countLimitMessage('members', ent, ent.limits!.members!), /^Free-trial member limit reached \(2, pending invitations included\)\./);
assert.match(usage.countLimitMessage('api_keys', { plan: 'pro', trial: null }, 5), /^API key limit reached \(5 keys on the pro plan\)/);
ok('API key / member 402 messages worded for the trial');

/* 15. Start paying now: bound to the org, re-read, trial_end=now → active, plan limits */
const updatesBefore = subscriptionUpdates.length;
await assert.rejects(
  billing.endTrialNow({ id: 'bt_o4', stripeCustomerId: 'cus_bt4', stripeSubscriptionId: 'sub_bt3' }, 'business'),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'subscription_mismatch',
);
assert.equal(subscriptionUpdates.length, updatesBefore);
ok('a subscription of another organization is never converted');

r = await billing.endTrialNow({ id: 'bt_o3', stripeCustomerId: 'cus_bt3', stripeSubscriptionId: 'sub_bt3' }, 'business');
assert.equal(subscriptionUpdates.length, updatesBefore + 1);
assert.equal(subscriptionUpdates.at(-1)?.params.trial_end, 'now');
assert.equal(subscriptionUpdates.at(-1)?.idempotencyKey, 'end-trial:sub_bt3:price_biz_test');
assert.equal(r?.status, 'active'); assert.equal(r?.activated, false);
ent = await getOrgEntitlement('bt_o3');
assert.equal(ent.mode, 'active'); assert.equal(ent.trial, null);
assert.deepEqual({ ...ent.limits }, { ...PLAN_LIMITS.business });
ok('end of trial → business limits apply, trial cleared');
summary = await usage.getUsageSummary('bt_o3', ent);
assert.equal(summary.period, 'month'); assert.equal(summary.encodingMinutes, 30);
await usage.assertCanStartEncoding('bt_o3', ent);
ok('after the trial, usage is monthly again and encoding is allowed');
assert.equal(sentEmails.length, emailsBefore + 1); ok('no second welcome email at conversion');

await assert.rejects(
  billing.endTrialNow({ id: 'bt_o3', stripeCustomerId: 'cus_bt3', stripeSubscriptionId: 'sub_bt3' }, 'business'),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'not_trialing',
);
assert.equal(subscriptionUpdates.length, updatesBefore + 1);
ok('a subscription Stripe no longer reports as trialing is not updated again');

/* 16. Route: the org in the path is converted, never the session's current org */
const Fastify = (await import('fastify')).default;
const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
const { billingRoutes } = await import('../src/routes/billing.js');
const { orgRoutes } = await import('../src/routes/orgs.js');
const { invitationRoutes } = await import('../src/routes/invitations.js');
const { hashToken, authRoutes } = await import('../src/routes/auth.js');
const { orgMembers, orgInvitations } = await import('@hovod/db');
const app = Fastify();
registerErrorHandler(app);
app.addHook('onRequest', async (request) => {
  const h = request.headers as Record<string, string | undefined>;
  (request as { userId?: string }).userId = h['x-user'];
  (request as { orgId?: string }).orgId = h['x-org'];
  // A real session also carries the id of its membership in that org, which
  // API key creation and invitations check against the locked row.
  if (h['x-user'] && h['x-org']) {
    const [member] = await db.select({ id: orgMembers.id }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, h['x-org']), eq(orgMembers.userId, h['x-user']))).limit(1);
    (request as { memberId?: string }).memberId = member?.id;
  }
});
await app.register(billingRoutes);
await app.register(orgRoutes);
await app.register(invitationRoutes);
await app.register(authRoutes);
await app.ready();

await db.insert(users).values([
  { id: 'bt_u20', email: 'twenty@example.test', passwordHash: 'h' },
  { id: 'bt_u22', email: 'member@example.test', passwordHash: 'h' },
]);
await db.insert(organizations).values([
  { ...mkOrg('bt_o20', 'bt_u20'), plan: 'pro', stripeSubscriptionId: 'sub_bt20', subscriptionStatus: 'trialing', activatedAt: NOW },
  { ...mkOrg('bt_o21', 'bt_u20'), plan: 'business', stripeSubscriptionId: 'sub_bt21', subscriptionStatus: 'trialing', activatedAt: NOW },
]);
await db.insert(orgMembers).values([
  { id: 'bt_m1', orgId: 'bt_o20', userId: 'bt_u20', role: 'owner' },
  { id: 'bt_m2', orgId: 'bt_o21', userId: 'bt_u20', role: 'owner' },
  { id: 'bt_m3', orgId: 'bt_o21', userId: 'bt_u22', role: 'member' },
]);
for (const [id, orgId, price] of [['sub_bt20', 'bt_o20', 'price_pro_test'], ['sub_bt21', 'bt_o21', 'price_biz_test']] as const) {
  subs.set(id, { id, status: 'trialing', customer: `cus_${orgId.slice(3)}`, cancel_at_period_end: false, metadata: { orgId }, items: { data: [{ price: { id: price }, current_period_end: TRIAL_END }] } });
}
const endTrial = (orgId: string, user: string | undefined, sessionOrg: string, body: unknown) => app.inject({
  method: 'POST', url: `/v1/billing/orgs/${orgId}/end-trial`, payload: body as object,
  headers: { ...(user ? { 'x-user': user } : {}), 'x-org': sessionOrg },
});

let res = await endTrial('bt_o20', 'bt_u20', 'bt_o21', { plan: 'pro' });
assert.equal(res.statusCode, 200, res.body);
assert.equal(res.json().data.orgId, 'bt_o20'); assert.equal(res.json().data.paymentPending, false);
assert.equal(subs.get('sub_bt20')!.status, 'active'); assert.equal(subs.get('sub_bt21')!.status, 'trialing');
ok('end-trial converts the org named in the path even when the session points at another org');
const updatesAfterRoute = subscriptionUpdates.length;
assert.equal((await endTrial('bt_o21', 'bt_u22', 'bt_o21', { plan: 'business' })).statusCode, 403);
assert.equal((await endTrial('bt_o21', 'bt_u5', 'bt_o21', { plan: 'business' })).statusCode, 404);
assert.equal((await endTrial('bt_o21', undefined, 'bt_o21', { plan: 'business' })).statusCode, 401);
res = await endTrial('bt_o21', 'bt_u20', 'bt_o20', { plan: 'pro' });
assert.equal(res.statusCode, 409); assert.equal(res.json().code, 'plan_changed');
assert.equal(subscriptionUpdates.length, updatesAfterRoute);
ok('member → 403, outsider → 404, API key → 401, a plan other than the one confirmed → 409, Stripe untouched');

/* 17. Out-of-order and superseded subscriptions */
await db.insert(users).values({ id: 'bt_u30', email: 'thirty@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ ...mkOrg('bt_o30', 'bt_u30'), plan: 'pro' });
const sub30 = (id: string, status: string): FakeSub => ({ id, status, customer: 'cus_o30', cancel_at_period_end: false, metadata: { orgId: 'bt_o30' }, items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: PERIOD_END }] } });
subs.set('sub_bt30a', sub30('sub_bt30a', 'active'));
await billing.syncSubscription('sub_bt30a', NOW);
subs.set('sub_bt30a', sub30('sub_bt30a', 'canceled'));
await billing.syncSubscription('sub_bt30a', NOW);
subs.set('sub_bt30b', sub30('sub_bt30b', 'active'));
await billing.syncSubscription('sub_bt30b', NOW);
o = await org('bt_o30');
assert.equal(o.stripeSubscriptionId, 'sub_bt30b'); assert.equal(o.subscriptionStatus, 'active');
ok('resubscription: a new subscription replaces one Stripe reports as ended');

await billing.handleStripeEvent({ id: 'evt_bt_late', type: 'customer.subscription.deleted', data: { object: { id: 'sub_bt30a' } } } as never);
o = await org('bt_o30');
assert.equal(o.stripeSubscriptionId, 'sub_bt30b'); assert.equal(o.subscriptionStatus, 'active');
assert.equal((await getOrgEntitlement('bt_o30')).mode, 'active');
ok('a delayed deletion of the predecessor does not displace the active subscription');

subs.set('sub_bt30x', sub30('sub_bt30x', 'trialing'));
assert.equal(await billing.syncSubscription('sub_bt30x', NOW), null);
assert.equal((await org('bt_o30')).stripeSubscriptionId, 'sub_bt30b');
ok('another live subscription not coming from this org\'s Checkout is ignored');

// An unpaid subscription can still be paid (its open invoice): no second Checkout
// while it exists — the customer settles or cancels it in the portal.
subs.set('sub_bt30b', sub30('sub_bt30b', 'unpaid'));
await billing.syncSubscription('sub_bt30b', NOW);
customers.set('cus_o30', { id: 'cus_o30' });
const sessionsBefore30 = checkoutCreates.length;
await assert.rejects(
  billing.startCheckout(billingOrg('bt_o30', 'bt_u30'), 'pro', contactOf('bt_u30'), { trialDays: 0 }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'already_subscribed',
);
assert.equal(checkoutCreates.length, sessionsBefore30);
ok('an unpaid subscription (it can still be paid) refuses a new Checkout');
// Once it ended (and the stray trialing one above too), the paywall opens a
// Checkout; the subscription that session produces replaces it.
subs.set('sub_bt30b', sub30('sub_bt30b', 'canceled'));
subs.set('sub_bt30x', sub30('sub_bt30x', 'canceled'));
await billing.syncSubscription('sub_bt30b', NOW);
const resub30 = await billing.startCheckout(billingOrg('bt_o30', 'bt_u30'), 'pro', contactOf('bt_u30'), { trialDays: 0 });
const session30 = completeSession(resub30.url, 'sub_bt30c');
subs.set('sub_bt30c', { ...subs.get('sub_bt30c')!, status: 'trialing' });
await billing.handleStripeEvent({ id: 'evt_bt_30c', type: 'checkout.session.completed', data: { object: { id: session30.id, client_reference_id: 'bt_o30', subscription: 'sub_bt30c' } } } as never);
assert.equal((await org('bt_o30')).stripeSubscriptionId, 'sub_bt30c');
ok('the subscription of the org\'s current authorized Checkout session is bound');

// A refresh that read Stripe before a newer state must not land after it.
slowRetrieves.set('sub_bt30c', 200);
const slow = billing.syncSubscription('sub_bt30c', NOW);
await new Promise((resolve) => setTimeout(resolve, 40));
subs.set('sub_bt30c', sub30('sub_bt30c', 'active'));
await billing.syncSubscription('sub_bt30c', NOW);
await slow;
assert.equal((await org('bt_o30')).subscriptionStatus, 'active');
ok('a slow refresh holding an older state cannot overwrite the newer one');

/* 18. Atomic quotas: minutes reserved under the org lock, storage claimed the same way */
await db.insert(users).values({ id: 'bt_u40', email: 'forty@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ ...mkOrg('bt_o40', 'bt_u40'), plan: 'business', subscriptionStatus: 'trialing', currentPeriodEnd: new Date(TRIAL_END * 1000), activatedAt: NOW });
await db.insert(orgMembers).values({ id: 'bt_m40', orgId: 'bt_o40', userId: 'bt_u40', role: 'owner' });
await db.insert(usageMonthly).values([
  { orgId: 'bt_o40', month: lastMonth, encodingSec: 100 * 60, aiSec: 0 },
  { orgId: 'bt_o40', month: thisMonth, encodingSec: 20 * 60 - 6, aiSec: 0 },
]);
const admitted = await Promise.all([
  reserveUsage(db, { id: 'encoding:bt_j1', orgId: 'bt_o40', kind: 'encoding', seconds: 6, cloud: true }),
  reserveUsage(db, { id: 'encoding:bt_j2', orgId: 'bt_o40', kind: 'encoding', seconds: 6, cloud: true }),
]);
assert.equal(admitted.filter((a) => a.ok).length, 1);
const refused = admitted.find((a) => !a.ok) as { message: string };
assert.equal(refused.message, 'Free-trial encoding quota reached (120 min). This is a free-trial limit: start your paid subscription now to lift it.');
ok('two jobs admitted together cannot share the last 6 trial seconds (across months)');
const winner = admitted[0].ok ? 'encoding:bt_j1' : 'encoding:bt_j2';
assert.equal(await settleUsage(db, { id: winner, orgId: 'bt_o40', kind: 'encoding', seconds: 6, reserved: true }), true);
assert.equal(await settleUsage(db, { id: winner, orgId: 'bt_o40', kind: 'encoding', seconds: 6, reserved: true }), false);
const [[u40]] = await pool.query('SELECT SUM(encoding_sec) AS s FROM usage_monthly WHERE org_id = ?', ['bt_o40']) as never as [[{ s: string }]];
assert.equal(Number(u40.s), 120 * 60);
ok('a reservation is settled exactly once (7200 / 7200 s)');

await db.update(usageMonthly).set({ encodingSec: 0 }).where(eq(usageMonthly.orgId, 'bt_o40'));
const held = await reserveUsage(db, { id: 'encoding:bt_j3', orgId: 'bt_o40', kind: 'encoding', seconds: 120 * 60, cloud: true });
assert.equal(held.ok, true);
assert.equal((await reserveUsage(db, { id: 'encoding:bt_j4', orgId: 'bt_o40', kind: 'encoding', seconds: 1, cloud: true })).ok, false);
await releaseUsage(db, 'encoding:bt_j3');
assert.equal((await reserveUsage(db, { id: 'encoding:bt_j4', orgId: 'bt_o40', kind: 'encoding', seconds: 1, cloud: true })).ok, true);
await releaseUsage(db, 'encoding:bt_j4');
ok('a released reservation (failed job) gives its minutes back');

await db.update(organizations).set({ subscriptionStatus: 'canceled' }).where(eq(organizations.id, 'bt_o40'));
let refusal = await reserveUsage(db, { id: 'encoding:bt_j5', orgId: 'bt_o40', kind: 'encoding', seconds: 1, cloud: true });
assert.equal(refusal.ok, false); assert.equal((refusal as { reason: string }).reason, 'inactive');
await db.update(organizations).set({ subscriptionStatus: 'trialing', currentPeriodEnd: new Date(NOW.getTime() - 3 * 86_400_000) }).where(eq(organizations.id, 'bt_o40'));
refusal = await reserveUsage(db, { id: 'encoding:bt_j5', orgId: 'bt_o40', kind: 'encoding', seconds: 1, cloud: true });
assert.equal(refusal.ok, false); assert.equal((refusal as { reason: string }).reason, 'inactive');
ok('a canceled org, or a trial mirror days past its end, gets no new processing');
await db.update(organizations).set({ currentPeriodEnd: new Date(TRIAL_END * 1000) }).where(eq(organizations.id, 'bt_o40'));

const limitBytes = PLAN_LIMITS.trial.storageGb * 1_000_000_000;
const asset = (id: string, storageBytes: number) => ({ id, orgId: 'bt_o40', title: id, playbackId: `pb_${id}`, storageBytes });
await db.insert(assets).values([asset('bt_a1', limitBytes - 1000), asset('bt_a2', 0), asset('bt_a3', 0)]);
const claims = await Promise.all([
  reserveStorage(db, { orgId: 'bt_o40', assetId: 'bt_a2', bytes: 600, cloud: true }),
  reserveStorage(db, { orgId: 'bt_o40', assetId: 'bt_a3', bytes: 600, cloud: true }),
]);
assert.equal(claims.filter((c) => c.ok).length, 1);
ok('two outputs published together cannot both take the last bytes');
const [a3Before] = await db.select().from(assets).where(eq(assets.id, 'bt_a3'));
const tooBig = await commitUploadedSource(db, { orgId: 'bt_o40', assetId: 'bt_a3', sourceKey: 'sources/bt_a3/input.x.mp4', bytes: 2000, cloud: true });
assert.equal(tooBig.ok, false); assert.equal((tooBig as { reason: string }).reason, 'storage');
const [a3] = await db.select().from(assets).where(eq(assets.id, 'bt_a3'));
assert.equal(a3.status, 'created'); assert.equal(a3.storageBytes, a3Before.storageBytes); assert.equal(a3.sourceKey, null);
ok('an uploaded source that does not fit is refused before it is processed, nothing recorded');

/* 19. API keys and invitations: limits hold under parallel requests */
const keyResponses = await Promise.all(Array.from({ length: 8 }, (_, i) => app.inject({
  method: 'POST', url: '/v1/orgs/bt_o40/api-keys', payload: { name: `k${i}` }, headers: { 'x-user': 'bt_u40', 'x-org': 'bt_o40' },
})));
assert.equal(keyResponses.filter((x) => x.statusCode === 201).length, PLAN_LIMITS.trial.apiKeys);
assert.ok(keyResponses.filter((x) => x.statusCode !== 201).every((x) => x.statusCode === 402));
ok(`8 parallel API key creations on a 2-key trial → exactly ${PLAN_LIMITS.trial.apiKeys} created`);
const inviteResponses = await Promise.all(Array.from({ length: 8 }, (_, i) => app.inject({
  method: 'POST', url: '/v1/orgs/bt_o40/members/invite', payload: { email: `invitee${i}@example.test`, role: 'member' }, headers: { 'x-user': 'bt_u40', 'x-org': 'bt_o40' },
})));
assert.equal(inviteResponses.filter((x) => x.statusCode === 201).length, PLAN_LIMITS.trial.members - 1, inviteResponses.map((x) => x.statusCode).join(','));
ok('8 parallel invitations on a 2-member trial → exactly 1 (owner + 1 pending)');

/* 20. Checkout state machine: one authorized session per org */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
await db.insert(users).values([
  { id: 'bt_u50', email: 'fifty@example.test', passwordHash: 'h' },
  { id: 'bt_u51', email: 'fiftyone@example.test', passwordHash: 'h' },
  { id: 'bt_u52', email: 'fiftytwo@example.test', passwordHash: 'h' },
  { id: 'bt_u53', email: 'fiftythree@example.test', passwordHash: 'h' },
]);
await db.insert(organizations).values([
  { ...mkOrg('bt_o50', 'bt_u50'), plan: 'pro' }, { ...mkOrg('bt_o51', 'bt_u51'), plan: 'pro' },
  { ...mkOrg('bt_o52', 'bt_u52'), plan: 'pro' }, { ...mkOrg('bt_o53', 'bt_u53'), plan: 'pro' },
]);
await db.insert(orgMembers).values([
  { id: 'bt_m51', orgId: 'bt_o51', userId: 'bt_u51', role: 'owner' },
  { id: 'bt_m52', orgId: 'bt_o52', userId: 'bt_u52', role: 'owner' },
]);
for (const n of ['o50', 'o51', 'o52', 'o53']) customers.set(`cus_${n}`, { id: `cus_${n}` });
const checkoutOf = async (orgId: string) => (await db.select().from(checkoutReservations).where(eq(checkoutReservations.orgId, orgId)))[0];
const claimOf = async (ownerId: string) => (await db.select().from(trialClaims).where(eq(trialClaims.ownerId, ownerId)))[0];
const sessionByUrl = (url: string) => [...sessions.values()].find((x) => x.url === url)!;
const completedEvent = (session: FakeSession, id: string) => ({
  id, type: 'checkout.session.completed',
  data: { object: { id: session.id, client_reference_id: session.client_reference_id, subscription: session.subscription } },
});

// (a) Plan change while Stripe cannot confirm the expiry of the open session.
const pro50 = await billing.startCheckout(billingOrg('bt_o50', 'bt_u50'), 'pro', contactOf('bt_u50'), { trialDays: 14 });
const pro50Session = sessionByUrl(pro50.url);
failingExpires.add(pro50Session.id);
const createsBefore50 = checkoutCreates.length;
await assert.rejects(
  billing.startCheckout(billingOrg('bt_o50', 'bt_u50'), 'business', contactOf('bt_u50'), { trialDays: 14 }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 502 && err.code === 'stripe_unavailable',
);
assert.equal(checkoutCreates.length, createsBefore50);
assert.deepEqual(openSessionsOf('bt_o50').map((x) => x.id), [pro50Session.id]);
let row50 = await checkoutOf('bt_o50');
assert.equal(row50.sessionId, pro50Session.id); assert.equal(row50.status, 'open');
assert.equal((await claimOf('bt_u50')).checkoutSessionId, pro50Session.id);
assert.equal((await org('bt_o50')).plan, 'pro');
ok('a plan change whose expiry fails transiently → 502, the open session and its trial claim are kept, nothing new is opened');
failingExpires.delete(pro50Session.id);
const biz50 = await billing.startCheckout(billingOrg('bt_o50', 'bt_u50'), 'business', contactOf('bt_u50'), { trialDays: 14 });
assert.equal(biz50.trial, true); assert.equal(pro50Session.status, 'expired');
assert.equal(openSessionsOf('bt_o50').length, 1);
row50 = await checkoutOf('bt_o50');
assert.equal(row50.plan, 'business'); assert.equal(row50.sessionId, sessionByUrl(biz50.url).id);
assert.equal((await claimOf('bt_u50')).checkoutSessionId, row50.sessionId);
assert.equal((await org('bt_o50')).plan, 'business');
ok('the retry expires the old session (confirmed) and issues exactly one new one, recording the plan with it');

// (b) Completed before its webhook, then three concurrent plan changes while the sync fails.
const pro51 = await billing.startCheckout(billingOrg('bt_o51', 'bt_u51'), 'pro', contactOf('bt_u51'), { trialDays: 14 });
const s51 = completeSession(pro51.url, 'sub_bt51');
failingRetrieves.add('sub_bt51');
const createsBefore51 = checkoutCreates.length;
const checkoutAs51 = () => app.inject({ method: 'POST', url: '/v1/billing/checkout', payload: { plan: 'business' }, headers: { 'x-user': 'bt_u51', 'x-org': 'bt_o51' } });
const changes51 = await Promise.all([checkoutAs51(), checkoutAs51(), checkoutAs51()]);
assert.deepEqual(changes51.map((x) => x.statusCode), [409, 409, 409], changes51.map((x) => x.body).join(' | '));
assert.ok(changes51.every((x) => x.json().code === 'already_subscribed'));
assert.equal(checkoutCreates.length, createsBefore51);
assert.equal(openSessionsOf('bt_o51').length, 0);
let row51 = await checkoutOf('bt_o51');
assert.equal(row51.sessionId, s51.id); assert.equal(row51.status, 'completing'); assert.equal(row51.subscriptionId, 'sub_bt51');
assert.equal((await org('bt_o51')).plan, 'pro');
ok('a Checkout completed before its webhook: 3 concurrent plan changes → 409 ×3, no session, a durable completing state although the sync failed');
failingRetrieves.delete('sub_bt51');
assert.equal((await checkoutAs51()).statusCode, 409);
o = await org('bt_o51');
assert.equal(o.stripeSubscriptionId, 'sub_bt51'); assert.equal(o.subscriptionStatus, 'trialing'); assert.equal(o.plan, 'pro');
row51 = await checkoutOf('bt_o51');
assert.equal(row51.status, 'mirrored');
assert.equal(checkoutCreates.length, createsBefore51);
ok('the next attempt recovers the completion: Pro mirrored, checkout mirrored, still no second session');

// (c) Two sessions completed at Stripe all the same: only the current one may replace a live subscription.
const pro52 = await billing.startCheckout(billingOrg('bt_o52', 'bt_u52'), 'pro', contactOf('bt_u52'), { trialDays: 0 });
const biz52 = await billing.startCheckout(billingOrg('bt_o52', 'bt_u52'), 'business', contactOf('bt_u52'), { trialDays: 0 });
const sPro52 = sessionByUrl(pro52.url);
assert.equal(sPro52.status, 'expired');
sPro52.status = 'open';
completeSession(pro52.url, 'sub_bt52p');
const sBiz52 = completeSession(biz52.url, 'sub_bt52b');
await billing.syncSubscription('sub_bt52p', NOW); // customer.subscription.created of the old one, first
assert.equal((await org('bt_o52')).stripeSubscriptionId, 'sub_bt52p');
await billing.handleStripeEvent(completedEvent(sBiz52, 'evt_bt_52b') as never);
assert.equal((await org('bt_o52')).stripeSubscriptionId, 'sub_bt52b');
await billing.handleStripeEvent(completedEvent(sPro52, 'evt_bt_52p') as never);
o = await org('bt_o52');
assert.equal(o.stripeSubscriptionId, 'sub_bt52b'); assert.equal(o.plan, 'business');
ok('a superseded session\'s checkout.session.completed cannot bring its subscription back over the current one');
const return52 = await app.inject({ method: 'POST', url: '/v1/billing/sync', payload: { sessionId: sPro52.id }, headers: { 'x-user': 'bt_u52', 'x-org': 'bt_o52' } });
assert.equal(return52.statusCode, 200, return52.body);
assert.equal((await org('bt_o52')).stripeSubscriptionId, 'sub_bt52b');
const row52 = await checkoutOf('bt_o52');
assert.equal(row52.sessionId, sBiz52.id); assert.equal(row52.status, 'mirrored'); assert.equal(row52.subscriptionId, 'sub_bt52b');
ok('…nor its Checkout return; the org\'s checkout still names the current session');

// (d) A sync that does not come from the session leaves the org's checkout alone.
const pro53 = await billing.startCheckout(billingOrg('bt_o53', 'bt_u53'), 'pro', contactOf('bt_u53'), { trialDays: 0 });
const s53 = completeSession(pro53.url, 'sub_bt53');
await billing.syncSubscription('sub_bt53', NOW);
assert.equal((await org('bt_o53')).stripeSubscriptionId, 'sub_bt53');
let row53 = await checkoutOf('bt_o53');
assert.equal(row53?.sessionId, s53.id); assert.equal(row53?.status, 'open');
await billing.handleStripeEvent(completedEvent(s53, 'evt_bt_53') as never);
row53 = await checkoutOf('bt_o53');
assert.equal(row53.status, 'mirrored'); assert.equal(row53.subscriptionId, 'sub_bt53');
ok('an unrelated sync never clears the org\'s checkout; its own completion settles it');

/* 21. Conversion: the confirmed plan must be Stripe's current price */
await db.insert(users).values({ id: 'bt_u54', email: 'fiftyfour@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ ...mkOrg('bt_o54', 'bt_u54'), plan: 'pro', stripeSubscriptionId: 'sub_bt54', subscriptionStatus: 'trialing', currentPeriodEnd: new Date(TRIAL_END * 1000), activatedAt: NOW });
await db.insert(orgMembers).values({ id: 'bt_m54', orgId: 'bt_o54', userId: 'bt_u54', role: 'owner' });
// The item moved to Business at Stripe; the update webhook has not arrived.
subs.set('sub_bt54', { id: 'sub_bt54', status: 'trialing', customer: 'cus_o54', cancel_at_period_end: false, metadata: { orgId: 'bt_o54' }, items: { data: [{ price: { id: 'price_biz_test' }, current_period_end: TRIAL_END }] } });
const updatesBefore54 = subscriptionUpdates.length;
res = await endTrial('bt_o54', 'bt_u54', 'bt_o54', { plan: 'pro' });
assert.equal(res.statusCode, 409, res.body); assert.equal(res.json().code, 'plan_changed');
assert.equal(subscriptionUpdates.length, updatesBefore54);
assert.equal(subs.get('sub_bt54')!.status, 'trialing');
assert.equal((await org('bt_o54')).plan, 'business');
ok('Stripe moved to Business behind a Pro mirror: confirming Pro → 409 plan_changed, nothing billed, the mirror refreshed');
subs.get('sub_bt54')!.items.data[0].price.id = 'price_unknown';
res = await endTrial('bt_o54', 'bt_u54', 'bt_o54', { plan: 'business' });
assert.equal(res.statusCode, 409); assert.equal(res.json().code, 'plan_changed');
assert.equal(subscriptionUpdates.length, updatesBefore54);
ok('an unknown Stripe price is never converted');
subs.get('sub_bt54')!.items.data[0].price.id = 'price_biz_test';
res = await endTrial('bt_o54', 'bt_u54', 'bt_o54', { plan: 'business' });
assert.equal(res.statusCode, 200, res.body); assert.equal(res.json().data.plan, 'business');
assert.equal(subscriptionUpdates.length, updatesBefore54 + 1);
ok('confirming the plan Stripe reports converts it');

/* 22. A source is committed once: a replay never lowers the recorded bytes */
await db.insert(assets).values({ id: 'bt_a9', orgId: 'bt_o54', title: 'a9', playbackId: 'pb_bt_a9' });
assert.equal((await commitUploadedSource(db, { orgId: 'bt_o54', assetId: 'bt_a9', sourceKey: 'sources/bt_a9/input.one.mp4', bytes: 86_111, cloud: true })).ok, true);
await db.update(assets).set({ status: 'ready', storageBytes: 392_030 }).where(eq(assets.id, 'bt_a9'));
const replay9 = await commitUploadedSource(db, { orgId: 'bt_o54', assetId: 'bt_a9', sourceKey: 'sources/bt_a9/input.two.mp4', bytes: 86_111, cloud: true });
assert.equal(replay9.ok, false); assert.equal((replay9 as { reason: string }).reason, 'state');
const [a9] = await db.select().from(assets).where(eq(assets.id, 'bt_a9'));
assert.equal(a9.status, 'ready'); assert.equal(a9.storageBytes, 392_030); assert.equal(a9.sourceKey, 'sources/bt_a9/input.one.mp4');
ok('a repeated source commit on a ready asset changes nothing (392030 bytes kept)');

/* 23. Independent organizations never deadlock each other (empty tables, 8 orgs at once, 3 batches) */
const cOrgs = Array.from({ length: 8 }, (_, i) => ({ id: `bt_c${i}`, owner: `bt_cu${i}` }));
await db.insert(users).values(cOrgs.map((c, i) => ({ id: c.owner, email: `c${i}@example.test`, passwordHash: 'h' })));
await db.insert(organizations).values(cOrgs.map((c) => ({ ...mkOrg(c.id, c.owner), plan: 'business', subscriptionStatus: 'active', activatedAt: NOW })));
await db.insert(orgMembers).values(cOrgs.map((c, i) => ({ id: `bt_cm${i}`, orgId: c.id, userId: c.owner, role: 'owner' })));
const failures: string[] = [];
const recordFailure = (label: string) => (err: unknown) => { failures.push(`${label}: ${(err as Error).message}`); return null; };
const asOwner = (c: { id: string; owner: string }) => ({ 'x-user': c.owner, 'x-org': c.id });
for (let batch = 0; batch < 3; batch++) {
  // Empty tables: every organization's first row goes into the same index gap.
  await pool.query('DELETE FROM usage_reservations');
  await pool.query('DELETE FROM org_invitations');
  await pool.query('DELETE FROM api_keys WHERE org_id LIKE ?', ['bt_c%']);
  await db.insert(assets).values(cOrgs.map((c, i) => ({ id: `bt_ca${batch}${i}`, orgId: c.id, title: 'c', playbackId: `pb_bt_ca${batch}${i}` })));

  const admitted = await Promise.all(cOrgs.map((c, i) => reserveUsage(db, { id: `encoding:bt_cj${batch}${i}`, orgId: c.id, kind: 'encoding', seconds: 1, cloud: true }).catch(recordFailure('admission'))));
  admitted.forEach((a) => { if (a && !a.ok) failures.push(`admission refused: ${a.message}`); });
  const settled = await Promise.all(cOrgs.map((c, i) => settleUsage(db, { id: `encoding:bt_cj${batch}${i}`, orgId: c.id, kind: 'encoding', seconds: 1, reserved: true }).catch(recordFailure('settle'))));
  settled.forEach((x) => { if (x === false) failures.push('settle recorded nothing'); });
  const invited = await Promise.all(cOrgs.map((c) => app.inject({ method: 'POST', url: `/v1/orgs/${c.id}/members/invite`, payload: { email: `first${batch}@example.test` }, headers: asOwner(c) })));
  invited.forEach((x) => { if (x.statusCode !== 201) failures.push(`invite ${x.statusCode}: ${x.body}`); });
  const keyed = await Promise.all(cOrgs.map((c) => app.inject({ method: 'POST', url: `/v1/orgs/${c.id}/api-keys`, payload: { name: `k${batch}` }, headers: asOwner(c) })));
  keyed.forEach((x) => { if (x.statusCode !== 201) failures.push(`api key ${x.statusCode}: ${x.body}`); });
  const committed = await Promise.all(cOrgs.map((c, i) => commitUploadedSource(db, { orgId: c.id, assetId: `bt_ca${batch}${i}`, sourceKey: `sources/bt_ca${batch}${i}/input.x.mp4`, bytes: 1000, cloud: true }).catch(recordFailure('source commit'))));
  committed.forEach((x) => { if (x && !x.ok) failures.push(`source commit refused: ${x.reason}`); });
}
assert.deepEqual(failures, []);
const [[encoded]] = await pool.query("SELECT SUM(encoding_sec) AS s FROM usage_monthly WHERE org_id LIKE 'bt_c%'") as never as [[{ s: string }]];
assert.equal(Number(encoded.s), 8 * 3);
ok('8 orgs × 3 batches on empty tables: admissions, settlements, invitations, API keys and source commits all succeed (no deadlock, no 500)');

/* 24. Expired reservations are swept by the maintenance job, never by an admission */
await db.insert(usageReservations).values([
  { id: 'bt_sweep_old', orgId: 'bt_c0', kind: 'encoding', month: thisMonth, seconds: 5, expiresAt: new Date(Date.now() - RESERVATION_SWEEP_AFTER_MS - 3_600_000) },
  { id: 'bt_sweep_recent', orgId: 'bt_c0', kind: 'encoding', month: thisMonth, seconds: 5, expiresAt: new Date(Date.now() - 3_600_000) },
]);
assert.equal((await reserveUsage(db, { id: 'encoding:bt_sweep_job', orgId: 'bt_c0', kind: 'encoding', seconds: 1, cloud: true })).ok, true);
const reservationIds = async () => (await db.select({ id: usageReservations.id }).from(usageReservations).where(eq(usageReservations.orgId, 'bt_c0'))).map((x) => x.id).sort();
assert.deepEqual(await reservationIds(), ['bt_sweep_old', 'bt_sweep_recent', 'encoding:bt_sweep_job']);
assert.equal(await sweepExpiredUsageReservations(db), 1);
assert.deepEqual(await reservationIds(), ['bt_sweep_recent', 'encoding:bt_sweep_job']);
ok('an admission deletes nothing; the maintenance sweep removes only reservations expired for over a week');

/* 25. An invitation that expires while its acceptance waits for the org lock is refused */
await db.insert(users).values({ id: 'bt_u60', email: 'sixty@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ ...mkOrg('bt_o60', 'bt_u60'), plan: 'pro', stripeSubscriptionId: 'sub_bt60', subscriptionStatus: 'trialing', currentPeriodEnd: new Date(TRIAL_END * 1000), activatedAt: NOW });
await db.insert(orgMembers).values({ id: 'bt_m60', orgId: 'bt_o60', userId: 'bt_u60', role: 'owner' });
const rawA = 'bt-invitation-a-'.padEnd(40, 'x');
const expiresA = new Date(Math.floor(Date.now() / 1000) * 1000 + 3_000);
await db.insert(orgInvitations).values({ id: 'bt_inv_a', orgId: 'bt_o60', email: 'late@bt-invite.example.test', role: 'member', tokenHash: hashToken(rawA), invitedBy: 'bt_u60', expiresAt: expiresA });
const holder = await pool.getConnection();
await holder.query('START TRANSACTION');
await holder.query('SELECT id FROM organizations WHERE id = ? FOR UPDATE', ['bt_o60']);
const inviteB = app.inject({ method: 'POST', url: '/v1/orgs/bt_o60/members/invite', payload: { email: 'next@bt-invite.example.test' }, headers: { 'x-user': 'bt_u60', 'x-org': 'bt_o60' } });
await sleep(300);
const acceptA = app.inject({ method: 'POST', url: `/v1/invitations/${rawA}/accept`, payload: { password: 'password123' } });
await sleep(Math.max(0, expiresA.getTime() - Date.now()) + 1_200);
await holder.query('COMMIT');
holder.release();
const [resB, resA] = await Promise.all([inviteB, acceptA]);
assert.equal(resA.statusCode, 410, resA.body); assert.match(resA.json().error, /expired/);
assert.equal(resB.statusCode, 201, resB.body);
const [[late]] = await pool.query('SELECT COUNT(*) AS n FROM users WHERE email = ?', ['late@bt-invite.example.test']) as never as [[{ n: number }]];
const [[seats]] = await pool.query('SELECT (SELECT COUNT(*) FROM org_members WHERE org_id = ?) AS members, (SELECT COUNT(*) FROM org_invitations WHERE org_id = ? AND accepted_at IS NULL AND expires_at > NOW()) AS pending', ['bt_o60', 'bt_o60']) as never as [[{ members: number; pending: number }]];
assert.equal(Number(late.n), 0);
assert.equal(Number(seats.members), 1); assert.equal(Number(seats.pending), 1);
ok('an invitation that expired while waiting for the lock → 410, no account, no member (owner + 1 pending on a 2-seat trial)');

/* 25b. A downgrade applies to new admissions even while the cache still says Business */
// The entitlement cache is per process: another API process (or the Stripe sync
// on another replica) may have moved the org to Pro while this one still holds
// Business. Seats and keys are counted against the plan read under the org lock.
{
  const { apiKeys } = await import('@hovod/db');
  await db.insert(users).values(['80', '81', '82', '83'].map((n) => ({ id: `bt_u${n}`, email: `n${n}@example.test`, passwordHash: 'h' })));
  await db.insert(organizations).values({ ...mkOrg('bt_o80', 'bt_u80'), plan: 'business', stripeSubscriptionId: 'sub_bt80', subscriptionStatus: 'active', currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000), activatedAt: NOW });
  await db.insert(orgMembers).values([
    { id: 'bt_m80', orgId: 'bt_o80', userId: 'bt_u80', role: 'owner' },
    { id: 'bt_m81', orgId: 'bt_o80', userId: 'bt_u81', role: 'member' },
    { id: 'bt_m82', orgId: 'bt_o80', userId: 'bt_u82', role: 'member' },
    { id: 'bt_m83', orgId: 'bt_o80', userId: 'bt_u83', role: 'member' },
  ]);
  const rawD = 'bt-invitation-downgrade-'.padEnd(40, 'x');
  await db.insert(orgInvitations).values({ id: 'bt_inv_d', orgId: 'bt_o80', email: 'joiner@bt-invite.example.test', role: 'member', tokenHash: hashToken(rawD), invitedBy: 'bt_u80', expiresAt: new Date(Date.now() + 86_400_000) });
  const owner80 = { 'x-user': 'bt_u80', 'x-org': 'bt_o80' };
  for (let i = 0; i < 6; i++) {
    const res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/api-keys', payload: { name: `d${i}` }, headers: owner80 });
    assert.equal(res.statusCode, 201, res.body);
  }

  // Warm this process's cache with Business, then downgrade the row to Pro behind its back.
  clearEntitlementCache();
  assert.equal((await getOrgEntitlement('bt_o80')).limits?.members, null);
  await db.update(organizations).set({ plan: 'pro' }).where(eq(organizations.id, 'bt_o80'));
  assert.equal((await getOrgEntitlement('bt_o80')).limits?.members, null, 'the cache still says Business');

  const seats = async () => {
    const [[row]] = await pool.query('SELECT (SELECT COUNT(*) FROM org_members WHERE org_id = ?) AS members, (SELECT COUNT(*) FROM org_invitations WHERE org_id = ? AND accepted_at IS NULL) AS pending', ['bt_o80', 'bt_o80']) as never as [[{ members: number; pending: number }]];
    return { members: Number(row.members), pending: Number(row.pending) };
  };
  let res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/members/invite', payload: { email: 'late@bt-invite.example.test' }, headers: owner80 });
  assert.equal(res.statusCode, 402, res.body); assert.equal(res.json().code, 'members_limit');
  assert.match(res.json().error, /Member limit reached \(3 on the pro plan\)/);
  res = await app.inject({ method: 'POST', url: `/v1/invitations/${rawD}/accept`, payload: { password: 'password123' } });
  assert.equal(res.statusCode, 402, res.body); assert.equal(res.json().code, 'members_limit');
  const [inviteD] = await db.select({ acceptedAt: orgInvitations.acceptedAt }).from(orgInvitations).where(eq(orgInvitations.id, 'bt_inv_d'));
  assert.equal(inviteD.acceptedAt, null, 'the invitation claim is rolled back');
  const [[joiner]] = await pool.query('SELECT COUNT(*) AS n FROM users WHERE email = ?', ['joiner@bt-invite.example.test']) as never as [[{ n: number }]];
  assert.equal(Number(joiner.n), 0, 'no account is created');
  res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/api-keys', payload: { name: 'd6' }, headers: owner80 });
  assert.equal(res.statusCode, 402, res.body); assert.equal(res.json().code, 'api_keys_limit');
  assert.match(res.json().error, /API key limit reached \(5 keys on the pro plan\)/);
  assert.deepEqual(await seats(), { members: 4, pending: 1 }, 'members already in place stay');
  ok('downgraded to Pro while this process caches Business: invite, accept and key creation → 402 from the locked row, claim rolled back, existing members kept');

  // Once usage fits the Pro plan again, the same admissions go through.
  await db.delete(orgMembers).where(inArray(orgMembers.id, ['bt_m82', 'bt_m83']));
  res = await app.inject({ method: 'POST', url: `/v1/invitations/${rawD}/accept`, payload: { password: 'password123' } });
  assert.equal(res.statusCode, 201, res.body);
  assert.deepEqual(await seats(), { members: 3, pending: 0 });
  res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/members/invite', payload: { email: 'fourth@bt-invite.example.test' }, headers: owner80 });
  assert.equal(res.statusCode, 402, res.body); assert.equal(res.json().code, 'members_limit', '3 of 3 seats taken');
  await db.delete(orgMembers).where(eq(orgMembers.id, 'bt_m81'));
  res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/members/invite', payload: { email: 'fourth@bt-invite.example.test' }, headers: owner80 });
  assert.equal(res.statusCode, 201, res.body);
  const keys80 = await db.select({ id: apiKeys.id }).from(apiKeys).where(eq(apiKeys.orgId, 'bt_o80'));
  await db.delete(apiKeys).where(inArray(apiKeys.id, keys80.slice(0, 2).map((k) => k.id)));
  res = await app.inject({ method: 'POST', url: '/v1/orgs/bt_o80/api-keys', payload: { name: 'd7' }, headers: owner80 });
  assert.equal(res.statusCode, 201, res.body);
  ok('once usage fits the Pro plan again, accept, invite and key creation succeed');
}

/* 26. Self-host: a plan value left on the org row enforces nothing */
// Migration 0004 copied the old tier into organizations.plan, so an upgraded
// self-host install can carry `pro` / `business` without any subscription.
await db.insert(users).values({ id: 'bt_u70', email: 'seventy@example.test', passwordHash: 'h' });
await db.insert(organizations).values([
  { id: 'bt_o70', name: 'Legacy', slug: 'bt-legacy', ownerId: 'bt_u70', plan: 'pro' },
  { id: 'bt_o71', name: 'Legacy canceled', slug: 'bt-legacy-canceled', ownerId: 'bt_u70', plan: 'business', subscriptionStatus: 'canceled' },
]);
await db.insert(assets).values([
  { id: 'bt_a70', orgId: 'bt_o70', title: 'full', playbackId: 'pb_bt_a70', status: 'ready', storageBytes: 500 * 1024 ** 3 },
  { id: 'bt_a71', orgId: 'bt_o70', title: 'new', playbackId: 'pb_bt_a71' },
  { id: 'bt_a72', orgId: 'bt_o71', title: 'new', playbackId: 'pb_bt_a72' },
  { id: 'bt_a73', orgId: 'bt_o70', title: 'cloud', playbackId: 'pb_bt_a73' },
]);
await db.insert(usageMonthly).values([
  { orgId: 'bt_o70', month: thisMonth, encodingSec: 100_000 * 60, aiSec: 100_000 * 60 },
  { orgId: 'bt_o71', month: thisMonth, encodingSec: 100_000 * 60, aiSec: 100_000 * 60 },
]);
for (const [orgId, assetId] of [['bt_o70', 'bt_a71'], ['bt_o71', 'bt_a72']] as const) {
  assert.equal(await orgWriteRefusal(db, orgId, { cloud: false }), null);
  assert.deepEqual(await reserveUsage(db, { id: `encoding:${assetId}`, orgId, kind: 'encoding', seconds: 3_600, cloud: false }), { ok: true, reserved: false });
  assert.deepEqual(await reserveUsage(db, { id: `ai:${assetId}`, orgId, kind: 'ai', seconds: 3_600, cloud: false }), { ok: true, reserved: false });
  assert.deepEqual(await commitUploadedSource(db, { orgId, assetId, sourceKey: `sources/${assetId}/input.selfhost.mp4`, bytes: 2 * 1024 ** 3, cloud: false }), { ok: true });
  assert.deepEqual(await reserveStorage(db, { orgId, assetId, bytes: 300 * 1024 ** 3, cloud: false }), { ok: true });
}
const [[legacyHeld]] = await pool.query("SELECT COUNT(*) AS n FROM usage_reservations WHERE org_id IN ('bt_o70', 'bt_o71')") as never as [[{ n: number }]];
assert.equal(Number(legacyHeld.n), 0);
const [a71] = await db.select().from(assets).where(eq(assets.id, 'bt_a71'));
assert.equal(a71.status, 'uploaded'); assert.equal(a71.storageBytes, 300 * 1024 ** 3);
ok('self-host, legacy pro / business plan values (one canceled), 500 GiB stored, minutes exhausted: writes, minutes, source commits and storage all admitted, nothing reserved');
// The same rows in cloud mode are refused: the fixture really is past every limit.
assert.notEqual(await orgWriteRefusal(db, 'bt_o71', { cloud: true }), null);
assert.equal((await reserveUsage(db, { id: 'encoding:bt_a73', orgId: 'bt_o70', kind: 'encoding', seconds: 1, cloud: true })).ok, false);
await db.update(organizations).set({ subscriptionStatus: 'active' }).where(eq(organizations.id, 'bt_o70'));
const cloud73 = await commitUploadedSource(db, { orgId: 'bt_o70', assetId: 'bt_a73', sourceKey: 'sources/bt_a73/input.cloud.mp4', bytes: 1, cloud: true });
assert.equal(cloud73.ok, false); assert.equal((cloud73 as { reason: string }).reason, 'storage');
ok('…while cloud mode refuses the same organizations');

/* 27. No second subscription through a customer replaced while a request waited */
await db.insert(users).values(['90', '91', '92', '93', '94', '95', '96'].map((n) => ({ id: `bt_u${n}`, email: `n${n}@example.test`, passwordHash: 'h' })));
await db.insert(organizations).values([
  // The stored customer no longer exists at Stripe (deleted, or a test-mode id after going live).
  { ...mkOrg('bt_o90', 'bt_u90'), plan: 'pro', stripeCustomerId: 'cus_stale90' },
  { ...mkOrg('bt_o91', 'bt_u91'), plan: 'pro', stripeCustomerId: 'cus_stale91' },
]);
await db.insert(orgMembers).values([
  { id: 'bt_m90', orgId: 'bt_o90', userId: 'bt_u90', role: 'owner' },
  { id: 'bt_m91', orgId: 'bt_o91', userId: 'bt_u91', role: 'owner' },
]);
const checkoutAs = (n: string, plan = 'pro') => app.inject({ method: 'POST', url: '/v1/billing/checkout', payload: { plan }, headers: { 'x-user': `bt_u${n}`, 'x-org': `bt_o${n}` } });
const gateCustomer = (id: string) => {
  let reached!: () => void;
  let release!: () => void;
  const isReached = new Promise<void>((resolve) => { reached = resolve; });
  customerGate = { id, reached, release: new Promise<void>((resolve) => { release = resolve; }) };
  return { isReached, release };
};
const liveSubsOf = (customer: string) => [...subs.values()].filter((x) => x.customer === customer && !['canceled', 'incomplete_expired'].includes(x.status));

// (a) The exact interleaving: R2 (a second tab) reads the org and waits on Stripe
// for the stale customer; R1 runs completely and its trial is paid and synced;
// only then does Stripe answer R2 (still missing — and a create with the same
// key would replay R1's customer).
let gate = gateCustomer('cus_stale90');
const customersBefore90 = customerCreates.length;
const sessionsBefore90 = checkoutCreates.length;
const r2 = checkoutAs('90');
await gate.isReached;
const r1 = await checkoutAs('90');
assert.equal(r1.statusCode, 200, r1.body); assert.equal(r1.json().data.trial, true);
const cus90 = (await org('bt_o90')).stripeCustomerId!;
assert.notEqual(cus90, 'cus_stale90');
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o90:cus_stale90');
const s90 = completeSession(r1.json().data.checkoutUrl, 'sub_pb90a');
const return90 = await app.inject({ method: 'POST', url: '/v1/billing/sync', payload: { sessionId: s90.id }, headers: { 'x-user': 'bt_u90', 'x-org': 'bt_o90' } });
assert.equal(return90.statusCode, 200, return90.body);
assert.equal((await org('bt_o90')).subscriptionStatus, 'trialing');
gate.release();
const res2 = await r2;
assert.equal(res2.statusCode, 409, res2.body); assert.equal(res2.json().code, 'already_subscribed');
o = await org('bt_o90');
assert.equal(o.stripeCustomerId, cus90); assert.equal(o.stripeSubscriptionId, 'sub_pb90a');
assert.equal(o.subscriptionStatus, 'trialing'); assert.equal(o.plan, 'pro');
assert.equal(customerCreates.length, customersBefore90 + 1); assert.equal(checkoutCreates.length, sessionsBefore90 + 1);
assert.equal(openSessionsOf('bt_o90').length, 0); assert.deepEqual(liveSubsOf(cus90).map((x) => x.id), ['sub_pb90a']);
const row90 = await checkoutOf('bt_o90');
assert.equal(row90.sessionId, s90.id); assert.equal(row90.status, 'mirrored'); assert.equal(row90.subscriptionId, 'sub_pb90a');
ok('slow check of a stale customer while another request replaced it, issued a trial and had it paid → 409, mirror kept, one customer, one session, one subscription');

// (b) Same, but Stripe answers R2 before the return or any webhook: the
// subscription exists only at Stripe.
gate = gateCustomer('cus_stale91');
const sessionsBefore91 = checkoutCreates.length;
const r2b = checkoutAs('91');
await gate.isReached;
const r1b = await checkoutAs('91');
assert.equal(r1b.statusCode, 200, r1b.body);
const s91 = completeSession(r1b.json().data.checkoutUrl, 'sub_pb91a');
gate.release();
const res2b = await r2b;
assert.equal(res2b.statusCode, 409, res2b.body); assert.equal(res2b.json().code, 'already_subscribed');
o = await org('bt_o91');
assert.equal(o.stripeSubscriptionId, 'sub_pb91a'); assert.equal(o.subscriptionStatus, 'trialing');
assert.equal(checkoutCreates.length, sessionsBefore91 + 1); assert.equal(openSessionsOf('bt_o91').length, 0);
assert.equal((await checkoutOf('bt_o91')).status, 'mirrored'); assert.equal(s91.status, 'complete');
ok('…and when nothing was synced yet: the paid session is found complete, mirrored, 409, no second session');

// (c) The customer was deleted at Stripe while its subscription still bills,
// behind a stale non-live mirror: refused, nothing replaced or cleared.
await db.insert(organizations).values({ ...mkOrg('bt_o92', 'bt_u92'), plan: 'pro', stripeCustomerId: 'cus_92', stripeSubscriptionId: 'sub_92', subscriptionStatus: 'unpaid', activatedAt: NOW });
await db.insert(orgMembers).values({ id: 'bt_m92', orgId: 'bt_o92', userId: 'bt_u92', role: 'owner' });
customers.set('cus_92', { id: 'cus_92', deleted: true });
subs.set('sub_92', { id: 'sub_92', status: 'active', customer: 'cus_92', cancel_at_period_end: false, metadata: { orgId: 'bt_o92' }, items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: PERIOD_END }] } });
const customersBefore92 = customerCreates.length;
const sessionsBefore92 = checkoutCreates.length;
res = await checkoutAs('92', 'business');
assert.equal(res.statusCode, 409, res.body); assert.equal(res.json().code, 'already_subscribed');
o = await org('bt_o92');
assert.equal(o.stripeSubscriptionId, 'sub_92'); assert.equal(o.subscriptionStatus, 'active'); assert.equal(o.plan, 'pro');
assert.equal(customerCreates.length, customersBefore92); assert.equal(checkoutCreates.length, sessionsBefore92);
ok('customer deleted at Stripe while its subscription still bills → 409, that subscription mirrored, no customer or session created');
// Stripe cancels a deleted customer's subscriptions: then a new customer and session are fine.
subs.get('sub_92')!.status = 'canceled';
await billing.syncSubscription('sub_92', NOW);
res = await checkoutAs('92', 'business');
assert.equal(res.statusCode, 200, res.body); assert.equal(res.json().data.trial, false);
o = await org('bt_o92');
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o92:cus_92'); assert.notEqual(o.stripeCustomerId, 'cus_92');
assert.equal(o.stripeSubscriptionId, 'sub_92'); assert.equal(o.subscriptionStatus, 'canceled');
ok('…once Stripe reports it canceled: a new customer and a paid session, the ended subscription still on record');

// (d) A subscription the mirror does not know (created at Stripe directly) while
// a session is open: the URL is not handed out again, the session is expired.
await db.insert(organizations).values({ ...mkOrg('bt_o93', 'bt_u93'), plan: 'pro' });
await db.insert(orgMembers).values({ id: 'bt_m93', orgId: 'bt_o93', userId: 'bt_u93', role: 'owner' });
customers.set('cus_o93', { id: 'cus_o93' });
res = await checkoutAs('93');
assert.equal(res.statusCode, 200, res.body);
const s93 = sessionByUrl(res.json().data.checkoutUrl);
subs.set('sub_93x', { id: 'sub_93x', status: 'past_due', customer: 'cus_o93', cancel_at_period_end: false, metadata: { orgId: 'bt_o93' }, items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: PERIOD_END }] } });
res = await checkoutAs('93');
assert.equal(res.statusCode, 409, res.body); assert.equal(res.json().code, 'already_subscribed');
assert.equal(s93.status, 'expired'); assert.equal(openSessionsOf('bt_o93').length, 0);
o = await org('bt_o93');
assert.equal(o.stripeSubscriptionId, 'sub_93x'); assert.equal(o.subscriptionStatus, 'past_due');
ok('a live subscription the mirror does not know → the open session is expired instead of reused, the subscription mirrored, 409');

// (e) A checkout completing on a subscription Stripe no longer knows no longer blocks for ever.
await db.insert(organizations).values([{ ...mkOrg('bt_o94', 'bt_u94'), plan: 'pro' }, { ...mkOrg('bt_o95', 'bt_u95'), plan: 'pro' }]);
await db.insert(orgMembers).values({ id: 'bt_m94', orgId: 'bt_o94', userId: 'bt_u94', role: 'owner' });
customers.set('cus_o94', { id: 'cus_o94' });
await db.insert(checkoutReservations).values([
  { orgId: 'bt_o94', sessionId: 'cs_gone94', plan: 'pro', trial: 0, status: 'completing', subscriptionId: 'sub_gone94' },
  { orgId: 'bt_o95', sessionId: 'cs_gone95', plan: 'pro', trial: 0, status: 'completing', subscriptionId: 'sub_gone95' },
]);
res = await checkoutAs('94');
assert.equal(res.statusCode, 200, res.body);
const row94 = await checkoutOf('bt_o94');
assert.equal(row94.status, 'open'); assert.equal(row94.sessionId, sessionByUrl(res.json().data.checkoutUrl).id);
await billing.handleStripeEvent({ id: 'evt_bt_95', type: 'checkout.session.completed', data: { object: { id: 'cs_gone95', client_reference_id: 'bt_o95', subscription: 'sub_gone95' } } } as never);
assert.equal((await checkoutOf('bt_o95')).status, 'mirrored');
ok('completing on a subscription Stripe no longer knows → settled (checkout or its event), a new session can be issued');

// (f) The nightly reconcile also syncs a paid checkout the org does not track yet.
await db.insert(organizations).values({ ...mkOrg('bt_o96', 'bt_u96'), plan: 'pro' });
subs.set('sub_96', { id: 'sub_96', status: 'trialing', customer: 'cus_o96', cancel_at_period_end: false, metadata: { orgId: 'bt_o96' }, trial_start: Math.floor(Date.now() / 1000), items: { data: [{ price: { id: 'price_pro_test' }, current_period_end: TRIAL_END }] } });
await db.insert(checkoutReservations).values({ orgId: 'bt_o96', sessionId: 'cs_96', plan: 'pro', trial: 1, status: 'completing', subscriptionId: 'sub_96' });
const { runReconcile } = await import('../src/services/billing-reconcile.js');
await runReconcile({ info() {}, warn() {}, error() {} });
o = await org('bt_o96');
assert.equal(o.stripeSubscriptionId, 'sub_96'); assert.equal(o.subscriptionStatus, 'trialing');
assert.equal((await checkoutOf('bt_o96')).status, 'mirrored');
ok('the nightly reconcile mirrors a completing checkout whose org tracks nothing yet');

/* 12. The site's signup link: currency and attribution */
const pricing = await billing.planPricing();
assert.deepEqual(pricing.pro?.currencies, { usd: 29, eur: 27 });
assert.deepEqual(pricing.business?.currencies, { usd: 99 });
assert.equal(billing.supportedCurrency(pricing.pro, 'EUR'), 'eur');
assert.equal(billing.supportedCurrency(pricing.business, 'eur'), null);
assert.equal(billing.supportedCurrency(pricing.pro, 'gbp'), null);
assert.equal(billing.supportedCurrency(pricing.pro, null), null);
ok('plan prices list the currencies Stripe can charge them in; anything else is not supported');

await db.insert(users).values({ id: 'bt_u120', email: 'cur120@example.test', passwordHash: 'h' });
await db.insert(organizations).values({ id: 'bt_o120', name: 'Cur', slug: 'bt-o120', ownerId: 'bt_u120' });
const contact120 = { email: 'cur120@example.test', userId: 'bt_u120', attribution: { src: 'pricing', placement: 'card' } };
const eur120 = await billing.startCheckout({ id: 'bt_o120', name: 'Cur', stripeCustomerId: null, ownerId: 'bt_u120' }, 'pro', contact120, { trialDays: 0, currency: 'EUR' });
assert.equal(sessionByUrl(eur120.url).params.currency, 'eur');
assert.deepEqual(customerCreates.at(-1)?.metadata, { orgId: 'bt_o120', userId: 'bt_u120', signup_src: 'pricing', signup_placement: 'card' });
ok('a supported currency is passed to Checkout; src / placement are kept on the new billing account');

const org120 = { id: 'bt_o120', name: 'Cur', stripeCustomerId: (await org('bt_o120')).stripeCustomerId, ownerId: 'bt_u120' };
assert.equal((await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0, currency: 'eur' })).url, eur120.url);
ok('the open session is reused when the same currency is asked for again');

// No currency asked (a new tab, no link): the effective currency is the price's own (USD),
// so the open EUR session is not handed out for a page that shows $29.
const default120 = await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0 });
assert.notEqual(default120.url, eur120.url);
assert.equal(sessionByUrl(eur120.url).status, 'expired');
assert.equal(sessionByUrl(default120.url).currency, 'usd');
const eur120b = await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0, currency: 'eur' });
assert.equal(sessionByUrl(eur120b.url).currency, 'eur');
// A currency the price cannot be charged in (GBP) also means the price's own.
const gbp120 = await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0, currency: 'gbp' });
assert.notEqual(gbp120.url, eur120b.url);
assert.equal(sessionByUrl(gbp120.url).currency, 'usd');
assert.equal(sessionByUrl(gbp120.url).params.currency, undefined);
assert.equal((await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0 })).url, gbp120.url);
const usd120 = await billing.startCheckout(org120, 'pro', contact120, { trialDays: 0, currency: 'usd' });
assert.equal(usd120.url, gbp120.url);
ok('without a currency, or with one the price lacks, an open session in another currency is replaced by one in the price currency');

const biz120 = await billing.startCheckout(org120, 'business', contact120, { trialDays: 0, currency: 'eur' });
assert.equal(sessionByUrl(biz120.url).params.currency, undefined);
ok('a currency the plan price does not support is not passed: Checkout uses the price currency');

// A customer Stripe already locked to a currency (an earlier subscription, now
// canceled) can only be charged in it: another currency is never sent.
assert.equal(billing.checkoutCurrency(pricing.pro, 'eur', 'usd'), 'usd');
assert.equal(billing.checkoutCurrency(pricing.pro, null, 'eur'), 'eur');
assert.equal(billing.checkoutCurrency(pricing.pro, 'eur', null), 'eur');
assert.equal(billing.checkoutCurrency(pricing.business, 'usd', 'eur'), null);
await db.insert(users).values({ id: 'bt_u121', email: 'cur121@example.test', passwordHash: 'h' });
customers.set('cus_bt121', { id: 'cus_bt121', currency: 'usd' });
await db.insert(organizations).values({ id: 'bt_o121', name: 'Locked', slug: 'bt-o121', ownerId: 'bt_u121', stripeCustomerId: 'cus_bt121' });
const org121 = { id: 'bt_o121', name: 'Locked', stripeCustomerId: 'cus_bt121', ownerId: 'bt_u121' };
const contact121 = { email: 'cur121@example.test', userId: 'bt_u121' };
const locked121 = await billing.startCheckout(org121, 'pro', contact121, { trialDays: 0, currency: 'eur' });
assert.equal(sessionByUrl(locked121.url).params.currency, 'usd');
assert.equal(sessionByUrl(locked121.url).customer, 'cus_bt121');
assert.equal((await billing.startCheckout(org121, 'pro', contact121, { trialDays: 0, currency: 'eur' })).url, locked121.url);
customers.set('cus_bt121', { id: 'cus_bt121', currency: 'eur' });
const lockedEur121 = await billing.startCheckout(org121, 'pro', contact121, { trialDays: 0 });
assert.notEqual(lockedEur121.url, locked121.url);
assert.equal(sessionByUrl(lockedEur121.url).params.currency, 'eur');
ok('a customer locked to a currency gets Checkout in that currency, whatever the link asked for');

// The paywall shows the offers in the currency Checkout will charge: /v1/auth/me
// carries the locked currency of the org's billing account, read once and cached.
const meOf = async (n: string) => {
  const res = await app.inject({ method: 'GET', url: '/v1/auth/me', headers: { 'x-user': `bt_u${n}`, 'x-org': `bt_o${n}` } });
  assert.equal(res.statusCode, 200, res.body);
  return res.json().data.org as { entitlement: string; billingCurrency: string | null };
};
await db.insert(users).values([
  { id: 'bt_u122', email: 'cur122@example.test', passwordHash: 'h' },
  { id: 'bt_u123', email: 'cur123@example.test', passwordHash: 'h' },
  { id: 'bt_u124', email: 'cur124@example.test', passwordHash: 'h' },
  { id: 'bt_u125', email: 'cur125@example.test', passwordHash: 'h' },
]);
customers.set('cus_bt122', { id: 'cus_bt122', currency: 'eur' });
customers.set('cus_bt123', { id: 'cus_bt123', currency: 'eur' });
customers.set('cus_bt124', { id: 'cus_bt124', currency: null });
customers.set('cus_bt125', { id: 'cus_bt125', currency: 'EUR' });
await db.insert(organizations).values([
  // Subscribed in EUR, canceled: read-only, may open a new Checkout.
  { id: 'bt_o122', name: 'Canceled EUR', slug: 'bt-o122', ownerId: 'bt_u122', plan: 'pro', stripeCustomerId: 'cus_bt122', subscriptionStatus: 'canceled' },
  // A running subscription: no Checkout to price, Stripe is not asked.
  { id: 'bt_o123', name: 'Active EUR', slug: 'bt-o123', ownerId: 'bt_u123', plan: 'pro', stripeCustomerId: 'cus_bt123', subscriptionStatus: 'active', activatedAt: NOW },
  // A billing account never charged yet: nothing locked.
  { id: 'bt_o124', name: 'Unlocked', slug: 'bt-o124', ownerId: 'bt_u124', plan: 'pro', stripeCustomerId: 'cus_bt124' },
  // Pending, locked (Stripe's casing is not trusted).
  { id: 'bt_o125', name: 'Pending EUR', slug: 'bt-o125', ownerId: 'bt_u125', plan: 'pro', stripeCustomerId: 'cus_bt125' },
]);
await db.insert(orgMembers).values(['122', '123', '124', '125'].map((n) => ({ id: `bt_m${n}`, orgId: `bt_o${n}`, userId: `bt_u${n}`, role: 'owner' })));

let me122 = await meOf('122');
assert.equal(me122.entitlement, 'readonly');
assert.equal(me122.billingCurrency, 'eur');
const me125 = await meOf('125');
assert.equal(me125.entitlement, 'pending');
assert.equal(me125.billingCurrency, 'eur');
assert.equal((await meOf('124')).billingCurrency, null);
assert.equal((await meOf('123')).billingCurrency, null);
assert.equal(customerRetrieves.get('cus_bt123') ?? 0, 0);
ok('/v1/auth/me names the currency a canceled or pending org is locked to; an active org never asks Stripe');

const reads122 = customerRetrieves.get('cus_bt122');
for (let i = 0; i < 5; i++) await meOf('122');
assert.equal(customerRetrieves.get('cus_bt122'), reads122);
failingCustomers.add('cus_bt124');
assert.equal((await meOf('124')).billingCurrency, null);
failingCustomers.delete('cus_bt124');
// Stripe unreachable on a cold cache: no currency, never an error.
failingCustomers.add('cus_bt_cold');
assert.equal(await billing.lockedCustomerCurrency('cus_bt_cold'), null);
failingCustomers.delete('cus_bt_cold');
assert.equal(await billing.lockedCustomerCurrency('cus_bt_gone'), null);
assert.equal(await billing.lockedCustomerCurrency(null), null);
ok('the locked currency is cached per billing account; a Stripe failure or a missing account gives none, never a failed /me');

// Stripe slow on a cold cache: /me answers within the bound without a currency,
// and the late answer fills the cache for the next request.
customers.set('cus_bt_slow', { id: 'cus_bt_slow', currency: 'eur' });
let slowReached!: () => void;
let releaseSlow!: () => void;
const slowSeen = new Promise<void>((resolve) => { slowReached = resolve; });
customerGate = { id: 'cus_bt_slow', reached: () => slowReached(), release: new Promise<void>((resolve) => { releaseSlow = resolve; }) };
const slowStarted = Date.now();
assert.equal(await billing.lockedCustomerCurrency('cus_bt_slow'), null);
const slowWaited = Date.now() - slowStarted;
assert.ok(slowWaited >= billing.LOCKED_CURRENCY_LOOKUP_MS - 50 && slowWaited < billing.LOCKED_CURRENCY_LOOKUP_MS + 1000, `waited ${slowWaited} ms`);
await slowSeen;
releaseSlow();
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(await billing.lockedCustomerCurrency('cus_bt_slow'), 'eur');
ok('a slow Stripe never holds /me past the bound; its late answer is cached for the next request');

// The paywall's offer and the Checkout it opens agree: the locked EUR wins over the link's USD.
const org122 = { id: 'bt_o122', name: 'Canceled EUR', stripeCustomerId: 'cus_bt122', ownerId: 'bt_u122' };
const s122 = await billing.startCheckout(org122, 'pro', { email: 'cur122@example.test', userId: 'bt_u122' }, { trialDays: 0, currency: 'usd' });
assert.equal(sessionByUrl(s122.url).params.currency, me122.billingCurrency);
ok('the currency /v1/auth/me shows is the one Checkout charges');

assert.equal(billing.fromStripeAmount(2900, 'usd'), 29);
assert.equal(billing.fromStripeAmount(2900, 'EUR'), 29);
assert.equal(billing.fromStripeAmount(4500, 'jpy'), 4500);
assert.equal(billing.fromStripeAmount(12_500, 'kwd'), 12.5);
ok('Stripe amounts are read in each currency own decimals (JPY whole units, KWD thousandths)');

await app.close();

await cleanup();
await pool.end();
console.log(`\n${passed} checks passed`);
