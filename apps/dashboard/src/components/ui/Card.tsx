import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn.js';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md';
  /** Use for a card that is itself a link or button target. */
  interactive?: boolean;
}

/** Bordered panel on the surface colour (8 px radius). */
export function Card({ padding = 'md', interactive = false, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface',
        padding === 'md' && 'px-6 py-5',
        padding === 'sm' && 'p-4',
        interactive && 'transition-colors duration-150 hover:border-border-hover',
        className,
      )}
      {...rest}
    />
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  /** Short context next to the title ("Last 30 days"). */
  meta?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Heading level of the title. */
  as?: 'h2' | 'h3';
  className?: string;
}

export function CardHeader({ title, meta, description, actions, as: Heading = 'h2', className }: CardHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-4 gap-y-2', className)}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <Heading className="text-lg font-bold tracking-[-0.035em] text-fg">{title}</Heading>
          {meta && <span className="text-[13px] text-fg-subtle">{meta}</span>}
        </div>
        {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
