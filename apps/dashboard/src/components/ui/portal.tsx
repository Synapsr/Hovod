import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type ScopeTheme = 'dark' | 'light';

const ThemeScopeContext = createContext<ScopeTheme | null>(null);

/**
 * A subtree that forces a theme (the showcase renders both themes side by side).
 * Floating layers rendered through `Portal` inside it keep that theme instead of
 * inheriting the one on <html>.
 */
export function ThemeScope({ theme, className, children }: { theme: ScopeTheme; className?: string; children: ReactNode }) {
  return (
    <ThemeScopeContext.Provider value={theme}>
      <div data-theme={theme} className={className}>{children}</div>
    </ThemeScopeContext.Provider>
  );
}

/** Renders children at the end of <body>, outside any clipping or stacking context. */
export function Portal({ children }: { children: ReactNode }) {
  const theme = useContext(ThemeScopeContext);
  if (typeof document === 'undefined') return null;
  return createPortal(theme ? <div data-theme={theme} className="contents">{children}</div> : children, document.body);
}

export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Align = 'start' | 'center' | 'end';

export interface Position {
  top: number;
  left: number;
  side: Side;
}

const GAP = 6;
const MARGIN = 8;

/**
 * Where to put a floating element next to an anchor: the requested side when it
 * fits, otherwise the opposite one, then clamped inside the viewport.
 */
export function computePosition(anchor: DOMRect, floating: { width: number; height: number }, side: Side, align: Align): Position {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let actual = side;
  if (side === 'bottom' && anchor.bottom + GAP + floating.height > vh - MARGIN && anchor.top - GAP - floating.height >= MARGIN) actual = 'top';
  else if (side === 'top' && anchor.top - GAP - floating.height < MARGIN && anchor.bottom + GAP + floating.height <= vh - MARGIN) actual = 'bottom';
  else if (side === 'right' && anchor.right + GAP + floating.width > vw - MARGIN && anchor.left - GAP - floating.width >= MARGIN) actual = 'left';
  else if (side === 'left' && anchor.left - GAP - floating.width < MARGIN && anchor.right + GAP + floating.width <= vw - MARGIN) actual = 'right';

  let top: number;
  let left: number;
  if (actual === 'top' || actual === 'bottom') {
    top = actual === 'bottom' ? anchor.bottom + GAP : anchor.top - GAP - floating.height;
    left = align === 'start' ? anchor.left : align === 'end' ? anchor.right - floating.width : anchor.left + anchor.width / 2 - floating.width / 2;
  } else {
    left = actual === 'right' ? anchor.right + GAP : anchor.left - GAP - floating.width;
    top = align === 'start' ? anchor.top : align === 'end' ? anchor.bottom - floating.height : anchor.top + anchor.height / 2 - floating.height / 2;
  }
  left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - MARGIN - floating.width));
  top = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vh - MARGIN - floating.height));
  return { top, left, side: actual };
}
