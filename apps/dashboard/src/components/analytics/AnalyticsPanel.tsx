import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/index.js';
import { Button, Skeleton, cn } from '../ui/index.js';

export interface AnalyticsPanelProps {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  loading?: boolean;
  skeleton?: ReactNode;
  error?: boolean;
  onRetry?: () => void;
  className?: string;
  children?: ReactNode;
}

/**
 * Consistent surface panel for analytics charts and lists, with built-in
 * loading skeleton and per-block error state.
 */
export function AnalyticsPanel({
  title,
  meta,
  actions,
  loading = false,
  skeleton,
  error = false,
  onRetry,
  className,
  children,
}: AnalyticsPanelProps) {
  const { t } = useT();

  return (
    <section className={cn('rounded-lg border border-border bg-surface p-4', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <h2 className="text-xs font-semibold text-fg-secondary">{title}</h2>
          {meta && <span className="text-xs text-fg-subtle tabular-nums">{meta}</span>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>

      {loading ? (
        <div aria-busy="true">
          {skeleton ?? <Skeleton className="h-40 w-full rounded-md" />}
        </div>
      ) : error ? (
        <div className="flex min-h-[10rem] flex-col items-center justify-center gap-2 rounded-md border border-danger-border/60 bg-danger-subtle px-4 py-6 text-center">
          <p className="text-xs font-medium text-danger">{t.analytics.blockLoadError}</p>
          {onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {t.analytics.retry}
            </Button>
          )}
        </div>
      ) : (
        children
      )}
    </section>
  );
}
