import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn.js';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const SOFT: Record<BadgeTone, string> = {
  neutral: 'bg-surface-raised text-fg-muted border-border',
  accent: 'bg-accent-subtle text-accent-text border-accent/25',
  success: 'bg-success-subtle text-success border-success-border',
  warning: 'bg-warning-subtle text-warning border-warning-border',
  danger: 'bg-danger-subtle text-danger border-danger-border',
  info: 'bg-info-subtle text-info border-info-border',
};

const SOLID: Record<BadgeTone, string> = {
  neutral: 'bg-fg-muted text-background border-transparent',
  accent: 'bg-accent text-accent-foreground border-transparent',
  success: 'bg-success-solid text-background border-transparent',
  warning: 'bg-warning-solid text-background border-transparent',
  danger: 'bg-danger-solid text-danger-foreground border-transparent',
  info: 'bg-info-solid text-background border-transparent',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  variant?: 'soft' | 'solid';
  icon?: ReactNode;
  /** Mono digits, for counts and short codes. */
  mono?: boolean;
}

/** Small label: a role, a plan, a count. Never the only carrier of a state's meaning. */
export function Badge({ tone = 'neutral', variant = 'soft', icon, mono = false, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 text-[11px] font-semibold leading-none',
        mono && 'font-mono tabular-nums',
        variant === 'solid' ? SOLID[tone] : SOFT[tone],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}
