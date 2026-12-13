import type { HTMLAttributes } from 'react';
import { cn } from './cn.js';

/** Placeholder block with the final element's size; keeps the layout still while data loads. */
export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn('rounded-md bg-surface-hover motion-safe:animate-pulse', className)} {...rest} />;
}
