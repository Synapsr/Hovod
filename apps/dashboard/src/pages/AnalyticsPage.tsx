import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { AnalyticsPeriod, OverviewAnalytics } from '../lib/types.js';
import { API_BASE, api } from '../lib/api.js';
import { getToken } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import {
  Button,
  EmptyState,
  IconChart,
  IconDownload,
  Skeleton,
  buttonClasses,
  useToast,
} from '../components/ui/index.js';
import { StatCard, type StatDelta } from '../components/analytics/StatCard.js';
import { ViewsChart } from '../components/analytics/ViewsChart.js';
import { PeakHoursChart } from '../components/analytics/PeakHoursChart.js';
import { DevicesChart } from '../components/analytics/DevicesChart.js';
import { PeriodSelector } from '../components/analytics/PeriodSelector.js';
import { AnalyticsPanel } from '../components/analytics/AnalyticsPanel.js';
import { toDailyExportSeries, buildDailySeriesCsv, downloadCsv } from '../components/analytics/csv.js';
import {
  computePeakHours,
  getLocalTimeZoneLabel,
  resolveDatedPeakHourBuckets,
} from '../components/analytics/time.js';
import {
  formatCountLabel,
  referrerSharePercent,
  resolveOverviewViewState,
} from '../components/analytics/metrics.js';

const Icons = {
  eye: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  users: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  ),
  clock: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  bars: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="12" y1="20" x2="12" y2="10" />
      <line x1="18" y1="20" x2="18" y2="4" />
      <line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  ),
  check: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  pulse: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  ),
  buffer: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  ),
  alert: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  refresh: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  ),
};

function makeDelta(
  value: number | null | undefined,
  unit: StatDelta['unit'],
  comparisonLabel: string,
  polarity: StatDelta['polarity'] = 'positive',
): StatDelta | null {
  if (value === null || value === undefined) return null;
  return { value, unit, polarity, comparisonLabel };
}

function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-5 w-5 rounded" />
          <Skeleton className="h-4 flex-1 rounded" />
          <Skeleton className="h-4 w-14 rounded" />
        </div>
      ))}
    </div>
  );
}

