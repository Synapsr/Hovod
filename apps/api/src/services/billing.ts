import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import Stripe from 'stripe';
import {
  organizations,
  unwrapDbError,
  users,
  stripeEvents,
  trialClaims,
  checkoutReservations,
  withDeadlockRetry,
  CHECKOUT_STATUS,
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
  /**
   * Every currency Stripe can charge this price in (its own plus the price's
   * `currency_options`), lowercase, with the monthly amount in each.
   */
  currencies: Record<string, number>;
}

/**
 * Currencies whose Stripe amounts are not in hundredths: zero-decimal ones are
 * whole units, three-decimal ones are thousandths.
 * https://docs.stripe.com/currencies#special-cases
 */
const ZERO_DECIMAL_CURRENCIES = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
const THREE_DECIMAL_CURRENCIES = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);

/** A Stripe amount (smallest currency unit) in whole currency units. */
export function fromStripeAmount(unitAmount: number, currency: string): number {
  const code = currency.toLowerCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return unitAmount;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return unitAmount / 1000;
  return unitAmount / 100;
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
        const price = await getStripe().prices.retrieve(priceIdFor(plan), { expand: ['currency_options'] });
        // Tiered prices carry no unit_amount; there is nothing sensible to show.
        if (price.unit_amount === null) return null;
        const amount = fromStripeAmount(price.unit_amount, price.currency);
        const currencies: Record<string, number> = { [price.currency.toLowerCase()]: amount };
        for (const [code, option] of Object.entries(price.currency_options ?? {})) {
          if (typeof option?.unit_amount === 'number') currencies[code.toLowerCase()] = fromStripeAmount(option.unit_amount, code);
        }
        return [plan, { amount, currency: price.currency.toLowerCase(), currencies }] as const;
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

/**
 * The currency Checkout should charge `plan` in for a visitor who asked for
 * `requested` (the site's `cur`): that code, lowercase, when the plan's Stripe
 * price can be charged in it, otherwise `null` and Checkout uses the price's
 * own currency. Never a conversion: only what the price itself carries.
 */
export function supportedCurrency(price: PlanPrice | undefined, requested: string | null | undefined): string | null {
  if (!price || !requested) return null;
  const code = requested.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(price.currencies ?? {}, code) ? code : null;
}

/**
 * The currency to pass to Checkout. Stripe locks a customer to the currency of
 * its first subscription or invoice and refuses a Checkout in any other one, so
 * a locked customer gets its own currency (when the price supports it) whatever
 * was asked for; otherwise the requested currency when the price supports it.
 * `null`: let Checkout use the price's own currency.
 */
export function checkoutCurrency(
  price: PlanPrice | undefined,
  requested: string | null | undefined,
  customerCurrency: string | null | undefined,
): string | null {
  if (customerCurrency) return supportedCurrency(price, customerCurrency);
  return supportedCurrency(price, requested);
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

interface CustomerState {
  /** Stripe still knows the customer (a deleted or unknown one does not exist). */
  exists: boolean;
  /** The currency Stripe locked the customer to (its first subscription or invoice), lowercase. */
  currency: string | null;
}

/** What Stripe says about a stored customer. Transient errors throw a 502. */
async function customerState(customerId: string): Promise<CustomerState> {
  try {
    const customer = await getStripe().customers.retrieve(customerId) as { deleted?: boolean; currency?: string | null };
    if (customer.deleted) return { exists: false, currency: null };
    return { exists: true, currency: customer.currency ? customer.currency.toLowerCase() : null };
  } catch (err) {
    if (isMissingResource(err)) return { exists: false, currency: null };
    throw stripeError(err, 'reading the billing account');
  }
}

/** A locked currency never changes for a customer; an unlocked one may lock at its first subscription. */
const LOCKED_CURRENCY_TTL_MS = 60 * 60 * 1000;
/** How long /v1/auth/me waits for Stripe before showing the default prices. */
export const LOCKED_CURRENCY_LOOKUP_MS = 1500;
const UNLOCKED_CURRENCY_TTL_MS = 5 * 60 * 1000;
const lockedCurrencyCache = new Map<string, { at: number; currency: string | null }>();

/**
 * The currency Stripe locked the customer to, for the paywall to show the
 * offers in the currency Checkout will charge ({@link checkoutCurrency}).
 * Cached per customer, and never an error: Stripe unreachable answers the last
 * known value, or `null` (the page then shows its usual currency).
 */
export async function lockedCustomerCurrency(customerId: string | null | undefined): Promise<string | null> {
  if (!customerId) return null;
  const cached = lockedCurrencyCache.get(customerId);
  if (cached && Date.now() - cached.at < (cached.currency ? LOCKED_CURRENCY_TTL_MS : UNLOCKED_CURRENCY_TTL_MS)) {
    return cached.currency;
  }
  // A display aid for the paywall: never hold /v1/auth/me on a slow Stripe.
  // A lookup that misses the bound keeps running and fills the cache for the
  // next request.
  const lookup = customerState(customerId).then((state) => {
    const currency = state.exists ? state.currency : null;
    if (lockedCurrencyCache.size > 10_000) lockedCurrencyCache.clear();
    lockedCurrencyCache.set(customerId, { at: Date.now(), currency });
    return currency;
  });
  lookup.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, LOCKED_CURRENCY_LOOKUP_MS, undefined);
    timer.unref?.();
  });
  try {
    const currency = await Promise.race([lookup, late]);
    return currency === undefined ? cached?.currency ?? null : currency;
  } catch {
    return cached?.currency ?? null;
  } finally {
    clearTimeout(timer);
  }
}

