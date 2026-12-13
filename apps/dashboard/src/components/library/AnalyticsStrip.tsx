import { Link } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconArrowUpRight, Skeleton } from '../ui/index.js';
import { useOverview } from './queries.js';

/** The last 30 days of the whole workspace in one row, with a way into Analytics. */
export function AnalyticsStrip() {
  const { t, fmt, locale } = useT();
  const { data, isLoading, isError, refetch, isFetching } = useOverview('30d');

  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const pct = (value: number) => percent.format(value / 100);
  const stats = data ? [
    { label: t.library.statViews, value: fmt.compact(data.summary.views) },
    { label: t.library.statUniqueViewers, value: fmt.compact(data.summary.uniqueViewers) },
    { label: t.library.statWatchTime, value: fmt.watchTime(data.summary.watchTimeSec) },
    { label: t.library.statAvgWatched, value: pct(data.summary.avgWatchPercent) },
    { label: t.library.statCompletion, value: pct(data.summary.completionRate) },
  ] : [];

  return (
    <section aria-labelledby="library-analytics" className="mt-12 rounded-lg border border-border bg-surface px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 id="library-analytics" className="text-lg font-bold tracking-[-0.035em] text-fg">{t.library.analyticsTitle}</h2>
        <span className="text-[13px] text-fg-subtle">{t.library.last30Days}</span>
        <Link to="/analytics" className="ml-auto inline-flex items-center gap-1 rounded-sm text-[13px] font-bold text-fg hover:underline underline-offset-4">
          {t.library.viewAnalytics}
          <IconArrowUpRight size={14} />
        </Link>
      </div>
      {isError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-fg-muted" role="alert">
          {t.library.analyticsFailed}
          <Button size="sm" onClick={() => refetch()} loading={isFetching}>{t.common.retry}</Button>
        </div>
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-border">
          {isLoading || !data
            ? Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="lg:px-5 lg:first:pl-0">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-2.5 h-7 w-16" />
              </div>
            ))
            : stats.map((s) => (
              <div key={s.label} className="min-w-0 lg:px-5 lg:first:pl-0">
                <dt className="truncate text-[13px] font-semibold text-fg-muted">{s.label}</dt>
                <dd className="mt-1 truncate text-2xl font-bold tracking-[-0.035em] text-fg tabular-nums">{s.value}</dd>
              </div>
            ))}
        </dl>
      )}
    </section>
  );
}
