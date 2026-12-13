import type { HTMLAttributes } from 'react';
import { cn } from './cn.js';

/** A key or shortcut, in the mono face. */
export function Kbd({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-border bg-surface px-1.5 font-mono text-xs font-medium leading-none text-fg-muted',
        className,
      )}
      {...rest}
    />
  );
}