/** Where a signup came from (the site's signup link), kept on the Stripe customer. */
export interface SignupAttribution {
  src?: string;
  placement?: string;
}

export interface CheckoutContact {
  email: string;
  name?: string | null;
  userId?: string;
  attribution?: SignupAttribution;
}

function attributionMetadata(attribution: SignupAttribution | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (attribution?.src) out.signup_src = attribution.src;
  if (attribution?.placement) out.signup_placement = attribution.placement;
  return out;
}

/**
 * Give the org a new Stripe customer, under the org lock held by
 * {@link startCheckout}: `stale` is the id the locked row holds (`null` for a
 * first customer), and the new id is written only while the row still holds it
 * (compare-and-set). Nothing else changes: the subscription mirror and the plan
 * are never cleared here — whether a subscription can still bill is Stripe's
 * answer ({@link liveSubscriptionOf}), not the customer's.
 *
 * Stripe replays a 24 h idempotency key, so the key names the stale id:
 * reusing `customer:<org>` after a stale id would hand back the very customer
 * being replaced, while a crash between the create and the commit gets the same
 * customer back on retry.
 */
async function replaceCustomer(tx: Tx, org: OrgRow, contact: CheckoutContact): Promise<string> {
  const stale = org.stripeCustomerId;
  const customer = await stripeCall('creating the billing account', () =>
    getStripe().customers.create({
      email: contact.email,
      name: contact.name || org.name,
      metadata: { orgId: org.id, ...(contact.userId ? { userId: contact.userId } : {}), ...attributionMetadata(contact.attribution) },
    }, { idempotencyKey: stale ? `customer:${org.id}:${stale}` : `customer:${org.id}` }),
  );
  const [updated] = await tx.update(organizations)
    .set({ stripeCustomerId: customer.id })
    .where(and(eq(organizations.id, org.id), stale ? eq(organizations.stripeCustomerId, stale) : isNull(organizations.stripeCustomerId)));
  if (updated.affectedRows === 0) {
    throw new AppError(409, 'The billing account of this organization changed meanwhile — please try again', 'billing_account_changed');
  }
  return customer.id;
}

/**
 * A subscription of the org that can still bill (any status but `canceled` /
 * `incomplete_expired`): the one the mirror tracks, read from Stripe whatever
 * the mirror says, or any other on the org's customer. `null` when Stripe
 * confirms there is none. Stripe reads only.
 */
async function liveSubscriptionOf(org: OrgRow, customerId: string | null): Promise<string | null> {
  let onCustomer: { id: string; status: string }[] = [];
  if (customerId) {
    try {
      onCustomer = (await getStripe().subscriptions.list({ customer: customerId, limit: 100 })).data;
    } catch (err) {
      if (!isMissingResource(err)) throw stripeError(err, 'checking the subscriptions');
    }
  }
  const live = onCustomer.filter((sub) => !TERMINAL_STATUSES.includes(sub.status));
  const tracked = org.stripeSubscriptionId;
  if (tracked) {
    if (live.some((sub) => sub.id === tracked)) return tracked;
    if (!onCustomer.some((sub) => sub.id === tracked)) {
      try {
        const sub = await getStripe().subscriptions.retrieve(tracked);
        if (!TERMINAL_STATUSES.includes(sub.status)) return sub.id;
      } catch (err) {
        if (!isMissingResource(err)) throw stripeError(err, 'reading the subscription');
      }
    }
  }
  return live[0]?.id ?? null;
}

/**
 * True only when Stripe confirms it no longer knows the subscription (deleted,
 * or the other mode's id). A transient error is not a confirmation: false.
 */
