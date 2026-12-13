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
import type { AnalyticsHourly } from '../../lib/types.js';
import { useT } from '../../lib/i18n/index.js';
import { getLocalTimeZoneLabel, shiftPeakHoursToLocal } from './time.js';

/** Views per hour of the day, shifted from UTC storage into the viewer's local time zone. */
export function PeakHoursChart({ data }: { data: AnalyticsHourly[] }) {
  const { t, locale, fmt } = useT();
  // Follows the theme and the organization accent (src/theme.css).
  const color = 'var(--hv-accent-text)';
  const buckets = useMemo(() => shiftPeakHoursToLocal(data, locale), [data, locale]);
  const tzLabel = useMemo(() => getLocalTimeZoneLabel(locale), [locale]);

  if (data.length === 0 || data.every((d) => d.views === 0)) {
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
              return tzLabel ? `${range} (${tzLabel})` : range;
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
