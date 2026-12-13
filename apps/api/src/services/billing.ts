import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import Stripe from 'stripe';
import {
  organizations,
  users,
  stripeEvents,
  trialClaims,
  checkoutReservations,
  GRACE_DAYS,
  PLAN,
  SUBSCRIPTION_STATUS,
  type Plan,
} from '@hovod/db';
import { db } from '../db.js';
import { env, appUrl, trialDays as configuredTrialDays } from '../env.js';
import { AppError } from '../middleware/error-handler.js';
import { invalidateEntitlement, setStaleTrialRefresher } from './entitlements.js';
import { sendEmail, welcomeTemplate, paymentFailedTemplate, subscriptionCanceledTemplate } from './email.js';

/**
 * Stripe is the source of truth for the subscription of an organization.
 *
 * Every path that learns something about a subscription (Checkout return,
 * webhook, nightly reconcile) funnels into {@link syncSubscription}, which
 * re-reads the subscription from Stripe and mirrors it into `organizations`.
 */

/* ─── Client ─────────────────────────────────────────────── */

let stripeClient: Stripe | null = null;

/** Lazily created Stripe client (cloud only). Tests replace it with {@link setStripeClient}. */
export function getStripe(): Stripe {
  if (stripeClient) return stripeClient;
  if (!env.STRIPE_SECRET_KEY) throw new AppError(503, 'Billing is not configured on this server');
  stripeClient = new Stripe(env.STRIPE_SECRET_KEY, {
    appInfo: { name: 'Hovod', url: 'https://github.com/synapsr/hovod' },
    maxNetworkRetries: 2,
  });
  return stripeClient;
}

/** Inject a fake / mocked client (unit tests). */
export function setStripeClient(client: Stripe | null): void {
  stripeClient = client;
}

/* ─── Prices ─────────────────────────────────────────────── */

export function priceIdFor(plan: Plan): string {
  const id = plan === PLAN.PRO ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_BUSINESS;
  if (!id) throw new AppError(503, `No Stripe price configured for plan "${plan}"`);
  return id;
}

/** Stripe price id → plan, from the env (unknown prices map to `null`). */
export function planForPrice(priceId: string | null | undefined): Plan | null {
  if (!priceId) return null;
  if (priceId === env.STRIPE_PRICE_PRO) return PLAN.PRO;
  if (priceId === env.STRIPE_PRICE_BUSINESS) return PLAN.BUSINESS;
  return null;
}

export interface PlanPrice {
  /** Whole currency units per month, excluding tax. */
  amount: number;
  /** ISO 4217, lowercase, as Stripe reports it. */
  currency: string;
}

const PRICING_TTL_MS = 60 * 60 * 1000;
let pricingCache: { at: number; value: Partial<Record<Plan, PlanPrice>> } | null = null;

/**
 * What Stripe will actually charge, for the signup page to display.
 *
 * The amounts used to be hard-coded in the dashboard, which drifted the moment
 * the prices were created in another currency: the page read "29 €" while
 * Checkout billed $29. Stripe is the only thing that knows, so it is asked —
 * once an hour, and never on the request path when it fails: a stale or empty
 * answer just lets the dashboard fall back to its own table.
 */
export async function planPricing(): Promise<Partial<Record<Plan, PlanPrice>>> {
  if (pricingCache && Date.now() - pricingCache.at < PRICING_TTL_MS) return pricingCache.value;

  try {
    const entries = await Promise.all(
      ([PLAN.PRO, PLAN.BUSINESS] as const).map(async (plan) => {
        const price = await getStripe().prices.retrieve(priceIdFor(plan));
        // Tiered prices carry no unit_amount; there is nothing sensible to show.
        return price.unit_amount === null
          ? null
          : ([plan, { amount: price.unit_amount / 100, currency: price.currency }] as const);
      }),
    );
    const value = Object.fromEntries(entries.filter((e): e is NonNullable<typeof e> => e !== null));
    pricingCache = { at: Date.now(), value };
    return value;
  } catch (err) {
    console.warn('[billing] could not read the plan prices from Stripe:', err instanceof Error ? err.message : err);
    return pricingCache?.value ?? {};
  }
}

