import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  organizations,
  ENTITLEMENT_MODE,
  limitsForSubscription,
  isTrialing,
  subscriptionMode,
  modeAllowsWrites,
  type EntitlementMode,
  type Plan,
  type PlanLimits,
} from '@hovod/db';
import { API_KEY_SCOPES } from './cloud.js';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import { db } from '../db.js';
import { isCloud } from '../env.js';
import { memberOrgId, isPublicRoute } from '../middleware/auth.js';
import { AppError } from '../middleware/error-handler.js';

/**
 * What an organization may do right now, derived from the subscription mirror
 * that `syncSubscription()` keeps in `organizations`.
 *
 * Self-host: always `selfhost` — unlimited, never blocks, no DB hit.
 */

export interface Entitlement {
  mode: EntitlementMode;
  plan: Plan | null;
  /**
   * `null` in self-host (unlimited). In cloud, the limits of the chosen plan (also
   * for pending orgs), or the reduced free-trial limits while `trialing`.
   */
  limits: PlanLimits | null;
  /** Set while the subscription is `trialing` (Stripe's period end is the trial end), `null` otherwise. */
  trial: { endsAt: Date | null } | null;
  /** Stripe status verbatim, `null` without a subscription. */
  status: string | null;
  graceUntil: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

/** Org columns the state machine needs (a subset of `organizations`). */
export interface EntitlementSource {
  plan: string | null;
  subscriptionStatus: string | null;
  graceUntil: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: number | boolean | null;
}

/** Requests per minute for self-host installs (no plan to read it from). */
export const SELFHOST_RATE_LIMIT_PER_MIN = 600;

const CACHE_TTL_MS = 30_000;

export const SELFHOST_ENTITLEMENT: Entitlement = Object.freeze({
  mode: ENTITLEMENT_MODE.SELFHOST,
  plan: null,
  limits: null,
  trial: null,
  status: null,
  graceUntil: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
});

function isPlan(value: string | null): value is Plan {
  return value === 'pro' || value === 'business';
}

/**
 * The entitlement state machine — pure, so it can be unit-tested without a DB.
 * The mode itself comes from `subscriptionMode()` in `@hovod/db`, which the
 * worker applies too before admitting new work:
 *
 * - `active` / `trialing`                                → `active`
 *   (`trialing` with the reduced trial limits and `trial.endsAt`; a trial
 *   mirror still `trialing` two days past its end is treated as lapsed)
 * - `past_due` and now < grace_until                     → `grace`
 * - `past_due` after grace, `unpaid`, `canceled`,
 *   `incomplete`, `incomplete_expired`, `paused`         → `readonly`
 * - no subscription status at all                        → `pending`
 */
export function computeEntitlement(org: EntitlementSource, now: Date = new Date(), cloud: boolean = isCloud): Entitlement {
  if (!cloud) return SELFHOST_ENTITLEMENT;

  const plan = isPlan(org.plan) ? org.plan : null;
  const status = org.subscriptionStatus ?? null;
  return {
    mode: subscriptionMode({ subscriptionStatus: status, graceUntil: org.graceUntil ?? null, currentPeriodEnd: org.currentPeriodEnd ?? null }, now),
    plan,
    limits: limitsForSubscription(plan, status),
    trial: isTrialing(status) ? { endsAt: org.currentPeriodEnd ?? null } : null,
    status,
    graceUntil: org.graceUntil ?? null,
    currentPeriodEnd: org.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: !!org.cancelAtPeriodEnd,
  };
}

/** Org columns `computeEntitlement` reads, selected the same way by every reader. */
const ENTITLEMENT_COLUMNS = {
  plan: organizations.plan,
  subscriptionStatus: organizations.subscriptionStatus,
  graceUntil: organizations.graceUntil,
  currentPeriodEnd: organizations.currentPeriodEnd,
  cancelAtPeriodEnd: organizations.cancelAtPeriodEnd,
};

const NO_SUBSCRIPTION: EntitlementSource = { plan: null, subscriptionStatus: null, graceUntil: null, currentPeriodEnd: null, cancelAtPeriodEnd: 0 };

/**
 * Lock the organization row (`SELECT … FOR UPDATE`) and compute its entitlement
 * from what the row says now, never from the cache: admissions counted against
 * a plan limit (members, invitations, API keys) must follow a plan change made
 * by another API process, or while this request waited for the lock. Called on
 * every attempt of the transaction. Self-host: the lock, and no limits.
 */
export async function lockOrgEntitlement(tx: Pick<MySql2Database, 'select'>, orgId: string, now: Date = new Date()): Promise<Entitlement> {
  const [org] = await tx.select(ENTITLEMENT_COLUMNS).from(organizations).where(eq(organizations.id, orgId)).for('update');
  return computeEntitlement(org ?? NO_SUBSCRIPTION, now);
}

/** True when the org may perform mutating requests. */
export function canMutate(entitlement: Entitlement): boolean {
  return modeAllowsWrites(entitlement.mode);
}

/** Per-minute request budget of an org (self-host: fixed). */
export function rateLimitFor(entitlement: Entitlement): number {
  return entitlement.limits?.rateLimitPerMin ?? SELFHOST_RATE_LIMIT_PER_MIN;
}

/* ─── Cache ──────────────────────────────────────────────── */

/**
 * Called (at most every few minutes per org) when the mirror still says
 * `trialing` after the trial end: Stripe has converted or canceled the
 * subscription by then, so the webhook was missed. Registered by the billing
 * service, which owns the Stripe client.
 */
let staleTrialRefresher: ((orgId: string, subscriptionId: string) => Promise<unknown>) | null = null;
const staleTrialRefreshedAt = new Map<string, number>();
const STALE_TRIAL_REFRESH_EVERY_MS = 5 * 60_000;

export function setStaleTrialRefresher(fn: typeof staleTrialRefresher): void {
  staleTrialRefresher = fn;
}

function refreshIfTrialEnded(orgId: string, org: { subscriptionStatus: string | null; currentPeriodEnd: Date | null; stripeSubscriptionId: string | null }): void {
  if (!staleTrialRefresher || !isTrialing(org.subscriptionStatus) || !org.stripeSubscriptionId) return;
  if (!org.currentPeriodEnd || org.currentPeriodEnd.getTime() > Date.now()) return;
  const last = staleTrialRefreshedAt.get(orgId) ?? 0;
  if (Date.now() - last < STALE_TRIAL_REFRESH_EVERY_MS) return;
  staleTrialRefreshedAt.set(orgId, Date.now());
  staleTrialRefresher(orgId, org.stripeSubscriptionId).catch((err) => {
    console.warn(`[billing] refresh of ended trial for org ${orgId} failed: ${(err as Error).message}`);
  });
}

const cache = new Map<string, { value: Entitlement; expiresAt: number }>();

/** Drop the cached entitlement of an org (called by `syncSubscription`). */
export function invalidateEntitlement(orgId: string): void {
  cache.delete(orgId);
}

/** Forget every cached entitlement (tests / reconcile). */
export function clearEntitlementCache(): void {
  cache.clear();
}

/** Entitlement of an org, cached in-process for 30 s. Unknown org → `pending` (cloud) so it can never mutate. */
/** `executor`: the pool, or the connection a caller already holds (never wait for a second one). */
export async function getOrgEntitlement(orgId: string, executor: Pick<MySql2Database, 'select'> = db): Promise<Entitlement> {
  if (!isCloud) return SELFHOST_ENTITLEMENT;

  const cached = cache.get(orgId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const [org] = await executor
    .select({ ...ENTITLEMENT_COLUMNS, stripeSubscriptionId: organizations.stripeSubscriptionId })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  if (org) refreshIfTrialEnded(orgId, org);

  const value = computeEntitlement(org ?? NO_SUBSCRIPTION);
  cache.set(orgId, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/* ─── Route guard ────────────────────────────────────────── */

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Path prefixes that never need an active subscription (auth, billing recovery, invitations, AI-assistant consent and disconnection). */
const EXEMPT_PREFIXES = ['/v1/auth/', '/v1/billing/', '/v1/invitations/', '/v1/oauth/'];

function pathOf(url: string): string {
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

export function isReadOnlyKey(body: unknown): boolean {
  const scopes = (body as { scopes?: unknown } | undefined)?.scopes;
  return Array.isArray(scopes) && scopes.length === 1 && scopes[0] === API_KEY_SCOPES.READ;
}

/**
 * True when the entitlement guard must not run for this request: public routes,
 * the auth / billing / invitation flows (which are how a pending or lapsed org
 * gets back to active), org listing / creation, explicitly read-only export keys
 * and revoking keys.
 */
export function isEntitlementExempt(method: string, url: string, body?: unknown): boolean {
  if (isPublicRoute(url)) return true;
  const path = pathOf(url);
  if (EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  // The key route still requires an owner or admin session. Omitted scopes grant write access.
  if (method === 'POST' && /^\/v1\/orgs\/[^/]+\/api-keys$/.test(path)) {
    return isReadOnlyKey(body);
  }
  // Revoking a key only removes access, so a lapsed org can still clean up
  // (and free a slot for an export key). The route keeps its admin check.
  if (method === 'DELETE' && /^\/v1\/orgs\/[^/]+\/api-keys\/[^/]+$/.test(path)) return true;
  // /v1/orgs GET (switcher) and POST (a new org starts its own checkout).
  if ((path === '/v1/orgs' || path === '/v1/orgs/') && (method === 'GET' || method === 'POST')) return true;
  return false;
}

/**
 * Error raised when a plan limit is hit. Serialised by the error handler as
 * `{ error, code }` with HTTP 402 so the dashboard can show the right upsell.
 */
export class LimitError extends AppError {
  constructor(code: 'storage_limit' | 'encoding_limit' | 'ai_limit' | 'api_keys_limit' | 'members_limit' | 'subscription_required', message: string) {
    super(402, message, code);
    this.name = 'LimitError';
  }
}

/**
 * The org a mutation acts on. Org-scoped routes (`/v1/orgs/:orgId/…`) name it in
 * the path, and for a member of several orgs it can differ from the org of the
 * session. The path org is used once the caller's membership in it is
 * confirmed; otherwise (API keys, non-members — the route answers 404 for them,
 * and they must not learn that org's subscription state) the session org is.
 */
async function mutationTargetOrg(request: FastifyRequest, sessionOrgId: string): Promise<string> {
  const pathOrgId = (request.params as { orgId?: unknown } | undefined)?.orgId;
  if (typeof pathOrgId !== 'string' || pathOrgId === sessionOrgId || !request.userId) return sessionOrgId;
  return (await memberOrgId(request.userId, pathOrgId)) ?? sessionOrgId;
}

/**
 * `requireActiveSubscription` — global preHandler (registered after auth).
 *
 * Read-only and pending orgs may still GET (their videos keep playing and the
 * dashboard keeps rendering); non-exempt writes get 402 with a machine code.
 * API keys of such orgs receive the same treatment. No-op in self-host.
 */
export async function requireActiveSubscription(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!isCloud) return;
  if (isEntitlementExempt(request.method, request.url, request.body)) return;
  if (READ_METHODS.has(request.method)) return;
  if (!request.orgId) return; // auth already rejected it (or a public route slipped through)

  const entitlement = await getOrgEntitlement(await mutationTargetOrg(request, request.orgId));
  if (canMutate(entitlement)) return;

  await reply.code(402).send({
    error: 'subscription_required',
    code: 'subscription_required',
    status: entitlement.status,
    entitlement: entitlement.mode,
  });
}

export function registerEntitlementGuard(app: FastifyInstance): void {
  app.addHook('preHandler', requireActiveSubscription);
}
