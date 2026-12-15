/**
 * Pure usage / quota helpers shared by the API (limit checks at request time)
 * and the worker (authoritative checks once the source duration is known).
 * No I/O here — the DB-backed helpers live in apps/api/src/services/usage.ts.
 */
import { ENTITLEMENT_MODE, PLAN, PLAN_LIMITS, SUBSCRIPTION_STATUS, TRIAL, type EntitlementMode, type PlanLimit, type PlanLimits } from './constants.js';

/** Month key of `usage_monthly`: UTC `YYYY-MM`. */
export function usageMonthKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/** First day of the month after `date`, as UTC `YYYY-MM-01` (when the counters reset). */
export function usageResetDate(date: Date = new Date()): string {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  return next.toISOString().slice(0, 10);
}

/* ─── Limits that may be `null` (no limit) ───────────────── */

/** The stricter of two ceilings; `null` (no limit) loses to any number. */
export function minLimit(a: PlanLimit, b: PlanLimit): PlanLimit {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * True when `count` things already take every slot of a count limit (API keys,
 * members), so one more is refused. Never true without a limit.
 */
export function countLimitReached(count: number, limit: PlanLimit): boolean {
  return limit !== null && count >= limit;
}

/** Bytes allowed by a storage limit expressed in GB (decimal gigabytes, as sold). */
export function storageLimitBytes(storageGb: number): number {
  return storageGb * 1_000_000_000;
}

/** True when `bytes` would cross the storage ceiling. Never true without a limit. */
export function storageWouldExceed(bytes: number, storageGb: PlanLimit): boolean {
  return storageGb !== null && bytes > storageLimitBytes(storageGb);
}

/** True when stored bytes have reached the storage ceiling. Never true without a limit. */
export function storageReached(bytes: number, storageGb: PlanLimit): boolean {
  return storageGb !== null && bytes >= storageLimitBytes(storageGb);
}

/** Minutes → seconds for the per-month counters. */
export function minutesToSeconds(minutes: number): number {
  return minutes * 60;
}

/** True when the counter has reached the ceiling (nothing more may be started). Never without a limit. */
export function quotaReached(usedSec: number, limitMinutes: PlanLimit): boolean {
  return limitMinutes !== null && usedSec >= minutesToSeconds(limitMinutes);
}

/** True when adding `addSec` would push the counter over the ceiling. Never without a limit. */
export function quotaWouldExceed(usedSec: number, addSec: number, limitMinutes: PlanLimit): boolean {
  return limitMinutes !== null && usedSec + Math.max(0, addSec) > minutesToSeconds(limitMinutes);
}

/** Message stored on a job that was refused for quota reasons. */
export function quotaMessage(kind: 'encoding' | 'AI', limitMinutes: number, date: Date = new Date()): string {
  return `Monthly ${kind} quota reached (${limitMinutes} min). Resets on ${usageResetDate(date)}.`;
}

/* ─── Free trial ─────────────────────────────────────────── */

/** True while Stripe reports the subscription as `trialing`. */
export function isTrialing(subscriptionStatus: string | null | undefined): boolean {
  return subscriptionStatus === SUBSCRIPTION_STATUS.TRIALING;
}

/**
 * Limits that apply to an org, from its plan and Stripe status: the trial's
 * while `trialing` (never above the chosen plan's own: a ceiling the plan
 * leaves open keeps the trial's value), the plan's otherwise.
 * `null` without a known plan (nothing to enforce). Shared by the API
 * pre-checks and the worker's authoritative checks.
 */
export function limitsForSubscription(plan: string | null | undefined, subscriptionStatus: string | null | undefined): PlanLimits | null {
  if (plan !== PLAN.PRO && plan !== PLAN.BUSINESS) return null;
  const planLimits = PLAN_LIMITS[plan];
  if (!isTrialing(subscriptionStatus)) return planLimits;
  const trial = PLAN_LIMITS[TRIAL];
  return {
    encodingMinutes: minLimit(trial.encodingMinutes, planLimits.encodingMinutes),
    aiMinutes: minLimit(trial.aiMinutes, planLimits.aiMinutes),
    storageGb: minLimit(trial.storageGb, planLimits.storageGb),
    apiKeys: minLimit(trial.apiKeys, planLimits.apiKeys),
    members: minLimit(trial.members, planLimits.members),
    rateLimitPerMin: Math.min(trial.rateLimitPerMin, planLimits.rateLimitPerMin),
  };
}

/** Appended to every message of a limit hit during the free trial. */
export const TRIAL_LIMIT_HINT = 'This is a free-trial limit: start your paid subscription now to lift it.';

/** Message stored on a job (or sent with a 402) refused by a free-trial minutes quota. */
export function trialQuotaMessage(kind: 'encoding' | 'AI', limitMinutes: number): string {
  return `Free-trial ${kind} quota reached (${limitMinutes} min). ${TRIAL_LIMIT_HINT}`;
}

/**
 * Message for a job that would push a minutes counter over its ceiling, `null`
 * when it fits. `trial` picks the free-trial wording (no monthly reset).
 */
export function minutesQuotaRefusal(
  kind: 'encoding' | 'AI',
  quota: { usedSec: number; limitMinutes: PlanLimit; trial: boolean },
  addSec: number,
  date: Date = new Date(),
): string | null {
  if (quota.limitMinutes === null || !quotaWouldExceed(quota.usedSec, addSec, quota.limitMinutes)) return null;
  return quota.trial ? trialQuotaMessage(kind, quota.limitMinutes) : quotaMessage(kind, quota.limitMinutes, date);
}

/** 402 / job message for a storage ceiling, worded for the trial when it applies. */
export function storageLimitMessage(storageGb: number, trial: boolean): string {
  return trial
    ? `Free-trial storage limit reached (${storageGb} GB). ${TRIAL_LIMIT_HINT}`
    : `Storage limit reached (${storageGb} GB). Delete videos or upgrade your plan.`;
}

/* ─── Entitlement state machine (shared by the API guard and the worker) ─── */

/**
 * How long a `trialing` mirror may outlive its trial end before it stops
 * granting writes. Stripe converts (or cancels) the subscription at the trial
 * end and tells us with a webhook; a mirror still `trialing` well past that
 * point means the events were lost, and the nightly reconcile has not caught up.
 */
export const TRIAL_MIRROR_STALE_MS = 2 * 86_400_000;

/** Organization columns the state machine reads. */
export interface SubscriptionMirror {
  subscriptionStatus: string | null;
  graceUntil: Date | null;
  currentPeriodEnd: Date | null;
}

/**
 * Cloud entitlement of an organization from its subscription mirror:
 *
 * - no status                                            → `pending`
 * - `active`, `trialing` (until its end + a margin)      → `active`
 * - `past_due` before `grace_until`                      → `grace`
 * - anything else (`past_due` after grace, `unpaid`, `canceled`,
 *   `incomplete`, `incomplete_expired`, `paused`, a stale trial) → `readonly`
 */
export function subscriptionMode(org: SubscriptionMirror, now: Date = new Date()): Exclude<EntitlementMode, 'selfhost'> {
  const status = org.subscriptionStatus ?? null;
  if (!status) return ENTITLEMENT_MODE.PENDING;
  if (status === SUBSCRIPTION_STATUS.ACTIVE) return ENTITLEMENT_MODE.ACTIVE;
  if (status === SUBSCRIPTION_STATUS.TRIALING) {
    const end = org.currentPeriodEnd?.getTime();
    return end !== undefined && now.getTime() > end + TRIAL_MIRROR_STALE_MS
      ? ENTITLEMENT_MODE.READONLY
      : ENTITLEMENT_MODE.ACTIVE;
  }
  if (status === SUBSCRIPTION_STATUS.PAST_DUE && org.graceUntil && now.getTime() < org.graceUntil.getTime()) {
    return ENTITLEMENT_MODE.GRACE;
  }
  return ENTITLEMENT_MODE.READONLY;
}

/** True when the mode lets the org change things (upload, process, settings). */
export function modeAllowsWrites(mode: EntitlementMode): boolean {
  return mode === ENTITLEMENT_MODE.SELFHOST || mode === ENTITLEMENT_MODE.ACTIVE || mode === ENTITLEMENT_MODE.GRACE;
}

/** Job message when the org's subscription no longer allows new processing. */
export const INACTIVE_SUBSCRIPTION_MESSAGE = 'This organization has no active subscription: new processing is paused until the subscription is renewed.';
