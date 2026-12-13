import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useSettings } from '../../lib/settings-context.js';
import { useT } from '../../lib/i18n/index.js';

interface Props {
  data: number[]; // 10 decile values (0-100%)
}

export function RetentionChart({ data }: Props) {
  const { settings } = useSettings();
  const { t } = useT();
  const color = settings.primaryColor;
  if (data.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-fg-faint text-sm">
        {t.analytics.noDataYet}
      </div>
    );
  }

  const chartData = data.map((value, i) => ({
    label: `${(i + 1) * 10}%`,
    retention: value,
  }));

  return (
    <div className="h-40">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="retentionGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--hv-border)"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            stroke="var(--hv-fg-faint)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            stroke="var(--hv-fg-faint)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            domain={[0, 100]}
            tickFormatter={(v: number) => `${v}%`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--hv-surface)',
              border: '1px solid var(--hv-border-strong)',
              borderRadius: '8px',
              fontSize: '12px',
              color: 'var(--hv-fg)',
            }}
            formatter={(value: unknown) => [`${value}%`, t.analytics.stillWatching]}
          />
          <Area
            type="monotone"
            dataKey="retention"
            stroke={color}
            strokeWidth={2}
            fill="url(#retentionGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
