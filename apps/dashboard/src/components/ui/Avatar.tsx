import { cn } from './cn.js';

export interface AvatarProps {
  /** Person or organization name; gives the initials and the alt text. */
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  shape?: 'circle' | 'square';
  /** Decorative when the name is printed next to it (the default). */
  decorative?: boolean;
  className?: string;
}

const SIZE = { sm: 'h-7 w-7 text-[11px]', md: 'h-[34px] w-[34px] text-xs', lg: 'h-10 w-10 text-sm' };

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = Array.from(words[0]!)[0] ?? '';
  const last = words.length > 1 ? Array.from(words[words.length - 1]!)[0] ?? '' : '';
  return (first + last).toUpperCase();
}

export function Avatar({ name, src, size = 'md', shape = 'circle', decorative = true, className }: AvatarProps) {
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-sm';
  if (src) {
    return <img src={src} alt={decorative ? '' : name} className={cn('shrink-0 object-cover', SIZE[size], radius, className)} />;
  }
  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      className={cn('grid shrink-0 place-items-center bg-accent-subtle font-[750] text-accent-text', SIZE[size], radius, className)}
    >
      {initials(name)}
    </span>
  );
}
