import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Portal, computePosition } from '../ui/portal.js';
import { IconInfo } from '../ui/icons.js';

export interface InfoTooltipProps {
  /** Explanation shown inside the tooltip. */
  content: string;
  /** Accessible name for the info trigger button. */
  label: string;
}

/**
 * Focusable, touch-friendly info button + floating tooltip.
 * Opens on mouse hover, keyboard focus, or tap/click; dismisses on Escape, blur,
 * scroll, or tapping outside.
 */
export function InfoTooltip({ content, label }: InfoTooltipProps) {
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
    setPos(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (btnRef.current?.contains(target) || tipRef.current?.contains(target)) return;
      close();
    };
    const onScroll = () => close();

    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !tipRef.current) return;
    const p = computePosition(
      btnRef.current.getBoundingClientRect(),
      tipRef.current.getBoundingClientRect(),
      'top',
      'end',
    );
    setPos({ top: p.top, left: p.left });
  }, [open, content]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && !pinned) setOpen(false);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches?.(':focus-visible')) setOpen(true);
        }}
        onBlur={(e) => {
          if (tipRef.current?.contains(e.relatedTarget as Node | null)) return;
          close();
        }}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => {
            const next = !prev;
            setOpen(next);
            return next;
          });
        }}
        className="shrink-0 -m-1 p-1 rounded-sm text-fg-faint hover:text-fg-secondary transition-colors cursor-pointer"
      >
        <IconInfo size={13} />
      </button>
      {open && (
        <Portal>
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            style={{
              position: 'fixed',
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              visibility: pos ? 'visible' : 'hidden',
            }}
            className="z-[70] max-w-[16rem] rounded-md border border-border-strong bg-surface-raised px-2.5 py-2 text-xs font-normal leading-relaxed text-fg shadow-lg motion-safe:animate-fadeIn"
          >
            {content}
          </div>
        </Portal>
      )}
    </>
  );
}