async function subscriptionMissing(subscriptionId: string): Promise<boolean> {
  try {
    await getStripe().subscriptions.retrieve(subscriptionId);
    return false;
  } catch (err) {
    if (isMissingResource(err)) return true;
    console.warn(`[billing] could not read subscription ${subscriptionId}: ${(err as Error).message}`);
    return false;
  }
}

/* ─── Checkout ───────────────────────────────────────────── */

/** UTC day stamp used in Checkout idempotency keys (one session per org/plan/day is reused). */
export function dayStamp(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/* ─── Locks ──────────────────────────────────────────────── */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;
type OrgRow = typeof organizations.$inferSelect;
type CheckoutRow = typeof checkoutReservations.$inferSelect;
type ClaimRow = typeof trialClaims.$inferSelect;

/**
 * Lock the given users' rows (sorted, so every caller takes them in the same
 * order) and then the organization row. Every checkout decision and every sync
 * takes its locks this way — users first, then the org — and touches
 * `checkout_reservations` / `trial_claims` only by primary key after a plain
 * read, so these transactions cannot deadlock with one another.
 */
async function lockUsersThenOrg(tx: Tx, userIds: string[], orgId: string): Promise<OrgRow | null> {
  for (const id of [...new Set(userIds.filter(Boolean))].sort()) {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for('update');
  }
  const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId)).for('update');
  return org ?? null;
}

/** Statuses for which the org already has a subscription a new Checkout would duplicate. */
const LIVE_STATUSES: string[] = [SUBSCRIPTION_STATUS.ACTIVE, SUBSCRIPTION_STATUS.TRIALING, SUBSCRIPTION_STATUS.PAST_DUE];

/** Statuses Stripe never leaves: such a subscription can no longer bill or grant access. */
const TERMINAL_STATUSES: string[] = [SUBSCRIPTION_STATUS.CANCELED, SUBSCRIPTION_STATUS.INCOMPLETE_EXPIRED];

/* ─── Free trial ─────────────────────────────────────────── */

/**
 * True when neither the org nor any org owned by `ownerIds` ever had a
 * subscription in our database (a subscription id, a Stripe status or a first
 * activation recorded), and no trial was claimed by those owners — consumed, or
 * reserved by another org's Checkout that has not reached its expiry. Cheap: no
 * Stripe call. `/me` uses it to word the paywall; {@link startCheckout}
 * completes it with Stripe.
 */
export async function trialEligibleInDb(orgId: string, ownerIds: string[], exec: Executor = db, now: Date = new Date()): Promise<boolean> {
  const owners = [...new Set(ownerIds.filter(Boolean))];
  const ownerClause = owners.length
    ? sql`${organizations.id} = ${orgId} OR ${organizations.ownerId} IN (${sql.join(owners.map((id) => sql`${id}`), sql`, `)})`
    : sql`${organizations.id} = ${orgId}`;
  const [row] = await exec.select({ count: sql<number>`COUNT(*)` })
    .from(organizations)
    .where(sql`(${ownerClause}) AND (${organizations.stripeSubscriptionId} IS NOT NULL OR ${organizations.subscriptionStatus} IS NOT NULL OR ${organizations.activatedAt} IS NOT NULL)`);
  if (Number(row?.count ?? 0) > 0) return false;
  if (!owners.length) return true;
  const claims = await exec.select({ orgId: trialClaims.orgId, consumedAt: trialClaims.consumedAt, expiresAt: trialClaims.expiresAt })
    .from(trialClaims)
    .where(inArray(trialClaims.ownerId, owners));
  return !claims.some((claim) => claim.consumedAt
    || (claim.orgId !== orgId && !(claim.expiresAt && claim.expiresAt.getTime() <= now.getTime())));
}

/** Record that the owner used their free trial (the first date wins). Under the owner's lock. */
async function consumeTrialClaim(tx: Tx, ownerId: string, orgId: string, now: Date = new Date()): Promise<void> {
  const [claim] = await tx.select({ consumedAt: trialClaims.consumedAt }).from(trialClaims).where(eq(trialClaims.ownerId, ownerId)).limit(1);
  if (!claim) {
    await tx.insert(trialClaims).values({ ownerId, orgId, consumedAt: now });
  } else if (!claim.consumedAt) {
    await tx.update(trialClaims).set({ consumedAt: now }).where(eq(trialClaims.ownerId, ownerId));
  }
}

/** Drop the owner's trial reservation held by `sessionId` (Stripe confirmed it expired). Under the owner's lock. */
async function releaseTrialClaim(tx: Tx, ownerId: string, sessionId: string | null): Promise<void> {
  const [claim] = await tx.select().from(trialClaims).where(eq(trialClaims.ownerId, ownerId)).limit(1);
  if (!claim || claim.consumedAt || claim.checkoutSessionId !== sessionId) return;
  await tx.delete(trialClaims).where(and(eq(trialClaims.ownerId, ownerId), isNull(trialClaims.consumedAt)));
}

