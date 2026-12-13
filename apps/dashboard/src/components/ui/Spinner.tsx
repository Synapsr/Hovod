import { IconLoader } from './icons.js';
import { cn } from './cn.js';

/** Loading indicator. Still with reduced motion: pair it with text or a percent. */
export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <IconLoader size={size} className={cn('motion-safe:animate-[spin_1.2s_linear_infinite]', className)} />;
}
