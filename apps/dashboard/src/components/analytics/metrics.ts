import type { AnalyticsPeriod, OverviewAnalytics } from '../../lib/types.js';

/**
 * Share of total organization views contributed by one referrer (0–100%).
 * Divides by `summary.views` rather than the sum of the displayed top-5 referrers
 * so a 6th+ source never inflates the shown percentages.
 */
export function referrerSharePercent(referrerViews: number, totalViews: number): number {
  if (totalViews <= 0 || referrerViews <= 0) return 0;
  return Math.min(100, Math.round((referrerViews / totalViews) * 100));
}

/**
 * Format a count with a locale-aware singular or plural template (`{count}`).
 * Uses `Intl.PluralRules` so languages like French (`0 vue`, `1 vue`, `2 vues`)
 * and English/German/Spanish (`0 views`, `1 view`, `2 views`) select the right form.
 */
export function formatCountLabel(
  count: number,
  formattedCount: string,
  oneTemplate: string,
  manyTemplate: string,
  locale: string,
): string {
  const category = new Intl.PluralRules(locale).select(count);
  const template = category === 'one' ? oneTemplate : manyTemplate;
  return template.replace('{count}', formattedCount);
}

export interface OverviewViewStateInput {
  requestedPeriod: AnalyticsPeriod;
  data: OverviewAnalytics | undefined;
  isPending: boolean;
  isError: boolean;
  exporting: boolean;
}

export interface OverviewViewState {
  /** True only when `data` is loaded and matches `requestedPeriod`. */
  periodMatches: boolean;
  /** True while the requested period has no matching response yet. */
  loading: boolean;
  /** The period represented by the displayed data (or `requestedPeriod` while loading). */
  displayPeriod: AnalyticsPeriod;
  /** True when the matching period has zero views across summary and series. */
  empty: boolean;
  /** True only when export is safe and guaranteed to match `requestedPeriod`. */
  canExport: boolean;
  /** True when manual refresh should be shown. */
  canRefresh: boolean;
}

/**
 * Derive consistent display and export guards for the overview page so switching periods
 * never labels stale data with the new period or exports the wrong period.
 */
export function resolveOverviewViewState({
  requestedPeriod,
  data,
  isPending,
  isError,
  exporting,
}: OverviewViewStateInput): OverviewViewState {
  const periodMatches = !!data && data.period === requestedPeriod;
  const loading = isPending || (!!data && !periodMatches);
  const displayPeriod = periodMatches ? data.period : requestedPeriod;
  const empty =
    !loading &&
    !isError &&
    periodMatches &&
    data.summary.views === 0 &&
    data.timeSeries.every((p) => p.views === 0);
  const canExport = !loading && !isError && periodMatches && !empty && !exporting;
  const canRefresh = !loading && periodMatches;
  return { periodMatches, loading, displayPeriod, empty, canExport, canRefresh };
}