/** A Checkout Session, or `null` when Stripe no longer knows it. Transient errors throw a 502. */
async function retrieveSessionOrNull(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    return await getStripe().checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (isMissingResource(err)) return null;
    throw stripeError(err, 'reading the checkout session');
  }
}

/**
 * Expire an open Checkout Session and return its final state, but only once
 * Stripe confirms it: `expired`, `complete` (the customer paid meanwhile), or
 * `null` when Stripe does not know it. Anything else — a transient error and the
 * session still open, or unreadable — throws a retryable 502, and the caller's
 * transaction keeps the reservation as it was.
 */
async function expireSessionConfirmed(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    const expired = await getStripe().checkout.sessions.expire(sessionId);
    if (expired.status === 'expired') return expired;
  } catch (err) {
    if (isMissingResource(err)) return null;
    console.warn(`[billing] could not expire checkout session ${sessionId}: ${(err as Error).message}`);
  }
  const final = await retrieveSessionOrNull(sessionId);
  if (final === null || final.status === 'expired' || final.status === 'complete') return final;
  throw new AppError(502, 'Billing provider error while closing the previous checkout. Please try again in a moment.', 'stripe_unavailable');
}

/**
 * Decide whether the next Checkout of `org` may carry the free trial, under the
 * owners' locks taken by {@link startCheckout}. One trial per owner, ever:
 *
 * - a consumed claim of the owner (or of the user starting the checkout) refuses it;
 * - a claim reserved by another open Checkout refuses it while Stripe says that
 *   session is open, and is released only once Stripe says it expired
 *   (a completed one is marked consumed);
 * - then our database history ({@link trialEligibleInDb}) and Stripe's: any
 *   subscription, whatever its status, on any customer we ever recorded for
 *   these owners' organizations or on the customer about to be used.
 */
