import type { Translations } from './i18n/index.js';
import { plural } from './i18n/plural.js';

/* Free-trial indicator helpers — pure, so the dashboard tests can import them. */

/** Whole days left before `endsAt` (rounded up, never negative); `null` without a date. */
export function trialDaysLeft(endsAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / 86_400_000));
}

/** "Free trial · 9 days left" in the locale's plural form, "ends today" on the last day. */
export function trialLeftLabel(daysLeft: number, t: Pick<Translations, 'billing'>, locale: string): string {
  if (daysLeft <= 0) return t.billing.trialLeftToday;
  return plural(locale, daysLeft, t.billing.trialLeft);
}

/** The plan cards' "14-day free trial · …" line, or `null` when no trial is offered. */
export function trialLine(trialDays: number | null | undefined, t: Pick<Translations, 'plans'>, locale: string): string | null {
  if (!trialDays || trialDays <= 0) return null;
  return plural(locale, trialDays, t.plans.trialLine);
}

/**
 * Days of free trial the paywall may promise: only when the server offers a
 * trial and this organization can still get one, and not once Checkout refused
 * it (`lost`), so the next click knowingly opens a paid Checkout.
 */
export function paywallTrialDays(
  config: { trial?: { days: number } | null } | null | undefined,
  org: { trialAvailable?: boolean } | null | undefined,
  lost: boolean,
): number | null {
  if (lost || !org?.trialAvailable) return null;
  const days = config?.trial?.days ?? 0;
  return days > 0 ? days : null;
}

/**
 * Whether a 402 can offer "Start my subscription now": the organization it was
 * raised for is on its free trial with a plan, the caller is an owner or admin
 * (the API checks it too), the 402 is a quota (not a lapsed subscription), and
 * the first payment is not already waiting on the card.
 */
export function canOfferEndTrial(
  org: { trial?: { endsAt: string | null } | null; plan: string | null; role: string } | null | undefined,
  code: string | undefined,
  paymentPending: boolean,
): boolean {
  if (paymentPending || !org?.trial || !org.plan) return false;
  if (code === 'subscription_required') return false;
  return org.role === 'owner' || org.role === 'admin';
}