/* ─── Error mapping ──────────────────────────────────────── */

/** Stripe API / network failures surface as 502 with a short, safe message. */
export function stripeError(err: unknown, context: string): AppError {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[billing] ${context}: ${message}`);
  return new AppError(502, `Billing provider error while ${context}. Please try again in a moment.`, 'stripe_unavailable');
}

async function stripeCall<T>(context: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw stripeError(err, context);
  }
}

/* ─── Customer ───────────────────────────────────────────── */

export interface OrgForBilling {
  id: string;
  name: string;
  stripeCustomerId: string | null;
  /** Owner of the org: one free trial per owner, across all their orgs. */
  ownerId: string;
}

/**
 * True when Stripe says an object we have on file no longer exists: deleted in
 * the dashboard, or recorded against the other mode (a test-mode id read with a
 * live key, which is what a test → live migration leaves behind). For a
 * customer, the stored id is dead and the org needs a fresh one, not a 502.
 */
function isMissingResource(err: unknown): boolean {
  const e = err as { type?: string; code?: string; statusCode?: number; message?: string } | null;
  if (!e) return false;
  return e.code === 'resource_missing'
    || (e.statusCode === 404 && e.type === 'StripeInvalidRequestError')
    || /No such (customer|subscription|checkout\.session|checkout session)/i.test(e.message ?? '');
}

/**
 * Stripe customer of an org, created on first use and persisted immediately
 * (before Checkout) so a crash between the two calls never orphans a customer.
 *
 * A stored id that Stripe no longer knows is replaced rather than propagated.
 */
export async function ensureStripeCustomer(org: OrgForBilling, contact: { email: string; name?: string | null; userId?: string }): Promise<string> {
  let stale: string | null = null;

  if (org.stripeCustomerId) {
    try {
      const existing = await getStripe().customers.retrieve(org.stripeCustomerId);
      if (!existing.deleted) return existing.id;
      stale = org.stripeCustomerId;
    } catch (err) {
      if (!isMissingResource(err)) throw stripeError(err, 'reading the billing account');
      stale = org.stripeCustomerId;
    }
  }

  // Stripe replays a 24 h idempotency key, so reusing `customer:<org>` after a
  // stale id would hand back the very customer we are replacing.
  const idempotencyKey = stale ? `customer:${org.id}:${stale}` : `customer:${org.id}`;

  const customer = await stripeCall('creating the billing account', () =>
    getStripe().customers.create({
      email: contact.email,
      name: contact.name || org.name,
      metadata: { orgId: org.id, ...(contact.userId ? { userId: contact.userId } : {}) },
    }, { idempotencyKey }),
  );

  await db.update(organizations)
    .set({
      stripeCustomerId: customer.id,
      // The subscription recorded against a dead customer is dead too: leaving it
      // would make syncSubscription chase an id this account cannot resolve.
      ...(stale ? { stripeSubscriptionId: null, stripePriceId: null, plan: null, subscriptionStatus: null, currentPeriodEnd: null, cancelAtPeriodEnd: 0, graceUntil: null, activatedAt: null } : {}),
    })
    .where(eq(organizations.id, org.id));

  return customer.id;
}

/* ─── Checkout ───────────────────────────────────────────── */

/** UTC day stamp used in Checkout idempotency keys (one session per org/plan/day is reused). */
export function dayStamp(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/* ─── Free trial ─────────────────────────────────────────── */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

/**
 * True when neither the org nor any org owned by `ownerIds` ever had a
 * subscription in our database (a subscription id, a Stripe status or a first
 * activation recorded), and no trial was claimed by those owners — consumed, or
 * reserved by an open Checkout of another org. Cheap: no Stripe call. `/me`
 * uses it to word the paywall; {@link startCheckout} completes it with Stripe.
 */
export async function trialEligibleInDb(orgId: string, ownerIds: string[], exec: Executor = db): Promise<boolean> {
  const owners = [...new Set(ownerIds.filter(Boolean))];
  const ownerClause = owners.length
    ? sql`${organizations.id} = ${orgId} OR ${organizations.ownerId} IN (${sql.join(owners.map((id) => sql`${id}`), sql`, `)})`
    : sql`${organizations.id} = ${orgId}`;
  const [row] = await exec.select({ count: sql<number>`COUNT(*)` })
    .from(organizations)
    .where(sql`(${ownerClause}) AND (${organizations.stripeSubscriptionId} IS NOT NULL OR ${organizations.subscriptionStatus} IS NOT NULL OR ${organizations.activatedAt} IS NOT NULL)`);
  if (Number(row?.count ?? 0) > 0) return false;
  if (!owners.length) return true;
  const claims = await exec.select({ orgId: trialClaims.orgId, consumedAt: trialClaims.consumedAt })
    .from(trialClaims)
    .where(inArray(trialClaims.ownerId, owners));
  return !claims.some((claim) => claim.consumedAt || claim.orgId !== orgId);
}

/** Record that the owner used their free trial (idempotent; the first date wins). */
async function markTrialConsumed(exec: Executor, ownerId: string, orgId: string, now: Date = new Date()): Promise<void> {
  await exec.insert(trialClaims)
    .values({ ownerId, orgId, consumedAt: now })
    .onDuplicateKeyUpdate({ set: { consumedAt: sql`COALESCE(${trialClaims.consumedAt}, ${now})` } });
}

/** A Checkout Session, or `null` when Stripe no longer knows it. */
async function retrieveSessionOrNull(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    return await getStripe().checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (isMissingResource(err)) return null;
    throw stripeError(err, 'reading the checkout session');
  }
}

/**
 * Expire an open Checkout Session and return its final state. A session the
 * customer completed meanwhile cannot be expired: it comes back `complete`.
 */
async function expireSession(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    return await getStripe().checkout.sessions.expire(sessionId);
  } catch (err) {
    if (isMissingResource(err)) return null;
    // Already complete or expired: read what it became.
    return retrieveSessionOrNull(sessionId);
  }
}

/**
 * Decide whether the next Checkout of `org` may carry the free trial, under the
 * owner lock taken by {@link startCheckout}. One trial per owner, ever:
 *
 * - a consumed claim of the owner (or of the user starting the checkout) refuses it;
 * - a claim reserved by another open Checkout refuses it while Stripe says that
 *   session is open, and is released only once Stripe says it expired
 *   (a completed one is marked consumed);
 * - then our database history ({@link trialEligibleInDb}) and Stripe's: any
 *   subscription, whatever its status, on any customer we ever recorded for
 *   these owners' organizations or on the customer about to be used.
 */
async function trialDecision(tx: Tx, org: OrgForBilling, customerId: string, requesterId?: string): Promise<boolean> {
  const owners = [...new Set([org.ownerId, requesterId ?? ''].filter(Boolean))];

  const claims = await tx.select().from(trialClaims).where(inArray(trialClaims.ownerId, owners));
  for (const claim of claims) {
    if (claim.consumedAt) return false;
    const session = claim.checkoutSessionId ? await retrieveSessionOrNull(claim.checkoutSessionId) : null;
    if (session?.status === 'open') return false;
    if (session?.status === 'complete') {
      await markTrialConsumed(tx, claim.ownerId, claim.orgId);
      return false;
    }
    // Stripe confirms the session expired (or never existed): the reservation goes.
    await tx.delete(trialClaims).where(and(eq(trialClaims.ownerId, claim.ownerId), isNull(trialClaims.consumedAt)));
  }

  if (!(await trialEligibleInDb(org.id, owners, tx))) return false;

  const known = await tx.select({ customerId: organizations.stripeCustomerId })
    .from(organizations)
    .where(or(eq(organizations.id, org.id), inArray(organizations.ownerId, owners)));
  const customerIds = new Set([customerId, ...known.map((r) => r.customerId).filter((id): id is string => !!id)]);
  for (const id of customerIds) {
    let history: { data: unknown[] };
    try {
      history = await getStripe().subscriptions.list({ customer: id, status: 'all', limit: 1 });
    } catch (err) {
      if (isMissingResource(err)) continue; // a customer deleted at Stripe has no usable history
      throw stripeError(err, 'checking the subscription history');
    }
    if (history.data.length > 0) return false;
  }
  return true;
}

/* ─── Checkout ───────────────────────────────────────────── */

export interface CreatedCheckout {
  id: string;
  url: string;
  expiresAt: Date | null;
}

/**
 * Hosted Checkout session for a subscription of `plan` on the org's customer.
 * `trialDays > 0` adds a free trial: a card is required (`payment_method_types`
 * pinned to `card`, `payment_method_collection: 'always'`), and a trial that
 * ends without a usable payment method cancels the subscription.
 *
 * Double clicks are handled by the org's checkout reservation, not by Stripe's
 * idempotency key: the key is unique per session so a session expired on
 * purpose is never replayed.
 */
export async function createCheckoutSession(orgId: string, customerId: string, plan: Plan, trialDays = 0): Promise<CreatedCheckout> {
  const trial = trialDays > 0;
  const session = await stripeCall('starting the checkout', () =>
    getStripe().checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceIdFor(plan), quantity: 1 }],
      client_reference_id: orgId,
      subscription_data: {
        metadata: { orgId },
        ...(trial
          ? {
              trial_period_days: trialDays,
              trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } },
            }
          : {}),
      },
      success_url: `${appUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/billing/cancel`,
      automatic_tax: { enabled: true },
      tax_id_collection: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { name: 'auto', address: 'auto' },
      allow_promotion_codes: true,
      payment_method_collection: 'always',
      // A trial must end on a chargeable card: no dynamic payment methods.
      ...(trial ? { payment_method_types: ['card' as const] } : {}),
    }, { idempotencyKey: `checkout:${orgId}:${plan}:${trial ? `trial${trialDays}` : 'paid'}:${randomUUID()}` }),
  );

  if (!session.url) throw new AppError(502, 'Billing provider did not return a checkout URL', 'stripe_unavailable');
  return { id: session.id, url: session.url, expiresAt: session.expires_at ? unixToDate(session.expires_at) : null };
}

export interface CheckoutStart {
  url: string;
  /** The session carries the free trial. */
  trial: boolean;
}

/**
 * Customer/Checkout in one go — used by signup, org creation and the paywall in
 * cloud mode. Offers the free trial (`STRIPE_TRIAL_DAYS`) when the org and its
 * owner are eligible.
 *
 * Every decision runs under a lock on the owner's user row, and leaves durable
 * state behind: the org's open session (`checkout_reservations`, reused while it
 * is open, expired at Stripe before another plan is offered) and the owner's
 * trial reservation (`trial_claims`). A Checkout URL collected and left open for
 * 24 hours therefore still blocks a second trial or a second subscription.
 *
 * `expectTrial: true` (the paywall promised a trial) answers 409
 * `trial_unavailable` instead of silently opening a paid Checkout.
 */
export async function startCheckout(
  org: OrgForBilling,
  plan: Plan,
  contact: { email: string; name?: string | null; userId?: string },
  opts: { trialDays?: number; expectTrial?: boolean } = {},
): Promise<CheckoutStart> {
  const trialDays = opts.trialDays ?? configuredTrialDays;
  const customerId = await ensureStripeCustomer(org, contact);

  const outcome = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, org.ownerId)).for('update');

    const [open] = await tx.select().from(checkoutReservations).where(eq(checkoutReservations.orgId, org.id)).limit(1);
    if (open) {
      let session = await retrieveSessionOrNull(open.sessionId);
      const sameOffer = open.plan === plan && (!!open.trial || !opts.expectTrial);
      if (session?.status === 'open' && sameOffer && session.url) {
        return { kind: 'open' as const, url: session.url, trial: !!open.trial };
      }
      if (session?.status === 'open') session = await expireSession(open.sessionId);
      await tx.delete(checkoutReservations).where(eq(checkoutReservations.orgId, org.id));
      if (session?.status === 'complete') {
        if (open.trial) await markTrialConsumed(tx, org.ownerId, org.id);
        return { kind: 'complete' as const, subscriptionId: idOf(session.subscription as string | { id: string } | null) };
      }
      if (open.trial) {
        await tx.delete(trialClaims).where(and(
          eq(trialClaims.ownerId, org.ownerId),
          eq(trialClaims.orgId, org.id),
          isNull(trialClaims.consumedAt),
        ));
      }
    }

    const trial = trialDays > 0 && await trialDecision(tx, org, customerId, contact.userId);
    if (opts.expectTrial && !trial) {
      throw new AppError(409, 'The free trial is not available for this organization: its owner already used one. Continue to a paid checkout or close.', 'trial_unavailable');
    }
    if (trial) await tx.insert(trialClaims).values({ ownerId: org.ownerId, orgId: org.id });

    const created = await createCheckoutSession(org.id, customerId, plan, trial ? trialDays : 0);
    await tx.insert(checkoutReservations).values({
      orgId: org.id, sessionId: created.id, plan, trial: trial ? 1 : 0, expiresAt: created.expiresAt,
    });
    if (trial) await tx.update(trialClaims).set({ checkoutSessionId: created.id }).where(eq(trialClaims.ownerId, org.ownerId));
    return { kind: 'open' as const, url: created.url, trial };
  });

  if (outcome.kind === 'complete') {
    // The previous session was paid meanwhile: mirror it instead of opening a second subscription.
    if (outcome.subscriptionId) {
      await syncSubscription(outcome.subscriptionId, new Date(), { checkoutOrgId: org.id }).catch((err) => {
        console.warn(`[billing] sync after completed checkout for org ${org.id} failed: ${(err as Error).message}`);
      });
    }
    throw new AppError(409, 'This organization already has a subscription — manage it from the billing portal', 'already_subscribed');
  }
  return { url: outcome.url, trial: outcome.trial };
}

/**
 * Start the paid plan now instead of at the end of the free trial (lifts the
 * trial limits). The subscription is re-read first and must belong to `org`
 * and still be trialing; Stripe then invoices immediately. The result is read
 * back from Stripe rather than taken from the update's answer, which a replayed
 * idempotency key would serve stale. A payment that fails or needs
 * authentication shows up as `past_due` / `incomplete` in the returned status.
 */
export async function endTrialNow(org: { id: string; stripeCustomerId: string | null; stripeSubscriptionId: string }): Promise<SyncResult | null> {
  const subscriptionId = org.stripeSubscriptionId;
  const current = await stripeCall('reading the subscription', () => getStripe().subscriptions.retrieve(subscriptionId));
  const customerId = idOf(current.customer as string | { id: string } | null);
  const belongs = current.metadata?.orgId === org.id || (!!customerId && customerId === org.stripeCustomerId);
  if (!belongs) {
    throw new AppError(409, 'This subscription does not belong to this organization', 'subscription_mismatch');
  }
  if (current.status !== SUBSCRIPTION_STATUS.TRIALING) {
    await syncSubscription(subscriptionId);
    throw new AppError(409, 'This organization is not on a free trial', 'not_trialing');
  }
  await stripeCall('starting the subscription', () =>
    getStripe().subscriptions.update(
      subscriptionId,
      { trial_end: 'now' },
      { idempotencyKey: `end-trial:${subscriptionId}` },
    ),
  );
  return syncSubscription(subscriptionId);
}

/** Retrieve a Checkout Session with its subscription expanded (the `/billing/sync` path). */
export async function retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
  return stripeCall('reading the checkout session', () =>
    getStripe().checkout.sessions.retrieve(sessionId, { expand: ['subscription'] }),
  );
}

/* ─── Portal ─────────────────────────────────────────────── */

export async function createPortalSession(customerId: string): Promise<string> {
  const session = await stripeCall('opening the billing portal', () =>
    getStripe().billingPortal.sessions.create({
      customer: customerId,
      return_url: `${appUrl}/settings`,
      // Without an explicit configuration Stripe uses the account default, which
      // is wrong when the account also serves another product.
      ...(env.STRIPE_PORTAL_CONFIGURATION_ID
        ? { configuration: env.STRIPE_PORTAL_CONFIGURATION_ID }
        : {}),
    }),
  );
  return session.url;
}

/* ─── Sync ───────────────────────────────────────────────── */

function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === 'string' ? ref : ref.id;
}

function unixToDate(seconds: number | null | undefined): Date | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000);
}

/**
 * `current_period_end` moved from the subscription to its items in recent
 * Stripe API versions — read whichever is present.
 */
export function periodEndOf(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as { current_period_end?: number } | undefined;
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  return unixToDate(item?.current_period_end ?? legacy);
}

export interface SyncResult {
  orgId: string;
  plan: Plan | null;
  status: string;
  /** First activation happened during this sync. */
  activated: boolean;
  /** Status transitions worth an email. */
  becamePastDue: boolean;
  becameCanceled: boolean;
}

/** Statuses Stripe never leaves: such a subscription can no longer bill or grant access. */
const TERMINAL_STATUSES: string[] = [SUBSCRIPTION_STATUS.CANCELED, SUBSCRIPTION_STATUS.INCOMPLETE_EXPIRED];

export interface SyncOptions {
  /**
   * Org whose Checkout produced this subscription (verified Checkout return, or
   * a signed `checkout.session.completed`). Only such a subscription may replace
   * a bound one that Stripe does not report as ended yet.
   */
  checkoutOrgId?: string | null;
}

/**
 * Mirror a Stripe subscription into `organizations` and fire the matching
 * side effects (idempotent, best effort). Resolves to `null` when no org owns
 * the subscription, or when it was superseded (logged, never thrown — a webhook
 * must still return 200).
 *
 * Ordering: the org row is locked and the subscription re-read from Stripe
 * under that lock, so concurrent syncs apply Stripe's state in the order they
 * read it — an old event or a slow refresh can never overwrite a newer state.
 *
 * Binding: once an org tracks a subscription, a different one replaces it only
 * when it comes from this org's own Checkout, or when Stripe says the tracked
 * one has ended (a resubscription). A canceled or expired subscription never
 * displaces anything: a delayed deletion of a predecessor is ignored.
 */
export async function syncSubscription(subscriptionId: string, now: Date = new Date(), opts: SyncOptions = {}): Promise<SyncResult | null> {
  const stripe = getStripe();
  const first = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
  const target = await resolveOrg(first);
  if (!target) {
    console.error(`[billing] subscription ${first.id} (customer ${idOf(first.customer as string | { id: string } | null) ?? '?'}) matches no organization`);
    return null;
  }

  const applied = await db.transaction(async (tx) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, target.id)).for('update');
    if (!org) return null;
    const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
    if (!(await mayBind(org, sub, opts.checkoutOrgId === org.id))) {
      console.warn(`[billing] subscription ${sub.id} (${sub.status}) ignored for org ${org.id}: it tracks ${org.stripeSubscriptionId}`);
      return null;
    }
    return writeMirror(tx, org, sub, now);
  });
  if (!applied) return null;

  const { org, result, graceUntil, trialEndsAt, isLive } = applied;
  invalidateEntitlement(org.id);

  // Activation doubles as email verification: Stripe collected the address.
  if (isLive) {
    await db.update(users)
      .set({ emailVerifiedAt: now })
      .where(sql`${users.id} = ${org.ownerId} AND ${users.emailVerifiedAt} IS NULL`)
      .catch(() => {});
  }

  await notify(org, result, graceUntil, trialEndsAt).catch((err) => {
    console.warn(`[billing] notification for org ${org.id} failed: ${(err as Error).message}`);
  });

  return result;
}

/** Org lookup order: by subscription id → by metadata.orgId → by customer id. */
async function resolveOrg(sub: Stripe.Subscription): Promise<OrgRow | null> {
  const customerId = idOf(sub.customer as string | { id: string } | null);
  const metadataOrgId = sub.metadata?.orgId || null;
  let org = await findOrg((o) => eq(o.stripeSubscriptionId, sub.id));
  if (!org && metadataOrgId) org = await findOrg((o) => eq(o.id, metadataOrgId));
  if (!org && customerId) org = await findOrg((o) => eq(o.stripeCustomerId, customerId));
  return org;
}

/** May `sub` become (or stay) the subscription mirrored on `org`? See {@link syncSubscription}. */
async function mayBind(org: OrgRow, sub: Stripe.Subscription, fromOwnCheckout: boolean): Promise<boolean> {
  if (!org.stripeSubscriptionId || org.stripeSubscriptionId === sub.id) return true;
  if (TERMINAL_STATUSES.includes(sub.status)) return false;
  if (fromOwnCheckout) return true;
  try {
    const tracked = await getStripe().subscriptions.retrieve(org.stripeSubscriptionId);
    return TERMINAL_STATUSES.includes(tracked.status);
  } catch (err) {
    if (isMissingResource(err)) return true;
    throw err;
  }
}

/** Write the mirror (inside the org lock). */
async function writeMirror(tx: Tx, org: OrgRow, sub: Stripe.Subscription, now: Date) {
  const customerId = idOf(sub.customer as string | { id: string } | null);
  const priceId = sub.items?.data?.[0]?.price?.id ?? null;
  const mappedPlan = planForPrice(priceId);
  if (priceId && !mappedPlan) {
    console.error(`[billing] subscription ${sub.id} has unknown price ${priceId} — keeping plan "${org.plan}"`);
  }
  const plan = (mappedPlan ?? (org.plan as Plan | null)) ?? null;

  const status = sub.status;
  const previousStatus = org.stripeSubscriptionId === sub.id ? org.subscriptionStatus : null;
  const isLive = status === SUBSCRIPTION_STATUS.ACTIVE || status === SUBSCRIPTION_STATUS.TRIALING;

  const graceUntil = status === SUBSCRIPTION_STATUS.PAST_DUE
    ? ((previousStatus === SUBSCRIPTION_STATUS.PAST_DUE ? org.graceUntil : null) ?? new Date(now.getTime() + GRACE_DAYS * 86_400_000))
    : null;
  const activatedAt = org.activatedAt ?? (isLive ? now : null);
  const activated = !org.activatedAt && !!activatedAt;

  await tx.update(organizations)
    .set({
      plan,
      subscriptionStatus: status,
      stripeSubscriptionId: sub.id,
      stripeCustomerId: customerId ?? org.stripeCustomerId,
      stripePriceId: priceId,
      currentPeriodEnd: periodEndOf(sub),
      cancelAtPeriodEnd: sub.cancel_at_period_end ? 1 : 0,
      graceUntil,
      activatedAt,
    })
    .where(eq(organizations.id, org.id));

  // A subscription that trialed (or trials) consumed the owner's one trial, and
  // the org's Checkout is done once something is live.
  const trialed = status === SUBSCRIPTION_STATUS.TRIALING || (sub as { trial_start?: number | null }).trial_start != null;
  if (trialed) await markTrialConsumed(tx, org.ownerId, org.id, now);
  if (isLive) await tx.delete(checkoutReservations).where(eq(checkoutReservations.orgId, org.id));

  const result: SyncResult = {
    orgId: org.id,
    plan,
    status,
    activated,
    becamePastDue: status === SUBSCRIPTION_STATUS.PAST_DUE && previousStatus !== SUBSCRIPTION_STATUS.PAST_DUE,
    becameCanceled: status === SUBSCRIPTION_STATUS.CANCELED && previousStatus !== SUBSCRIPTION_STATUS.CANCELED,
  };
  const trialEndsAt = status === SUBSCRIPTION_STATUS.TRIALING ? periodEndOf(sub) : undefined;
  return { org, result, graceUntil, trialEndsAt, isLive };
}

type OrgRow = typeof organizations.$inferSelect;

async function findOrg(where: (o: typeof organizations) => ReturnType<typeof eq>): Promise<OrgRow | null> {
  const [row] = await db.select().from(organizations).where(where(organizations)).limit(1);
  return row ?? null;
}

async function ownerContact(org: OrgRow): Promise<{ email: string; name: string | null } | null> {
  const [owner] = await db.select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, org.ownerId))
    .limit(1);
  return owner ?? null;
}

/** Welcome / payment-failed / canceled emails — one per transition, best effort. */
async function notify(org: OrgRow, result: SyncResult, graceUntil: Date | null, trialEndsAt: Date | null | undefined): Promise<void> {
  if (!result.activated && !result.becamePastDue && !result.becameCanceled) return;
  const owner = await ownerContact(org);
  if (!owner) return;

  if (result.activated) {
    await sendEmail({ to: owner.email, ...welcomeTemplate({ name: owner.name, orgName: org.name, plan: result.plan ?? 'pro', trialEndsAt }) });
  }
  if (result.becamePastDue) {
    await sendEmail({ to: owner.email, ...paymentFailedTemplate({ orgName: org.name, graceUntil }) });
  }
  if (result.becameCanceled) {
    await sendEmail({ to: owner.email, ...subscriptionCanceledTemplate({ orgName: org.name }) });
  }
}

/* ─── Webhook ────────────────────────────────────────────── */

/** `INSERT IGNORE` — false when the event was already processed. */
export async function claimStripeEvent(eventId: string, type: string): Promise<boolean> {
  const [result] = await db.insert(stripeEvents)
    .ignore()
    .values({ id: eventId, type });
  return result.affectedRows > 0;
}

/** Forget a claimed event so Stripe's retry gets processed (after an internal error). */
export async function releaseStripeEvent(eventId: string): Promise<void> {
  await db.delete(stripeEvents).where(eq(stripeEvents.id, eventId)).catch(() => {});
}

/** Subscription id an event refers to, or null when the event carries none. */
export function subscriptionIdOfEvent(event: Stripe.Event): string | null {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      return idOf(session.subscription as string | { id: string } | null);
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const sub = event.data.object as Stripe.Subscription;
      return sub.id;
    }
    case 'invoice.paid':
    case 'invoice.payment_failed':
    case 'invoice.payment_action_required': {
      const invoice = event.data.object as Stripe.Invoice & {
        subscription?: string | { id: string } | null;
        parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
      };
      // Recent API versions moved `invoice.subscription` under `parent.subscription_details`.
      return idOf(invoice.subscription ?? invoice.parent?.subscription_details?.subscription ?? null);
    }
    default:
      return null;
  }
}

/** Route a verified webhook event. Returns what was done (for the response / logs). */
export async function handleStripeEvent(event: Stripe.Event): Promise<{ handled: boolean; subscriptionId: string | null }> {
  const subscriptionId = subscriptionIdOfEvent(event);
  if (!subscriptionId) return { handled: false, subscriptionId: null };
  // A completed Checkout names the org it was opened for (client_reference_id, set by us).
  const checkoutOrgId = event.type === 'checkout.session.completed'
    ? ((event.data.object as Stripe.Checkout.Session).client_reference_id ?? null)
    : null;
  await syncSubscription(subscriptionId, new Date(), { checkoutOrgId });
  return { handled: true, subscriptionId };
}

// A trial mirror seen past its end means a missed webhook: re-read it from Stripe.
setStaleTrialRefresher((_orgId, subscriptionId) => syncSubscription(subscriptionId));

/* ─── Pending customers (reconcile) ──────────────────────── */

/** Orgs whose subscription must be re-read from Stripe. */
export async function orgsWithSubscription(): Promise<{ id: string; stripeSubscriptionId: string }[]> {
  const rows = await db.select({ id: organizations.id, stripeSubscriptionId: organizations.stripeSubscriptionId })
    .from(organizations)
    .where(sql`${organizations.stripeSubscriptionId} IS NOT NULL`);
  return rows.filter((r): r is { id: string; stripeSubscriptionId: string } => !!r.stripeSubscriptionId);
}

/** Orgs that started a checkout but never activated (kept pending; the paywall handles them). */
export async function countPendingOrgs(): Promise<number> {
  const [row] = await db.select({ count: sql<number>`COUNT(*)` })
    .from(organizations)
    .where(sql`${organizations.stripeCustomerId} IS NOT NULL AND ${organizations.stripeSubscriptionId} IS NULL AND ${organizations.activatedAt} IS NULL`);
  return Number(row?.count ?? 0);
}
