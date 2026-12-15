import { useT } from '../lib/i18n/index.js';

export function UsageBar({
  label,
  current,
  limit,
  unit,
}: {
  label: string;
  current: number;
  /** `null` when the plan sets no limit: the use is shown alone. */
  limit: number | null;
  unit: string;
}) {
  const { t, fmt } = useT();
  const percent = limit === null ? 0 : limit > 0 ? Math.min((current / limit) * 100, 100) : 0;
  const color =
    percent > 90 ? 'bg-danger-solid' : percent > 70 ? 'bg-warning-solid' : 'bg-accent';

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-sm text-fg-secondary">{label}</span>
        <span className="text-xs text-fg-subtle tabular-nums">
          {limit === null
            ? <>{fmt.integer(current)} {unit} · {t.billing.noLimit}</>
            : <>{fmt.integer(current)} / {fmt.integer(limit)} {unit}</>}
        </span>
      </div>
      {limit !== null && (
        <div className="h-1.5 bg-surface-raised rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${color}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
    </div>
  );
}
