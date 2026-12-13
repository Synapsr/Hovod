import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/index.js';
import { cn } from '../ui/cn.js';
import { InfoTooltip } from './InfoTooltip.js';
import { formatStatDelta, type StatDelta } from './delta.js';

export type { StatDelta };

export interface StatCardProps {
  label: string;
  value: string;
  subValue?: string;
  icon: ReactNode;
  /** Definition shown in a focusable, touch-friendly info tooltip next to the label. */
  hint?: string;
  /** Optional period-over-period change indicator. */
  delta?: StatDelta | null;
}

function DeltaArrow({ direction }: { direction: 'up' | 'down' | 'flat' }) {
  if (direction === 'flat') {
    return (
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="M5 12h14" />
      </svg>
    );
  }
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {direction === 'up' ? (
        <>
          <path d="m7 17 10-10" />
          <path d="M7 7h10v10" />
        </>
      ) : (
        <>
          <path d="m7 7 10 10" />
          <path d="M17 7v10H7" />
        </>
      )}
    </svg>
  );
}

export function StatCard({
  label,
  value,
  subValue,
  icon,
  hint,
  delta,
}: StatCardProps) {
  const { t, locale } = useT();
  const formattedDelta = delta
    ? formatStatDelta(delta, locale, {
        pp: t.analytics.deltaPercentagePoints,
        pts: t.analytics.deltaPoints,
      })
    : null;

  const deltaAriaLabel = formattedDelta
    ? `${formattedDelta.text}${delta?.comparisonLabel ? ` ${delta.comparisonLabel}` : ''}`
    : undefined;

  return (
    <div className="flex flex-col rounded-lg border border-border bg-surface p-4">
      <div className="mb-2.5 flex items-start gap-2 text-xs font-medium leading-snug text-fg-subtle">
        <span className="mt-0.5 shrink-0 text-fg-faint">{icon}</span>
        <span className="min-w-0 flex-1 break-words">{label}</span>
        {hint && (
          <span className="mt-0.5 shrink-0">
            <InfoTooltip
              content={hint}
              label={t.analytics.metricInfo.replace('{metric}', label)}
            />
          </span>
        )}
      </div>

      <div className="text-2xl font-bold tracking-[-0.02em] text-fg tabular-nums">
        {value}
      </div>

      {(subValue || formattedDelta) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          {formattedDelta && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 font-semibold tabular-nums',
                formattedDelta.tone === 'positive' && 'text-success',
                formattedDelta.tone === 'negative' && 'text-danger',
                formattedDelta.tone === 'neutral' && 'text-fg-subtle',
              )}
              title={deltaAriaLabel}
              aria-label={deltaAriaLabel}
            >
              <DeltaArrow direction={formattedDelta.direction} />
              <span>{formattedDelta.text}</span>
            </span>
          )}
          {subValue && (
            <span className="text-fg-subtle">{subValue}</span>
          )}
        </div>
      )}
    </div>
  );
}
