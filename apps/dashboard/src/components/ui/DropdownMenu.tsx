import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from './cn.js';
import { IconArrowUpRight, IconCheck } from './icons.js';
import { useLayer } from './layers.js';
import { Portal, computePosition, type Align, type Side } from './portal.js';
import { useT } from '../../lib/i18n/index.js';

interface MenuContextValue {
  close: (restoreFocus?: boolean) => void;
}

const MenuContext = createContext<MenuContextValue | null>(null);

export interface MenuTriggerProps {
  ref: (el: HTMLElement | null) => void;
  id: string;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  onClick: () => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
}

export interface DropdownMenuProps {
  /** Renders the trigger; spread the props on a button. */
  trigger: (props: MenuTriggerProps, state: { open: boolean }) => ReactNode;
  children: ReactNode;
  side?: Side;
  align?: Align;
  /** Accessible name of the menu; defaults to the trigger's. */
  label?: string;
  /** Make the menu at least as wide as the trigger. */
  matchTriggerWidth?: boolean;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

const ITEM_SELECTOR = '[role="menuitem"]:not([aria-disabled="true"]),[role="menuitemradio"]:not([aria-disabled="true"]),[role="menuitemcheckbox"]:not([aria-disabled="true"])';

/**
 * Menu of actions in a portal (never clipped by a scroll container).
 * Keyboard: Enter, Space or ArrowDown on the trigger open it on the first item,
 * ArrowUp on the last; arrows, Home and End move; typing a letter jumps to the
 * next item starting with it; Escape closes and returns focus; Tab closes.
 */
export function DropdownMenu({ trigger, children, side = 'bottom', align = 'start', label, matchTriggerWidth = false, className, onOpenChange }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth?: number } | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'first' | 'last' | 'checked'>('checked');
  const triggerId = useId();
  const menuId = useId();

  const setOpenState = useCallback((next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
    if (!next) setPos(null);
  }, [onOpenChange]);

  const close = useCallback((restoreFocus = true) => {
    setOpenState(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, [setOpenState]);

  useLayer(open, () => close(true));

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);

  /* Position next to the trigger, and follow it on scroll and resize. */
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!triggerRef.current || !menuRef.current) return;
      const anchor = triggerRef.current.getBoundingClientRect();
      const rect = menuRef.current.getBoundingClientRect();
      const width = matchTriggerWidth ? Math.max(rect.width, anchor.width) : rect.width;
      const p = computePosition(anchor, { width, height: rect.height }, side, align);
      setPos({ top: p.top, left: p.left, minWidth: matchTriggerWidth ? anchor.width : undefined });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, side, align, matchTriggerWidth]);

  /* Move focus into the menu once it is placed. */
  useEffect(() => {
    if (!open || !pos) return;
    const list = items();
    const target = focusOnOpen.current === 'last'
      ? list[list.length - 1]
      : focusOnOpen.current === 'checked'
        ? list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0]
        : list[0];
    (target ?? menuRef.current)?.focus();
    // Only when the menu first gets a position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pos !== null]);

  /* A press outside closes the menu (focus stays where the user clicked). */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close]);

  const onTriggerKeyDown = (e: ReactKeyboardEvent) => {
    // Enter and Space reach onClick (native button activation).
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusOnOpen.current = 'first';
      setOpenState(true);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusOnOpen.current = 'last';
      setOpenState(true);
    }
  };

  const onMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const idx = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(idx + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(idx - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      close(true);
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ch = e.key.toLowerCase();
      const ordered = [...list.slice(idx + 1), ...list.slice(0, idx + 1)];
      ordered.find((el) => (el.textContent ?? '').trim().toLowerCase().startsWith(ch))?.focus();
    }
  };

  const triggerProps: MenuTriggerProps = {
    ref: (el) => { triggerRef.current = el; },
    id: triggerId,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => {
      if (open) close(false);
      else {
        focusOnOpen.current = 'checked';
        setOpenState(true);
      }
    },
    onKeyDown: onTriggerKeyDown,
  };

  return (
    <>
      {trigger(triggerProps, { open })}
      {open && (
        <Portal>
          <MenuContext.Provider value={{ close }}>
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              aria-labelledby={label ? undefined : triggerId}
              aria-orientation="vertical"
              tabIndex={-1}
              onKeyDown={onMenuKeyDown}
              style={{ position: 'fixed', top: pos?.top ?? 0, left: pos?.left ?? 0, minWidth: pos?.minWidth, visibility: pos ? 'visible' : 'hidden' }}
              className={cn(
                'z-[60] min-w-[12rem] max-w-[min(20rem,calc(100vw-16px))] rounded-lg border border-border bg-surface-raised p-1 text-fg shadow-lg outline-none',
                'motion-safe:animate-fadeIn',
                className,
              )}
            >
              {children}
            </div>
          </MenuContext.Provider>
        </Portal>
      )}
    </>
  );
}