async function trialDecision(tx: Tx, org: OrgForBilling, customerId: string, owners: string[]): Promise<boolean> {
  const claims: ClaimRow[] = await tx.select().from(trialClaims).where(inArray(trialClaims.ownerId, owners));
  for (const claim of claims) {
    if (claim.consumedAt) return false;
    const session = claim.checkoutSessionId ? await retrieveSessionOrNull(claim.checkoutSessionId) : null;
    if (session?.status === 'open') return false;
    if (session?.status === 'complete') {
      await consumeTrialClaim(tx, claim.ownerId, claim.orgId);
      return false;
    }
    // Stripe confirms the session expired (or never existed): the reservation goes.
    await releaseTrialClaim(tx, claim.ownerId, claim.checkoutSessionId);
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
export async function createCheckoutSession(orgId: string, customerId: string, plan: Plan, trialDays = 0, currency: string | null = null): Promise<CreatedCheckout> {
  const trial = trialDays > 0;
  const session = await stripeCall('starting the checkout', () =>
    getStripe().checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceIdFor(plan), quantity: 1 }],
      // One of the price's own currency options (see checkoutCurrency); absent, the price's currency.
      ...(currency ? { currency } : {}),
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

const ALREADY_SUBSCRIBED = 'This organization already has a subscription — manage it from the billing portal';

type CheckoutOutcome =
  | { kind: 'open'; url: string; trial: boolean; planChanged: boolean }
  | { kind: 'subscribed' }
  | { kind: 'live'; subscriptionId: string }
  | { kind: 'completing'; sessionId: string; subscriptionId: string | null };

/**
 * Customer/Checkout in one go — used by signup, org creation and the paywall in
 * cloud mode. Offers the free trial (`STRIPE_TRIAL_DAYS`) when the org and its
 * owner are eligible. Implements the checkout state machine of docs/cloud.md:
 *
 * - under the owner's (and requester's) user row lock and the org row lock, the
 *   org is re-read: a live mirror, or a checkout `completing`, answers 409
 *   `already_subscribed` (the completing subscription is synced again; one Stripe
 *   no longer knows settles instead);
 * - the customer is resolved from the locked row: a stored id Stripe still knows
 *   is kept, a dead one is replaced (compare-and-set) only when a new session is
 *   about to be issued, and the subscription mirror is never cleared;
 * - Stripe is asked whether a subscription of the org can still bill (the one the
 *   mirror tracks, whatever the mirror says, and any other on the customer): if
 *   one can, no URL is handed out — an open session is expired, the subscription
 *   mirrored and the answer is 409 `already_subscribed`;
 * - the org's `open` session is returned again for the same offer; otherwise it
 *   is expired at Stripe and a new one issued only once Stripe confirms the
 *   expiry (a transient error answers 502 and keeps the reservation); a session
 *   found complete moves to `completing` instead;
 * - a new session is recorded as `open`, with the chosen plan written to the org
 *   in the same transaction, and its URL returned only after that commit.
 *
 * The transaction calls Stripe, so it is never retried; its locks are always
 * taken users first, then the org, which keeps it deadlock-free.
 *
 * `expectTrial: true` (the paywall promised a trial) answers 409
 * `trial_unavailable` instead of opening a paid Checkout.
 */
export async function startCheckout(
  org: OrgForBilling,
  plan: Plan,
  contact: CheckoutContact,
  opts: { trialDays?: number; expectTrial?: boolean; currency?: string | null } = {},
): Promise<CheckoutStart> {
  const trialDays = opts.trialDays ?? configuredTrialDays;
  const price = (await planPricing())[plan];
  const owners = [...new Set([org.ownerId, contact.userId ?? ''].filter(Boolean))];
  // Read before taking any lock (the common case then needs no Stripe call under
  // them), and trusted under the locks only if the org still stores that very id.
  const checked = org.stripeCustomerId ? { id: org.stripeCustomerId, ...(await customerState(org.stripeCustomerId)) } : null;

  const outcome = await db.transaction(async (tx): Promise<CheckoutOutcome> => {
    const locked = await lockUsersThenOrg(tx, owners, org.id);
    if (!locked) throw new AppError(404, 'Organization not found');
    if (locked.subscriptionStatus && LIVE_STATUSES.includes(locked.subscriptionStatus)) return { kind: 'subscribed' };

    let [current]: (CheckoutRow | undefined)[] = await tx.select().from(checkoutReservations).where(eq(checkoutReservations.orgId, org.id)).limit(1);
    if (current?.status === CHECKOUT_STATUS.COMPLETING) {
      // A subscription Stripe no longer knows (e.g. a test-mode id after going
      // live) leaves nothing to wait for.
      if (!current.subscriptionId || !(await subscriptionMissing(current.subscriptionId))) {
        return { kind: 'completing', sessionId: current.sessionId, subscriptionId: current.subscriptionId };
      }
      await setCheckoutState(tx, org.id, current.sessionId, CHECKOUT_STATUS.MIRRORED, current.subscriptionId);
      current = { ...current, status: CHECKOUT_STATUS.MIRRORED };
    }

    // The customer of the locked row. A dead one is only replaced when a new
    // session is about to be issued (never while a subscription can bill).
    const stored = locked.stripeCustomerId;
    const storedState = !stored ? null : checked?.id === stored ? checked : await customerState(stored);
    const storedAlive = !!storedState?.exists;
    let customerId: string | null = storedAlive ? stored : null;
    const customer = async () => (customerId ??= await replaceCustomer(tx, locked, contact));

    // The currency of a new session: the customer's locked one, else the one asked
    // for, when the price supports it (else the price's own). An open session is
    // handed out again only in that effective currency.
    const currency = checkoutCurrency(price, opts.currency, storedAlive ? storedState?.currency : null);
    const effectiveCurrency = currency ?? price?.currency ?? null;
    const sameCurrency = (session: { currency?: string | null }) =>
      !effectiveCurrency || session.currency?.toLowerCase() === effectiveCurrency;

    // Stripe, not the mirror, says whether a subscription of this org can still bill.
    const live = await liveSubscriptionOf(locked, customerId);

    let trial: boolean | null = null;
    const decideTrial = async () => {
      trial ??= trialDays > 0 && await trialDecision(tx, org, await customer(), owners);
      return trial;
    };

    if (current?.status === CHECKOUT_STATUS.OPEN) {
      let session = await retrieveSessionOrNull(current.sessionId);
      if (session?.status === 'open') {
        // Never handed out again while a subscription can bill, nor on a dead customer.
        if (!live && storedAlive) {
          if (current.trial) {
            // The trial is held by this very session.
            if (current.plan === plan && sameCurrency(session) && session.url) return { kind: 'open', url: session.url, trial: true, planChanged: await writePlan(tx, locked, plan) };
          } else {
            // A paid offer is reused only while the owner's trial is still unavailable
            // (another org's trial session may have expired since).
            const trialNow = await decideTrial();
            if (opts.expectTrial && !trialNow) throw trialUnavailable();
            if (current.plan === plan && !trialNow && sameCurrency(session) && session.url) return { kind: 'open', url: session.url, trial: false, planChanged: await writePlan(tx, locked, plan) };
          }
        }
        session = await expireSessionConfirmed(current.sessionId);
      }
      if (session?.status === 'complete') {
        const subscriptionId = idOf(session.subscription as string | { id: string } | null);
        if (!subscriptionId) throw stripeError(new Error(`session ${current.sessionId} is complete without a subscription`), 'reading the checkout session');
        if (current.trial) await consumeTrialClaim(tx, org.ownerId, org.id);
        if (subscriptionId !== locked.stripeSubscriptionId) {
          await setCheckoutState(tx, org.id, current.sessionId, CHECKOUT_STATUS.COMPLETING, subscriptionId);
          return { kind: 'completing', sessionId: current.sessionId, subscriptionId };
        }
        // Its subscription is the one already tracked: nothing to wait for (whether
        // it can still bill is Stripe's answer above).
        await setCheckoutState(tx, org.id, current.sessionId, CHECKOUT_STATUS.MIRRORED, subscriptionId);
        trial = false;
      } else if (current.trial) {
        // Stripe confirms the session expired (or never existed): its trial reservation goes.
        await releaseTrialClaim(tx, org.ownerId, current.sessionId);
      }
    }

    if (live) return { kind: 'live', subscriptionId: live };

    const withTrial = await decideTrial();
    if (opts.expectTrial && !withTrial) throw trialUnavailable();

    const created = await createCheckoutSession(org.id, await customer(), plan, withTrial ? trialDays : 0, currency);
    const next = {
      sessionId: created.id, plan, trial: withTrial ? 1 : 0, status: CHECKOUT_STATUS.OPEN,
      subscriptionId: null, expiresAt: created.expiresAt, createdAt: new Date(),
    };
    if (current) {
      await tx.update(checkoutReservations).set(next).where(eq(checkoutReservations.orgId, org.id));
    } else {
      await tx.insert(checkoutReservations).values({ orgId: org.id, ...next });
    }
    if (withTrial) {
      await tx.insert(trialClaims).values({ ownerId: org.ownerId, orgId: org.id, checkoutSessionId: created.id, expiresAt: created.expiresAt });
    }
    return { kind: 'open', url: created.url, trial: withTrial, planChanged: await writePlan(tx, locked, plan) };
  });

  if (outcome.kind === 'completing') {
    // The authorized session was paid: mirror its subscription instead of opening a
    // second one. The state stays `completing` until that succeeds.
    if (outcome.subscriptionId) {
      await syncSubscription(outcome.subscriptionId, new Date(), { checkout: { orgId: org.id, sessionId: outcome.sessionId } }).catch((err) => {
        console.warn(`[billing] sync after completed checkout for org ${org.id} failed: ${(err as Error).message}`);
      });
    }
    throw new AppError(409, ALREADY_SUBSCRIBED, 'already_subscribed');
  }
  if (outcome.kind === 'live') {
    // Stripe holds a subscription of this org that can still bill: mirror it
    // rather than open a second one.
    await syncSubscription(outcome.subscriptionId).catch((err) => {
      console.warn(`[billing] sync of live subscription ${outcome.subscriptionId} for org ${org.id} failed: ${(err as Error).message}`);
    });
    throw new AppError(409, ALREADY_SUBSCRIBED, 'already_subscribed');
  }
  if (outcome.kind === 'subscribed') throw new AppError(409, ALREADY_SUBSCRIBED, 'already_subscribed');
  if (outcome.planChanged) invalidateEntitlement(org.id);
  return { url: outcome.url, trial: outcome.trial };
}

function trialUnavailable(): AppError {
  return new AppError(409, 'The free trial is not available for this organization: its owner already used one. Continue to a paid checkout or close.', 'trial_unavailable');
}

/** Remember the plan the user picked (the paywall and limits know it before activation). In the checkout transaction. */
async function writePlan(tx: Tx, org: OrgRow, plan: Plan): Promise<boolean> {
  if (org.plan === plan) return false;
  await tx.update(organizations).set({ plan }).where(eq(organizations.id, org.id));
  return true;
}

/** Move the org's checkout to `status`, only while it still refers to `sessionId`. */
async function setCheckoutState(tx: Tx, orgId: string, sessionId: string, status: string, subscriptionId: string | null): Promise<void> {
  await tx.update(checkoutReservations)
    .set({ status, subscriptionId })
    .where(and(eq(checkoutReservations.orgId, orgId), eq(checkoutReservations.sessionId, sessionId)));
}

/**
 * Start the paid plan now instead of at the end of the free trial (lifts the
 * trial limits). The subscription is re-read first: it must belong to `org`,
 * still be trialing, and its current Stripe price must be the plan the owner
 * confirmed. A changed or unknown price refreshes the mirror and answers 409
 * `plan_changed` without touching the subscription, so nothing is billed
 * before the owner confirms again. Stripe then invoices immediately. The result
 * is read back from Stripe rather than taken from the update's answer, which a
 * replayed idempotency key would serve stale. A payment that fails or needs
 * authentication shows up as `past_due` / `incomplete` in the returned status.
 */
export async function endTrialNow(
  org: { id: string; stripeCustomerId: string | null; stripeSubscriptionId: string },
  confirmedPlan: Plan,
): Promise<SyncResult | null> {
  const subscriptionId = org.stripeSubscriptionId;
  const current = await stripeCall('reading the subscription', () =>
    getStripe().subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] }));
  const customerId = idOf(current.customer as string | { id: string } | null);
  const belongs = current.metadata?.orgId === org.id || (!!customerId && customerId === org.stripeCustomerId);
  if (!belongs) {
    throw new AppError(409, 'This subscription does not belong to this organization', 'subscription_mismatch');
  }
  const refresh = () => syncSubscription(subscriptionId).catch((err) => {
    console.warn(`[billing] refresh of subscription ${subscriptionId} failed: ${(err as Error).message}`);
  });
  if (current.status !== SUBSCRIPTION_STATUS.TRIALING) {
    await refresh();
    throw new AppError(409, 'This organization is not on a free trial', 'not_trialing');
  }
  const priceId = current.items?.data?.[0]?.price?.id ?? null;
  if (planForPrice(priceId) !== confirmedPlan) {
    await refresh();
    throw new AppError(409, 'The plan of this subscription changed — review it before starting the subscription', 'plan_changed');
  }
  await stripeCall('starting the subscription', () =>
    getStripe().subscriptions.update(
      subscriptionId,
      { trial_end: 'now' },
      { idempotencyKey: `end-trial:${subscriptionId}:${priceId}` },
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

export interface SyncOptions {
  /**
   * The Checkout session this sync comes from (verified Checkout return, or a
   * signed `checkout.session.completed`), with the org it was opened for. Only
   * the org's current authorized session (`checkout_reservations`) — and the
   * subscription it produced — may replace a bound subscription that Stripe does
   * not report as ended yet; any other session is superseded and ignored.
   */
  checkout?: { orgId: string | null; sessionId: string } | null;
}

/**
 * Mirror a Stripe subscription into `organizations` and fire the matching
 * side effects (idempotent, best effort). Resolves to `null` when no org owns
 * the subscription, or when it was superseded (logged, never thrown — a webhook
 * must still return 200).
 *
 * Ordering: the owner's user row and the org row are locked and the
 * subscription re-read from Stripe under those locks, so concurrent syncs apply
 * Stripe's state in the order they read it — an old event or a slow refresh can
 * never overwrite a newer state. The transaction only reads Stripe, so a
 * deadlock is retried.
 *
 * Binding: once an org tracks a subscription, a different one replaces it only
 * when its current authorized Checkout session produced it, or when Stripe says
 * the tracked one has ended (a resubscription). A canceled or expired
 * subscription never displaces anything: a delayed deletion of a predecessor is
 * ignored. The org's checkout row moves `open` → `completing` when its session
 * is reported complete, and → `mirrored` once that very subscription is
 * tracked; a sync of any other subscription leaves it alone.
 */
export async function syncSubscription(subscriptionId: string, now: Date = new Date(), opts: SyncOptions = {}): Promise<SyncResult | null> {
  const stripe = getStripe();
  let first: Stripe.Subscription;
  try {
    first = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });
  } catch (err) {
    // A checkout `completing` on a subscription Stripe no longer knows has
    // nothing left to wait for: settle it so the org can check out again.
    if (isMissingResource(err) && opts.checkout?.orgId) {
      await settleCheckout(opts.checkout.orgId, opts.checkout.sessionId, subscriptionId);
      console.warn(`[billing] subscription ${subscriptionId} of checkout ${opts.checkout.sessionId} is unknown to Stripe: checkout settled`);
      return null;
    }
    throw err;
  }
  const target = await resolveOrg(first);
  if (!target) {
    console.error(`[billing] subscription ${first.id} (customer ${idOf(first.customer as string | { id: string } | null) ?? '?'}) matches no organization`);
    return null;
  }

  const applied = await withDeadlockRetry(() => db.transaction(async (tx) => {
    const org = await lockUsersThenOrg(tx, [target.ownerId], target.id);
    if (!org) return null;
    const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] });

    let [checkout]: (CheckoutRow | undefined)[] = await tx.select().from(checkoutReservations)
      .where(eq(checkoutReservations.orgId, org.id)).limit(1);
    const fromCurrentSession = !!checkout && opts.checkout?.orgId === org.id && opts.checkout.sessionId === checkout.sessionId;
    if (opts.checkout && !fromCurrentSession) {
      console.warn(`[billing] checkout session ${opts.checkout.sessionId} is not the current one of org ${org.id}: no replacement allowed`);
    }
    if (checkout && fromCurrentSession && checkout.status === CHECKOUT_STATUS.OPEN) {
      // Durable as soon as Stripe reports the session complete, even if the
      // subscription cannot be mirrored right now.
      await setCheckoutState(tx, org.id, checkout.sessionId, CHECKOUT_STATUS.COMPLETING, sub.id);
      checkout = { ...checkout, status: CHECKOUT_STATUS.COMPLETING, subscriptionId: sub.id };
    }
    const producedByCheckout = !!checkout && checkout.subscriptionId === sub.id;
    const settle = async () => {
      if (checkout && producedByCheckout && checkout.status === CHECKOUT_STATUS.COMPLETING) {
        await setCheckoutState(tx, org.id, checkout.sessionId, CHECKOUT_STATUS.MIRRORED, sub.id);
      }
    };

    if (!(await mayBind(org, sub, producedByCheckout))) {
      // An ended subscription leaves nothing to wait for.
      if (TERMINAL_STATUSES.includes(sub.status)) await settle();
      console.warn(`[billing] subscription ${sub.id} (${sub.status}) ignored for org ${org.id}: it tracks ${org.stripeSubscriptionId}`);
      return null;
    }
    const mirrored = await writeMirror(tx, org, sub, now);
    await settle();
    return mirrored;
  }));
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
    console.warn(`[billing] notification for org ${org.id} failed: ${unwrapDbError(err as Error).message}`);
  });

  return result;
}