export function AnalyticsPage() {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const [exporting, setExporting] = useState(false);
  const { t, locale, fmt } = useT();
  const { toast } = useToast();

  const { data, isPending, isError, isFetching, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['analytics', 'overview', period],
    queryFn: () => api<OverviewAnalytics>(`/v1/analytics/overview?period=${period}`),
    refetchInterval: 60_000,
  });

  const periodLabels: Record<AnalyticsPeriod, string> = {
    '7d': t.analytics.period7d,
    '30d': t.analytics.period30d,
    '90d': t.analytics.period90d,
    all: t.analytics.periodAll,
  };

  const view = resolveOverviewViewState({
    requestedPeriod: period,
    data,
    isPending,
    isError,
    exporting,
  });
  const matchedData = view.periodMatches ? data : undefined;

  const tzLabel = useMemo(() => getLocalTimeZoneLabel(locale), [locale]);
  const s = matchedData?.summary;
  const d = matchedData?.deltas ?? null;
  const topReferrers = matchedData?.topReferrers ?? [];

  const refreshedTime = view.periodMatches && dataUpdatedAt > 0
    ? fmt.date(dataUpdatedAt, { hour: '2-digit', minute: '2-digit' })
    : null;

  const videoCountLabel = s
    ? s.totalAssets === 1
      ? t.analytics.videoCountOne
      : t.analytics.videoCountMany.replace('{count}', fmt.integer(s.totalAssets))
    : null;

  const datedPeakBuckets = useMemo(
    () =>
      matchedData
        ? resolveDatedPeakHourBuckets(
            matchedData.peakHourBuckets,
            matchedData.timeSeries,
            matchedData.granularity,
          )
        : undefined,
    [matchedData],
  );

  const peak = useMemo(
    () =>
      matchedData
        ? computePeakHours({
            data: matchedData.peakHours,
            datedBuckets: datedPeakBuckets,
            timeZone: 'local',
            locale,
          })
        : null,
    [matchedData, datedPeakBuckets, locale],
  );

  const peakTzLabel = peak?.spansDstChange
    ? t.analytics.localTime
    : tzLabel || t.analytics.localTime;

  const formatViews = (count: number) =>
    formatCountLabel(count, fmt.compact(count), t.analytics.viewCountOne, t.analytics.viewCountMany, locale);
  const formatViewers = (count: number) =>
    formatCountLabel(count, fmt.compact(count), t.analytics.viewerCountOne, t.analytics.viewerCountMany, locale);

  const handleExportCsv = async () => {
    const exportPeriod = period;
    if (!matchedData || matchedData.period !== exportPeriod || exporting) return;
    setExporting(true);
    try {
      const headers: Record<string, string> = {};
      const token = getToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/v1/analytics/overview/export?period=${exportPeriod}`, { headers });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('text/csv')) {
        const csv = await res.text();
        downloadCsv(csv, `hovod-analytics-${exportPeriod}.csv`);
        return;
      }
      if (res.status === 404) {
        const daily = toDailyExportSeries(matchedData.timeSeries, matchedData.granularity);
        if (!daily) {
          toast({ title: t.analytics.exportCsvHourlyUnavailable, tone: 'danger' });
          return;
        }
        downloadCsv(buildDailySeriesCsv(daily), `hovod-analytics-${exportPeriod}.csv`);
        return;
      }
      throw new Error(`Export failed (${res.status})`);
    } catch {
      toast({ title: t.analytics.exportCsvError, tone: 'danger' });
    } finally {
      setExporting(false);
    }
  };

  const formatPercent = (v: number) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v)}%`;

  const maxAssetViews = matchedData?.topAssets[0]?.views ?? 0;
  const totalSummaryViews = s?.views ?? 0;

  return (
    <div>
      {/* Page header — stacks cleanly on mobile, period + refresh metadata replaces "Live" */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-page-title text-fg">{t.analytics.title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
            <span className="font-medium text-fg-muted">{periodLabels[view.displayPeriod]}</span>
            {videoCountLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{videoCountLabel}</span>
              </>
            )}
            {view.loading ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{t.analytics.refreshing}</span>
              </>
            ) : refreshedTime ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isFetching
                    ? t.analytics.refreshing
                    : t.analytics.refreshedAt.replace('{time}', refreshedTime)}
                </span>
              </>
            ) : null}
            {view.canRefresh && (
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                aria-label={t.analytics.refresh}
                title={t.analytics.refresh}
                className="inline-flex h-5 w-5 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-hover hover:text-fg disabled:opacity-50 cursor-pointer"
              >
                <span className={isFetching ? 'motion-safe:animate-spin' : undefined}>
                  {Icons.refresh}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelector value={period} onChange={setPeriod} size="md" />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            disabled={!view.canExport}
            loading={exporting}
            icon={<IconDownload size={14} />}
          >
            {t.analytics.exportCsv}
          </Button>
        </div>
      </div>

      {view.empty ? (
        <EmptyState
          icon={<IconChart size={28} />}
          title={period === 'all' ? t.analytics.noData : t.analytics.noViewsPeriod}
          description={t.analytics.noDataHint}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link to="/videos" className={buttonClasses({ variant: 'primary', size: 'md' })}>
                {t.analytics.shareVideoCta}
              </Link>
              {period !== 'all' && (
                <Button variant="secondary" size="md" onClick={() => setPeriod('all')}>
                  {t.analytics.viewAllTime}
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <div className={isFetching && !view.loading ? 'opacity-80 transition-opacity' : undefined}>
          {/* Stat cards — same 8-card order and styling as the video Analytics tab */}
          {view.loading ? (
            <div aria-busy="true">
              <span className="sr-only" role="status">{t.common.loading}</span>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="rounded-lg border border-border bg-surface p-4">
                    <Skeleton className="mb-3 h-3.5 w-24 rounded" />
                    <Skeleton className="h-7 w-16 rounded" />
                    <Skeleton className="mt-2 h-3 w-12 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ) : isError || !s ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-subtle px-4 py-3"
            >
              <span className="text-sm font-semibold text-danger">{t.analytics.loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => refetch()}>
                {t.analytics.retry}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatCard
                label={t.analytics.totalViews}
                value={fmt.compact(s.views)}
                icon={Icons.eye}
                hint={t.analytics.viewsTooltip}
                delta={makeDelta(d?.views, '%', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.uniqueViewers}
                value={fmt.compact(s.uniqueViewers)}
                icon={Icons.users}
                hint={t.analytics.uniqueViewersTooltip}
                delta={makeDelta(d?.uniqueViewers, '%', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.watchTime}
                value={fmt.watchTime(s.watchTimeSec)}
                icon={Icons.clock}
                hint={t.analytics.watchTimeTooltip}
                delta={makeDelta(d?.watchTimeSec, '%', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.avgWatched}
                value={formatPercent(s.avgWatchPercent)}
                icon={Icons.bars}
                hint={t.analytics.avgWatchedTooltip}
                delta={makeDelta(d?.avgWatchPercent, 'pp', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.completionRate}
                value={formatPercent(s.completionRate)}
                icon={Icons.check}
                hint={t.analytics.completionTooltip}
                delta={makeDelta(d?.completionRate, 'pp', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.engagement}
                value={`${s.engagementScore}`}
                subValue={t.analytics.outOf100}
                icon={Icons.pulse}
                hint={t.analytics.engagementTooltip}
                delta={makeDelta(d?.engagementScore, 'pts', t.analytics.vsPreviousPeriod)}
              />
              <StatCard
                label={t.analytics.buffering}
                value={formatPercent(s.bufferRatio)}
                subValue={`${fmt.compact(s.bufferCount)}×`}
                icon={Icons.buffer}
                hint={t.analytics.bufferingTooltip}
                delta={makeDelta(d?.bufferRatio, 'pp', t.analytics.vsPreviousPeriod, 'negative')}
              />
              <StatCard
                label={t.analytics.errors}
                value={fmt.compact(s.errorCount)}
                subValue={s.errorSessions > 0 ? formatViews(s.errorSessions) : undefined}
                icon={Icons.alert}
                hint={t.analytics.errorsTooltip}
                delta={makeDelta(d?.errorCount, '%', t.analytics.vsPreviousPeriod, 'negative')}
              />
            </div>
          )}

          {/* Views over time */}
          <AnalyticsPanel
            className="mt-4"
            title={t.analytics.viewsOverTime}
            meta={periodLabels[view.displayPeriod]}
            loading={view.loading}
            skeleton={
              <div className="space-y-3">
                <div className="flex gap-4">
                  <Skeleton className="h-3.5 w-24 rounded" />
                  <Skeleton className="h-3.5 w-28 rounded" />
                </div>
                <Skeleton className="h-52 w-full rounded-md" />
              </div>
            }
            error={isError || !matchedData}
            onRetry={() => refetch()}
          >
            {matchedData && <ViewsChart data={matchedData.timeSeries} granularity={matchedData.granularity} />}
          </AnalyticsPanel>

          {/* Secondary panels: 2x2 grid (Top videos, Top referrers, Peak hours, Devices) */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Top videos */}
            <AnalyticsPanel
              title={t.analytics.topAssets}
              loading={view.loading}
              skeleton={<ListSkeleton rows={5} />}
              error={isError || !matchedData}
              onRetry={() => refetch()}
            >
              {matchedData && matchedData.topAssets.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-sm text-fg-faint">
                  {t.analytics.noDataYet}
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {matchedData?.topAssets.map((asset, i) => {
                    const barWidth = maxAssetViews > 0 ? Math.max(4, Math.round((asset.views / maxAssetViews) * 100)) : 0;
                    return (
                      <li key={asset.assetId}>
                        <Link
                          to={`/videos/${asset.assetId}`}
                          className="group block rounded-md px-2 py-1.5 transition-colors hover:bg-surface-raised"
                          title={`${formatViewers(asset.uniqueViewers)} · ${fmt.watchTime(asset.watchTimeSec)} · ${asset.avgWatchPercent}% ${t.analytics.avgWatched.toLowerCase()}`}
                        >
                          <div className="flex items-center gap-2.5 text-xs">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-surface-raised text-[10px] font-bold text-fg-subtle tabular-nums group-hover:bg-surface-hover">
                              {i + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-medium text-fg">
                              {asset.title}
                            </span>
                            <span className="shrink-0 text-fg-subtle tabular-nums">
                              {formatViews(asset.views)}
                            </span>
                          </div>
                          <div className="mt-1.5 ml-7.5 h-1 rounded-full bg-surface-raised overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${barWidth}%`, backgroundColor: 'var(--hv-accent-text)' }}
                            />
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </AnalyticsPanel>

            {/* Top referrers */}
            <AnalyticsPanel
              title={t.analytics.topReferrers}
              loading={view.loading}
              skeleton={<ListSkeleton rows={5} />}
              error={isError || !matchedData}
              onRetry={() => refetch()}
            >
              {topReferrers.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-sm text-fg-faint">
                  {t.analytics.noDataYet}
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {topReferrers.map((r) => {
                    const sharePct = referrerSharePercent(r.views, totalSummaryViews);
                    const displayName = r.referrer === '(direct)' ? t.analytics.direct : r.referrer;
                    return (
                      <li key={r.referrer} className="text-xs">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="min-w-0 flex-1 truncate text-fg-secondary" title={displayName}>
                            {displayName}
                          </span>
                          <span className="shrink-0 text-fg-subtle tabular-nums">
                            {formatViews(r.views)} · {sharePct}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-raised overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.max(2, sharePct)}%`, backgroundColor: 'var(--hv-accent-text)' }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </AnalyticsPanel>

            {/* Peak hours (local time zone, DST-accurate when dated UTC buckets are present) */}
            <AnalyticsPanel
              title={t.analytics.peakHours}
              meta={
                <>
                  <span>{peakTzLabel}</span>
                  {peak?.usesFixedOffset && (
                    <span> ({t.analytics.currentOffsetNote})</span>
                  )}
                  {peak?.peakLabel && (
                    <span> · {t.analytics.peakHour} {peak.peakLabel}</span>
                  )}
                </>
              }
              loading={view.loading}
              error={isError || !matchedData}
              onRetry={() => refetch()}
            >
              {matchedData && (
                <PeakHoursChart
                  data={matchedData.peakHours}
                  datedBuckets={datedPeakBuckets}
                  timeZone="local"
                  buckets={peak?.buckets}
                  timeZoneLabel={peakTzLabel}
                />
              )}
            </AnalyticsPanel>

            {/* Devices */}
            <AnalyticsPanel
              title={t.analytics.devices}
              loading={view.loading}
              skeleton={<ListSkeleton rows={3} />}
              error={isError || !matchedData}
              onRetry={() => refetch()}
            >
              {matchedData && <DevicesChart data={matchedData.devices} />}
            </AnalyticsPanel>
          </div>
        </div>
      )}
    </div>
  );
}
