import type { AnalyticsPeriod } from '../../lib/types.js';
import { useT } from '../../lib/i18n/index.js';
import { cn } from '../ui/cn.js';

const PERIODS: AnalyticsPeriod[] = ['7d', '30d', '90d', 'all'];

export interface PeriodSelectorProps {
  value: AnalyticsPeriod;
  onChange: (period: AnalyticsPeriod) => void;
  size?: 'sm' | 'md';
  className?: string;
}

/** Period selector shared across analytics views. Wraps cleanly on narrow viewports without clipping. */
export function PeriodSelector({
  value,
  onChange,
  size = 'md',
  className,
}: PeriodSelectorProps) {
  const { t } = useT();
  const btnSize = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';

  return (
    <div
      role="group"
      aria-label={t.analytics.periodSelectorLabel}
      className={cn(
        'inline-flex flex-wrap items-center gap-0.5 rounded-md border border-border bg-surface p-0.5',
        className,
      )}
    >
      {PERIODS.map((p) => {
        const active = value === p;
        return (
          <button
            key={p}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(p)}
            className={cn(
              btnSize,
              'whitespace-nowrap rounded-sm font-semibold transition-colors cursor-pointer',
              active
                ? 'bg-surface-raised text-fg shadow-sm'
                : 'text-fg-subtle hover:text-fg-secondary',
            )}
          >
            {p === 'all' ? t.analytics.allTime : p}
          </button>
        );
      })}
    </div>
  );
}