function useMenu() {
  const ctx = useContext(MenuContext);
  if (!ctx) throw new Error('Menu items must be rendered inside DropdownMenu');
  return ctx;
}

const itemBase = cn(
  'flex w-full min-h-9 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm font-semibold outline-none',
  'hover:bg-surface-hover focus:bg-surface-hover',
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
);
const itemClasses = cn(itemBase, 'text-fg-secondary hover:text-fg focus:text-fg');
const dangerItemClasses = cn(itemBase, 'text-danger');

export interface MenuItemProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onSelect'> {
  icon?: ReactNode;
  /** Right-aligned hint (a shortcut, a value). */
  hint?: ReactNode;
  onSelect?: () => void;
  tone?: 'default' | 'danger';
  /** Keep the menu open after selecting. */
  keepOpen?: boolean;
}

export function MenuItem({ icon, hint, onSelect, tone = 'default', keepOpen = false, disabled, className, children, ...rest }: MenuItemProps) {
  const { close } = useMenu();
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        onSelect?.();
        if (!keepOpen) close(true);
      }}
      className={cn(tone === 'danger' ? dangerItemClasses : itemClasses, className)}
      {...rest}
    >
      {icon && <span className="flex w-4 justify-center text-current opacity-80">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="ml-3 shrink-0 text-xs font-medium text-fg-subtle">{hint}</span>}
    </button>
  );
}

export interface MenuLinkItemProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  icon?: ReactNode;
  /** Opens in a new tab with an arrow and a screen-reader note. */
  external?: boolean;
}

export function MenuLinkItem({ icon, external = false, className, children, onClick, ...rest }: MenuLinkItemProps) {
  const { close } = useMenu();
  const { t } = useT();
  return (
    <a
      role="menuitem"
      tabIndex={-1}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      onClick={(e) => { onClick?.(e); close(false); }}
      className={cn(itemClasses, className)}
      {...rest}
    >
      {icon && <span className="flex w-4 justify-center opacity-80">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {external && (
        <>
          <IconArrowUpRight size={14} className="text-fg-subtle" />
          <span className="sr-only">{t.ui.opensInNewTab}</span>
        </>
      )}
    </a>
  );
}

export interface MenuRadioItemProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onSelect'> {
  checked: boolean;
  onSelect: () => void;
  icon?: ReactNode;
  hint?: ReactNode;
}

/** One choice among several (theme, language). Selecting keeps focus on the trigger. */
export function MenuRadioItem({ checked, onSelect, icon, hint, className, children, ...rest }: MenuRadioItemProps) {
  const { close } = useMenu();
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      onClick={() => { onSelect(); close(true); }}
      className={cn(itemClasses, checked && 'text-fg', className)}
      {...rest}
    >
      {icon && <span className="flex w-4 justify-center opacity-80">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="shrink-0 font-mono text-xs font-medium text-fg-subtle">{hint}</span>}
      <IconCheck size={15} className={cn('text-accent-text', !checked && 'invisible')} />
    </button>
  );
}

/** Labelled group of items (role="group"). */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} className="px-2.5 pb-1 pt-2 font-mono text-[11px] font-semibold uppercase tracking-[0.085em] text-fg-subtle">{label}</div>
      {children}
    </div>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="-mx-1 my-1 h-px bg-border" />;
}

/** Non-interactive header (e.g. the signed-in account). */
export function MenuHeader({ children }: { children: ReactNode }) {
  return <div className="px-2.5 py-2" role="presentation">{children}</div>;
}
