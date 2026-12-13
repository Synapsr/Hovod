import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { AnalyticsHourly, AnalyticsUtcHourBucket } from '../../lib/types.js';
import { useT } from '../../lib/i18n/index.js';
import {
  computePeakHours,
  formatPeakHoursTimeZoneLabel,
  formatPeakHourTooltipLabel,
  getLocalTimeZoneLabel,
  type PeakHourBucket,
  type PeakHoursResult,
} from './time.js';

export interface PeakHoursChartProps {
  /** 24 UTC hour buckets (always provided by the API; backward-compatible default prop). */
  data: AnalyticsHourly[];
  /** Optional dated UTC hourly buckets for DST-accurate local-time grouping. */
  datedBuckets?: AnalyticsUtcHourBucket[];
  /** Display time zone: `'utc'` (default, keeps existing UTC callers consistent) or `'local'`. */
  timeZone?: 'utc' | 'local';
  /** Optional pre-computed buckets from `computePeakHours` (shared with the parent heading/badge). */
  buckets?: PeakHourBucket[];
  /** Optional time zone label shown in tooltips (defaults to `'UTC'` or the viewer's local zone). */
  timeZoneLabel?: string;
}

/**
 * The peak-hours heading details shared by the organization and video
 * analytics: the zone / offset(s) used, a note when only the current offset
 * could be applied, and the peak hour.
 */
export function PeakHoursMeta({ peak, timeZoneLabel }: { peak: PeakHoursResult | null; timeZoneLabel: string }) {
  const { t } = useT();
  return (
    <>
      <span>{timeZoneLabel}</span>
      {peak?.usesFixedOffset && <span> ({t.analytics.currentOffsetNote})</span>}
      {peak?.peakLabel && <span> · {t.analytics.peakHour} {peak.peakLabel}</span>}
    </>
  );
}

/**
 * Views per hour of the day.
 * Preserves UTC by default so existing callers (`AssetAnalytics`) stay aligned with their
 * UTC heading and badge; callers can opt into DST-accurate local time via `timeZone="local"`.
 */
export function PeakHoursChart({
  data,
  datedBuckets,
  timeZone = 'utc',
  buckets: providedBuckets,
  timeZoneLabel,
}: PeakHoursChartProps) {
  const { t, locale, fmt } = useT();
  // Follows the theme and the organization accent (src/theme.css).
  const color = 'var(--hv-accent-text)';

  const computed = useMemo(
    () => (providedBuckets ? null : computePeakHours({ data, datedBuckets, timeZone, locale })),
    [providedBuckets, data, datedBuckets, timeZone, locale],
  );
  const buckets = providedBuckets ?? computed!.buckets;

  const tzLabel = useMemo(() => {
    if (timeZoneLabel !== undefined) return timeZoneLabel;
    if (timeZone === 'utc') return 'UTC';
    if (computed) return formatPeakHoursTimeZoneLabel(computed, t.analytics.localTime);
    return getLocalTimeZoneLabel(locale) || t.analytics.localTime;
  }, [timeZoneLabel, timeZone, computed, locale, t.analytics.localTime]);

  if (buckets.length === 0 || buckets.every((d) => d.views === 0)) {
    return (
      <div className="h-40 flex items-center justify-center text-fg-faint text-sm">
        {t.analytics.noDataYet}
      </div>
    );
  }

  return (
    <div className="h-40">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={buckets} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--hv-border)"
            vertical={false}
          />
          <XAxis
            dataKey="axisLabel"
            stroke="var(--hv-fg-faint)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            stroke="var(--hv-fg-faint)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--hv-surface-raised)',
              border: '1px solid var(--hv-border-strong)',
              borderRadius: '8px',
              fontSize: '12px',
              color: 'var(--hv-fg)',
            }}
            labelFormatter={(_label, payload) => {
              const range = payload?.[0]?.payload?.rangeLabel as string | undefined;
              if (!range) return String(_label);
              return formatPeakHourTooltipLabel(range, tzLabel);
            }}
            formatter={(value: unknown) => [fmt.integer(Number(value)), t.analytics.totalViews]}
          />
          <Bar
            dataKey="views"
            fill={color}
            radius={[3, 3, 0, 0]}
            maxBarSize={16}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
