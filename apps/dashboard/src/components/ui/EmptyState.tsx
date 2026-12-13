import type { ReactNode } from 'react';
import { cn } from './cn.js';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Primary action (a Button). */
  action?: ReactNode;
  /** Dashed outline, for a drop target or an empty list inside a page. */
  dashed?: boolean;
  className?: string;
}

/** Icon, a sentence naming the situation, and the next step. */
export function EmptyState({ icon, title, description, action, dashed = false, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1 rounded-lg px-6 py-10 text-center',
        dashed ? 'border border-dashed border-border-strong' : 'border border-border bg-surface',
        className,
      )}
    >
      {icon && <div className="mb-2 text-fg-muted">{icon}</div>}
      <h3 className="text-[15px] font-bold tracking-[-0.02em] text-fg">{title}</h3>
      {description && <p className="max-w-sm text-[13px] text-fg-subtle">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
