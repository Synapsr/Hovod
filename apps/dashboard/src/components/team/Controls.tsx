import { useEffect, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useT, type PluralForms } from '../../lib/i18n/index.js';
import { Button, EmptyState, ProgressBar, Skeleton } from '../ui/index.js';

export function RadioCards({ legend, name, choices }: {
  legend: string;
  name: string;
  choices: { value: string; label: string; detail: string; disabled?: boolean }[];
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      {choices.map(({ value, label, detail, disabled }, index) => (
        <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border-strong p-3 has-checked:border-accent-text has-checked:bg-accent-subtle has-disabled:cursor-default has-disabled:border-border has-disabled:opacity-50">
          <input type="radio" name={name} value={value} defaultChecked={index === 0} disabled={disabled}
            className="mt-0.5 size-4 shrink-0 accent-accent" />
          <span>
            <span className="block text-sm font-semibold">{label}</span>
            <span className="mt-0.5 block text-[13px] leading-5 text-fg-muted">{detail}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function QueryBlock<T>({ query, error, children }: {
  query: UseQueryResult<T>;
  error: string;
  children: (data: T) => ReactNode;
}) {
  const { t } = useT();
  if (query.isError) return (
    <div role="alert">
      <EmptyState title={error} action={<Button loading={query.isFetching} onClick={() => query.refetch()}>{t.common.retry}</Button>} />
    </div>
  );
  if (query.isPending) return (
    <div role="status" className="space-y-2">
      <span className="sr-only">{t.common.loading}</span>
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </div>
  );
  return children(query.data);
}

/**
 * "3 of 5 seats used": `label` is chosen by the plan's limit (`{count}`) and
 * also names the current use (`{used}`). Without a limit (`null`), `openLabel`
 * gives the count alone, chosen by it ("12 seats used · no seat limit").
 */
export function PlanUsage({ count, limit, label, openLabel, warning, testId }: {
  count: number; limit: number | null; label: PluralForms; openLabel?: PluralForms; warning: string; testId: string;
}) {
  const { fmt } = useT();
  if (limit === null) {
    return openLabel ? <p data-testid={testId} className="text-sm text-fg-muted">{fmt.plural(count, openLabel)}</p> : null;
  }
  const full = count >= limit;
  return (
    <div data-testid={testId} className="max-w-sm space-y-2">
      <ProgressBar size="sm" label={fmt.plural(limit, label).replace('{used}', fmt.integer(count))}
        value={limit ? count / limit * 100 : 100} showValue={false} tone={full ? 'warning' : 'accent'} />
      {full && <p role="status" className="text-sm text-warning">{warning}</p>}
    </div>
  );
}

// Keep expiry labels and available quota current on a page left open.
export function useExpiryClock(items: { expiresAt: string | null }[] | undefined) {
  const [minute, tick] = useState(0);
  const now = Date.now();
  const next = items?.reduce((deadline, item) => {
    const time = item.expiresAt ? Date.parse(item.expiresAt) : 0;
    return time > now ? Math.min(time, deadline) : deadline;
  }, Infinity);
  useEffect(() => {
    if (!next || !Number.isFinite(next)) return;
    const timer = window.setTimeout(() => tick(n => n + 1), Math.min(60_000, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [minute, next]);
  return now;
}
