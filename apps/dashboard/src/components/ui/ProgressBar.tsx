import { useId, type ReactNode } from 'react';
import { cn } from './cn.js';

export interface ProgressBarProps {
  /** 0–100. Omit for an indeterminate bar. */
  value?: number | null;
  /** Visible label above the bar; also its accessible name. */
  label?: ReactNode;
  /** Accessible name when there is no visible label. */
  'aria-label'?: string;
  /** Show the percent at the right of the label. */
  showValue?: boolean;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
  size?: 'sm' | 'md';
  className?: string;
}

const FILL = { accent: 'bg-accent', success: 'bg-success-solid', warning: 'bg-warning-solid', danger: 'bg-danger-solid' };

export function ProgressBar({ value, label, showValue = true, tone = 'accent', size = 'md', className, ...rest }: ProgressBarProps) {
  const id = useId();
  const determinate = typeof value === 'number' && Number.isFinite(value);
  const pct = determinate ? Math.min(100, Math.max(0, value)) : 0;
  return (
    <div className={cn('w-full', className)}>
      {(label || (showValue && determinate)) && (
        <div className="mb-2.5 flex items-center gap-2 text-[13px] font-[650] text-fg">
          {label && <span id={`${id}-label`}>{label}</span>}
          {showValue && determinate && <span className="ml-auto font-mono tabular-nums">{Math.round(pct)}%</span>}
        </div>
      )}
      <div
        role="progressbar"
        aria-labelledby={label ? `${id}-label` : undefined}
        aria-label={label ? undefined : rest['aria-label']}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={determinate ? Math.round(pct) : undefined}
        className={cn('relative overflow-hidden rounded-xs bg-border', size === 'sm' ? 'h-1' : 'h-[7px]')}
      >
        <div
          className={cn(
            'h-full rounded-xs transition-[width] duration-[240ms] ease-[var(--ease-cue)] motion-reduce:transition-none',
            FILL[tone],
            !determinate && 'w-1/3 motion-safe:animate-[hv-indeterminate_1.4s_var(--ease-cue)_infinite]',
          )}
          style={determinate ? { width: `${pct}%` } : undefined}
        />
      </div>
    </div>
  );
}
