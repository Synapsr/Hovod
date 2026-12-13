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
import assert from 'node:assert/strict';

const DB_URL = process.env.HOVOD_TEST_DATABASE_URL;
if (!DB_URL) {
  console.log('HOVOD_TEST_DATABASE_URL not set — skipping billing sync tests');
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
const { users, organizations, usageMonthly, assets, trialClaims, GRACE_DAYS, PLAN_LIMITS, reserveUsage, settleUsage, releaseUsage, reserveStorage } = await import('@hovod/db');
const { eq } = await import('drizzle-orm');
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
/** Every Checkout / subscription-update call, with its idempotency key. */
const checkoutCreates: { params: Record<string, any>; idempotencyKey?: string }[] = [];
const subscriptionUpdates: { id: string; params: Record<string, any>; idempotencyKey?: string }[] = [];
/** Checkout sessions as Stripe holds them: open → complete | expired. */
type FakeSession = { id: string; url: string; status: 'open' | 'complete' | 'expired'; expires_at: number; subscription: string | null; client_reference_id: string; customer: string; params: Record<string, any> };
const sessions = new Map<string, FakeSession>();
const sessionExpires: string[] = [];
/** Customers Stripe knows about, plus every create() call, so the tests can assert both. */
const customers = new Map<string, { id: string; deleted?: boolean }>();
const customerCreates: { email: string; idempotencyKey?: string }[] = [];
const missing = (what: string, id: string) => Object.assign(new Error(`No such ${what}: ${id}`), { code: 'resource_missing', statusCode: 404 });
const fakeStripe = {
  subscriptions: {
    retrieve: async (id: string) => {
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
  checkout: {
    sessions: {
      create: async (params: Record<string, any>, opts?: { idempotencyKey?: string }) => {
        checkoutCreates.push({ params, idempotencyKey: opts?.idempotencyKey });
        const n = checkoutCreates.length;
        const session: FakeSession = {
          id: `cs_${n}`, url: `https://checkout.example.test/${n}`, status: 'open',
          expires_at: Math.floor(Date.now() / 1000) + 86_400, subscription: null,
          client_reference_id: params.client_reference_id, customer: params.customer, params,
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
    create: async (params: { email: string }, opts?: { idempotencyKey?: string }) => {
      customerCreates.push({ email: params.email, idempotencyKey: opts?.idempotencyKey });
      const created = { id: `cus_new${customerCreates.length}` };
      customers.set(created.id, created);
      return created;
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

/* 10. ensureStripeCustomer: a customer id Stripe no longer knows */
const contact = { email: 'owner@example.test', name: 'Owner' };

// A live id that resolves is returned as-is, no creation.
customers.set('cus_live_ok', { id: 'cus_live_ok' });
const before = customerCreates.length;
assert.equal(await billing.ensureStripeCustomer({ id: 'bt_o1', name: 'Acme', stripeCustomerId: 'cus_live_ok' }, contact), 'cus_live_ok');
assert.equal(customerCreates.length, before);
ok('known customer reused, no second customer created');

// The test → live case: the stored id is gone, so a fresh customer replaces it.
await pool.query(
  'UPDATE organizations SET stripe_customer_id = ?, stripe_subscription_id = ?, plan = ?, subscription_status = ? WHERE id = ?',
  ['cus_stale_test_mode', 'sub_stale', 'pro', 'active', 'bt_o1'],
);
const fresh = await billing.ensureStripeCustomer({ id: 'bt_o1', name: 'Acme', stripeCustomerId: 'cus_stale_test_mode' }, contact);
assert.notEqual(fresh, 'cus_stale_test_mode');
assert.equal(customerCreates.length, before + 1);
ok('customer missing in this mode → replaced instead of a 502');

// The idempotency key must not replay the customer we are replacing.
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o1:cus_stale_test_mode');
ok('idempotency key discriminated by the stale id');

// The subscription hanging off the dead customer must not survive it.
const [reset] = await db.select().from(organizations).where(eq(organizations.id, 'bt_o1'));
assert.equal(reset.stripeCustomerId, fresh);
assert.equal(reset.stripeSubscriptionId, null);
assert.equal(reset.plan, null);
assert.equal(reset.subscriptionStatus, null);
ok('stale subscription, plan and status cleared with the customer');

// A first-time org still gets the plain key.
await billing.ensureStripeCustomer({ id: 'bt_o2', name: 'Two', stripeCustomerId: null }, contact);
assert.equal(customerCreates.at(-1)?.idempotencyKey, 'customer:bt_o2');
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

completeSession(aBiz.url, 'sub_bt7');
await billing.syncSubscription('sub_bt7', NOW, { checkoutOrgId: 'bt_o7' });
const [claim7] = await db.select().from(trialClaims).where(eq(trialClaims.ownerId, 'bt_u7'));
assert.ok(claim7.consumedAt); assert.equal(claim7.orgId, 'bt_o7');
assert.equal((await org('bt_o7')).subscriptionStatus, 'trialing');
ok('completing the trial Checkout consumes the owner\'s trial');

// Abandoned: Stripe expires the session after 24 h; only then is the reservation released.
const abandoned = await billing.startCheckout(billingOrg('bt_o10', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
assert.equal(abandoned.trial, true);
assert.equal((await billing.startCheckout(billingOrg('bt_o11', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 })).trial, false);
[...sessions.values()].find((x) => x.url === abandoned.url)!.status = 'expired';
await pool.query('DELETE FROM checkout_reservations WHERE org_id = ?', ['bt_o11']);
const retried = await billing.startCheckout(billingOrg('bt_o11', 'bt_u10'), 'pro', contactOf('bt_u10'), { trialDays: 14 });
assert.equal(retried.trial, true);
const [claim10] = await db.select().from(trialClaims).where(eq(trialClaims.ownerId, 'bt_u10'));
assert.equal(claim10.orgId, 'bt_o11');
ok('an abandoned Checkout releases the trial only once Stripe says the session expired');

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
assert.match(usage.countLimitMessage('api_keys', ent, ent.limits!.apiKeys), /^Free-trial API key limit reached \(2 keys\)\. This is a free-trial limit/);
assert.match(usage.countLimitMessage('members', ent, ent.limits!.members), /^Free-trial member limit reached \(2, pending invitations included\)\./);
assert.match(usage.countLimitMessage('api_keys', { plan: 'pro', trial: null }, 5), /^API key limit reached \(5 keys on the pro plan\)/);
ok('API key / member 402 messages worded for the trial');

/* 15. Start paying now: bound to the org, re-read, trial_end=now → active, plan limits */
const updatesBefore = subscriptionUpdates.length;
await assert.rejects(
  billing.endTrialNow({ id: 'bt_o4', stripeCustomerId: 'cus_bt4', stripeSubscriptionId: 'sub_bt3' }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'subscription_mismatch',
);
assert.equal(subscriptionUpdates.length, updatesBefore);
ok('a subscription of another organization is never converted');

r = await billing.endTrialNow({ id: 'bt_o3', stripeCustomerId: 'cus_bt3', stripeSubscriptionId: 'sub_bt3' });
assert.equal(subscriptionUpdates.length, updatesBefore + 1);
assert.equal(subscriptionUpdates.at(-1)?.params.trial_end, 'now');
assert.equal(subscriptionUpdates.at(-1)?.idempotencyKey, 'end-trial:sub_bt3');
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
  billing.endTrialNow({ id: 'bt_o3', stripeCustomerId: 'cus_bt3', stripeSubscriptionId: 'sub_bt3' }),
  (err: { statusCode?: number; code?: string }) => err.statusCode === 409 && err.code === 'not_trialing',
);
assert.equal(subscriptionUpdates.length, updatesBefore + 1);
ok('a subscription Stripe no longer reports as trialing is not updated again');

/* 16. Route: the org in the path is converted, never the session's current org */
const Fastify = (await import('fastify')).default;
const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
const { billingRoutes } = await import('../src/routes/billing.js');
const { orgRoutes } = await import('../src/routes/orgs.js');
const { orgMembers } = await import('@hovod/db');
const app = Fastify();
registerErrorHandler(app);
app.addHook('onRequest', async (request) => {
  const h = request.headers as Record<string, string | undefined>;
  (request as { userId?: string }).userId = h['x-user'];
  (request as { orgId?: string }).orgId = h['x-org'];
});
await app.register(billingRoutes);
await app.register(orgRoutes);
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

subs.set('sub_bt30c', sub30('sub_bt30c', 'trialing'));
assert.equal(await billing.syncSubscription('sub_bt30c', NOW), null);
assert.equal((await org('bt_o30')).stripeSubscriptionId, 'sub_bt30b');
ok('another live subscription not coming from this org\'s Checkout is ignored');
await billing.syncSubscription('sub_bt30c', NOW, { checkoutOrgId: 'bt_o30' });
assert.equal((await org('bt_o30')).stripeSubscriptionId, 'sub_bt30c');
ok('the subscription of the org\'s own completed Checkout is bound');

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
  reserveUsage(db, { id: 'encoding:bt_j1', orgId: 'bt_o40', kind: 'encoding', seconds: 6 }),
  reserveUsage(db, { id: 'encoding:bt_j2', orgId: 'bt_o40', kind: 'encoding', seconds: 6 }),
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
const held = await reserveUsage(db, { id: 'encoding:bt_j3', orgId: 'bt_o40', kind: 'encoding', seconds: 120 * 60 });
assert.equal(held.ok, true);
assert.equal((await reserveUsage(db, { id: 'encoding:bt_j4', orgId: 'bt_o40', kind: 'encoding', seconds: 1 })).ok, false);
await releaseUsage(db, 'encoding:bt_j3');
assert.equal((await reserveUsage(db, { id: 'encoding:bt_j4', orgId: 'bt_o40', kind: 'encoding', seconds: 1 })).ok, true);
await releaseUsage(db, 'encoding:bt_j4');
ok('a released reservation (failed job) gives its minutes back');

await db.update(organizations).set({ subscriptionStatus: 'canceled' }).where(eq(organizations.id, 'bt_o40'));
let refusal = await reserveUsage(db, { id: 'encoding:bt_j5', orgId: 'bt_o40', kind: 'encoding', seconds: 1 });
assert.equal(refusal.ok, false); assert.equal((refusal as { reason: string }).reason, 'inactive');
await db.update(organizations).set({ subscriptionStatus: 'trialing', currentPeriodEnd: new Date(NOW.getTime() - 3 * 86_400_000) }).where(eq(organizations.id, 'bt_o40'));
refusal = await reserveUsage(db, { id: 'encoding:bt_j5', orgId: 'bt_o40', kind: 'encoding', seconds: 1 });
assert.equal(refusal.ok, false); assert.equal((refusal as { reason: string }).reason, 'inactive');
ok('a canceled org, or a trial mirror days past its end, gets no new processing');
await db.update(organizations).set({ currentPeriodEnd: new Date(TRIAL_END * 1000) }).where(eq(organizations.id, 'bt_o40'));

const limitBytes = PLAN_LIMITS.trial.storageGb * 1_000_000_000;
const asset = (id: string, storageBytes: number) => ({ id, orgId: 'bt_o40', title: id, playbackId: `pb_${id}`, storageBytes });
await db.insert(assets).values([asset('bt_a1', limitBytes - 1000), asset('bt_a2', 0), asset('bt_a3', 0)]);
const claims = await Promise.all([
  reserveStorage(db, { orgId: 'bt_o40', assetId: 'bt_a2', bytes: 600 }),
  reserveStorage(db, { orgId: 'bt_o40', assetId: 'bt_a3', bytes: 600 }),
]);
assert.equal(claims.filter((c) => c.ok).length, 1);
ok('two outputs published together cannot both take the last bytes');
await assert.rejects(usage.accountUploadedSource('bt_o40', 'bt_a3', 2000), (err: { code?: string }) => err.code === 'storage_limit');
ok('an uploaded source that does not fit is refused (402 storage_limit) before it is processed');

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
await app.close();

await cleanup();
await pool.end();
console.log(`\n${passed} checks passed`);
