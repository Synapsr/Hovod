/**
 * Pure usage / quota helpers shared by the API (limit checks at request time)
 * and the worker (authoritative checks once the source duration is known).
 * No I/O here — the DB-backed helpers live in apps/api/src/services/usage.ts.
 */
import { PLAN, PLAN_LIMITS, SUBSCRIPTION_STATUS, TRIAL, type PlanLimits } from './constants.js';

/** Month key of `usage_monthly`: UTC `YYYY-MM`. */
export function usageMonthKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/** First day of the month after `date`, as UTC `YYYY-MM-01` (when the counters reset). */
export function usageResetDate(date: Date = new Date()): string {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  return next.toISOString().slice(0, 10);
}

/** Bytes allowed by a storage limit expressed in GB (decimal gigabytes, as sold). */
export function storageLimitBytes(storageGb: number): number {
  return storageGb * 1_000_000_000;
}

/** Minutes → seconds for the per-month counters. */
export function minutesToSeconds(minutes: number): number {
  return minutes * 60;
}

/** True when the counter has reached the ceiling (nothing more may be started). */
export function quotaReached(usedSec: number, limitMinutes: number): boolean {
  return usedSec >= minutesToSeconds(limitMinutes);
}

/** True when adding `addSec` would push the counter over the ceiling. */
export function quotaWouldExceed(usedSec: number, addSec: number, limitMinutes: number): boolean {
  return usedSec + Math.max(0, addSec) > minutesToSeconds(limitMinutes);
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
 * while `trialing` (never above the chosen plan's own), the plan's otherwise.
 * `null` without a known plan (nothing to enforce). Shared by the API
 * pre-checks and the worker's authoritative checks.
 */
export function limitsForSubscription(plan: string | null | undefined, subscriptionStatus: string | null | undefined): PlanLimits | null {
  if (plan !== PLAN.PRO && plan !== PLAN.BUSINESS) return null;
  const planLimits = PLAN_LIMITS[plan];
  if (!isTrialing(subscriptionStatus)) return planLimits;
  const trial = PLAN_LIMITS[TRIAL];
  return {
    encodingMinutes: Math.min(trial.encodingMinutes, planLimits.encodingMinutes),
    aiMinutes: Math.min(trial.aiMinutes, planLimits.aiMinutes),
    storageGb: Math.min(trial.storageGb, planLimits.storageGb),
    apiKeys: Math.min(trial.apiKeys, planLimits.apiKeys),
    members: Math.min(trial.members, planLimits.members),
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
  quota: { usedSec: number; limitMinutes: number; trial: boolean },
  addSec: number,
  date: Date = new Date(),
): string | null {
  if (!quotaWouldExceed(quota.usedSec, addSec, quota.limitMinutes)) return null;
  return quota.trial ? trialQuotaMessage(kind, quota.limitMinutes) : quotaMessage(kind, quota.limitMinutes, date);
}
