import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Portal, computePosition, type Align, type Side } from './portal.js';
import { cn } from './cn.js';

export interface TooltipProps {
  content: ReactNode;
  /** One focusable element (a button, a link). */
  children: ReactElement;
  side?: Side;
  align?: Align;
  /**
   * The tooltip repeats the element's accessible name (an icon button's label):
   * don't also announce it as a description.
   */
  labelOnly?: boolean;
  /** Hide the tooltip without unmounting (e.g. the label is visible next to it). */
  disabled?: boolean;
  /** Classes for the wrapper (inline-flex by default). */
  className?: string;
}

const SHOW_DELAY = 350;

/**
 * Shows on hover (after a short delay) and on keyboard focus, hides on leave,
 * blur and Escape. Rendered in a portal so a scroll container cannot clip it.
 */
export function Tooltip({ content, children, side = 'top', align = 'center', labelOnly = false, disabled = false, className }: TooltipProps) {
  const id = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  }, []);

  const showSoon = () => {
    if (disabled) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), SHOW_DELAY);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    const onScroll = () => hide();
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, hide]);

  useLayoutEffect(() => {
    if (!open || !wrapperRef.current || !tipRef.current) return;
    const target = (wrapperRef.current.firstElementChild as HTMLElement | null) ?? wrapperRef.current;
    const p = computePosition(target.getBoundingClientRect(), tipRef.current.getBoundingClientRect(), side, align);
    setPos({ top: p.top, left: p.left });
  }, [open, side, align, content]);

  const child = isValidElement(children) && !labelOnly && open
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': id })
    : children;

  return (
    <span
      ref={wrapperRef}
      className={cn('inline-flex', className)}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') showSoon(); }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        if (disabled) return;
        // Keyboard focus only: a mouse click must not pop a tooltip.
        if ((e.target as HTMLElement).matches?.(':focus-visible')) setOpen(true);
      }}
      onBlur={hide}
    >
      {child}
      {open && !disabled && (
        <Portal>
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            aria-hidden={labelOnly || undefined}
            style={{ position: 'fixed', top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
            className="z-[70] pointer-events-none max-w-[16rem] rounded-sm bg-fg px-2 py-1 text-xs font-semibold text-background shadow-sm motion-safe:animate-fadeIn"
          >
            {content}
          </div>
        </Portal>
      )}
    </span>
  );
}
