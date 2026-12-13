import { useEffect, useId, useRef } from 'react';

/**
 * Stack of open layers (dialogs, menus, the mobile drawer). Escape closes only
 * the topmost one, so closing a menu inside a dialog leaves the dialog open.
 */
const stack: string[] = [];
const handlers = new Map<string, () => void>();
let listening = false;

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  e.preventDefault();
  e.stopPropagation();
  handlers.get(top)?.();
}

export function isTopLayer(id: string): boolean {
  return stack[stack.length - 1] === id;
}

/** True while any dialog, menu or drawer is open. */
export function hasOpenLayer(): boolean {
  return stack.length > 0;
}

/** Registers an open layer while `active`; returns its id for `isTopLayer`. */
export function useLayer(active: boolean, onEscape: () => void): string {
  const id = useId();
  const ref = useRef(onEscape);
  ref.current = onEscape;
  useEffect(() => {
    if (!active) return;
    stack.push(id);
    handlers.set(id, () => ref.current());
    if (!listening) {
      document.addEventListener('keydown', onKeyDown, true);
      listening = true;
    }
    return () => {
      const i = stack.lastIndexOf(id);
      if (i >= 0) stack.splice(i, 1);
      handlers.delete(id);
      if (stack.length === 0 && listening) {
        document.removeEventListener('keydown', onKeyDown, true);
        listening = false;
      }
    };
  }, [active, id]);
  return id;
}

export const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe:not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

/** First element to focus when a layer opens. Never an iframe: keyboard events
 *  inside it go to the embedded document, so Escape could not close the layer. */
export function firstFocusable(container: HTMLElement): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))
    .find((el) => el.tagName !== 'IFRAME' && !el.hasAttribute('data-modal-close') && el.offsetParent !== null);
}

/** Keeps Tab and Shift+Tab inside `container` while the layer is on top. */
export function trapTab(e: KeyboardEvent, container: HTMLElement) {
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (items.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  // The container itself holds focus after a click on non-focusable content.
  if (e.shiftKey && (active === first || active === container || !container.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !container.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/** Stacked dialogs must not fight over the body scroll lock. */
let scrollLocks = 0;
let savedOverflow = '';
let savedPaddingRight = '';

export function lockBodyScroll(): () => void {
  if (scrollLocks === 0) {
    savedOverflow = document.body.style.overflow;
    savedPaddingRight = document.body.style.paddingRight;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
  }
  scrollLocks++;
  return () => {
    scrollLocks = Math.max(0, scrollLocks - 1);
    // Whichever dialog closes last restores the page, not necessarily the one that took the lock.
    if (scrollLocks === 0) {
      document.body.style.overflow = savedOverflow;
      document.body.style.paddingRight = savedPaddingRight;
    }
  };
}
