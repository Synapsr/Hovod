import { useState, type ReactNode } from 'react';
import { cn } from '../ui/index.js';

/**
 * A 16:9 poster frame. A picture of another shape (a 9:16 phone video, a
 * square) is shown whole, centred on a darkened, blurred copy of itself, so
 * nothing is cropped and the grid keeps one rhythm.
 */
export function Poster({ src, className, children, rounded = 'rounded-[10px]' }: { src: string | null; className?: string; children?: ReactNode; rounded?: string }) {
  const [shape, setShape] = useState<'wide' | 'other' | null>(null);
  const [failed, setFailed] = useState(false);
  const showImage = !!src && !failed;

  return (
    <div className={cn('relative aspect-video overflow-hidden bg-surface-raised', rounded, className)}>
      {showImage && shape === 'other' && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-125 object-cover opacity-70 blur-xl brightness-50"
          draggable={false}
        />
      )}
      {showImage && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (w && h) setShape(Math.abs(w / h - 16 / 9) < 0.06 ? 'wide' : 'other');
          }}
          onError={() => setFailed(true)}
          className={cn(
            'absolute inset-0 h-full w-full transition-opacity duration-150 motion-reduce:transition-none',
            shape === 'other' ? 'object-contain' : 'object-cover',
            shape === null ? 'opacity-0' : 'opacity-100',
          )}
        />
      )}
      {children}
    </div>
  );
}