/** Move a `completing` checkout of `subscriptionId` to `mirrored` (only that very row). */
async function settleCheckout(orgId: string, sessionId: string, subscriptionId: string): Promise<void> {
  await db.update(checkoutReservations)
    .set({ status: CHECKOUT_STATUS.MIRRORED })
    .where(and(
      eq(checkoutReservations.orgId, orgId),
      eq(checkoutReservations.sessionId, sessionId),
      eq(checkoutReservations.status, CHECKOUT_STATUS.COMPLETING),
      eq(checkoutReservations.subscriptionId, subscriptionId),
    ));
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
async function mayBind(org: OrgRow, sub: Stripe.Subscription, fromCurrentCheckout: boolean): Promise<boolean> {
  if (!org.stripeSubscriptionId || org.stripeSubscriptionId === sub.id) return true;
  if (TERMINAL_STATUSES.includes(sub.status)) return false;
  if (fromCurrentCheckout) return true;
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

  // A subscription that trialed (or trials) consumed the owner's one trial.
  const trialed = status === SUBSCRIPTION_STATUS.TRIALING || (sub as { trial_start?: number | null }).trial_start != null;
  if (trialed) await consumeTrialClaim(tx, org.ownerId, org.id, now);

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
  // A completed Checkout names its session and the org it was opened for
  // (client_reference_id, set by us); only the org's current session counts.
  const session = event.type === 'checkout.session.completed' ? event.data.object as Stripe.Checkout.Session : null;
  await syncSubscription(subscriptionId, new Date(), {
    checkout: session ? { orgId: session.client_reference_id ?? null, sessionId: session.id } : null,
  });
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

/**
 * Checkouts Stripe reported complete whose subscription is not mirrored yet
 * (the sync failed and no webhook came): the reconcile syncs them as their
 * org's current session, so they are bound — or settled when Stripe no longer
 * knows the subscription — even when the org tracks nothing yet.
 */
export async function completingCheckouts(): Promise<{ orgId: string; sessionId: string; subscriptionId: string }[]> {
  const rows = await db.select({ orgId: checkoutReservations.orgId, sessionId: checkoutReservations.sessionId, subscriptionId: checkoutReservations.subscriptionId })
    .from(checkoutReservations)
    .where(eq(checkoutReservations.status, CHECKOUT_STATUS.COMPLETING));
  return rows.filter((r): r is { orgId: string; sessionId: string; subscriptionId: string } => !!r.subscriptionId);
}

/** Orgs that started a checkout but never activated (kept pending; the paywall handles them). */
export async function countPendingOrgs(): Promise<number> {
  const [row] = await db.select({ count: sql<number>`COUNT(*)` })
    .from(organizations)
    .where(sql`${organizations.stripeCustomerId} IS NOT NULL AND ${organizations.stripeSubscriptionId} IS NULL AND ${organizations.activatedAt} IS NULL`);
  return Number(row?.count ?? 0);
}
