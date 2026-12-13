import type { Translations } from './i18n/index.js';

/* Free-trial indicator helpers — pure, so the dashboard tests can import them. */

/** Whole days left before `endsAt` (rounded up, never negative); `null` without a date. */
export function trialDaysLeft(endsAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!endsAt) return null;
  const end = new Date(endsAt).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / 86_400_000));
}

/** "Free trial · 9 days left" and its singular / last-day forms. */
export function trialLeftLabel(daysLeft: number, t: Translations): string {
  if (daysLeft <= 0) return t.billing.trialLeftToday;
  if (daysLeft === 1) return t.billing.trialLeftOne;
  return t.billing.trialLeft.replace('{n}', String(daysLeft));
}
