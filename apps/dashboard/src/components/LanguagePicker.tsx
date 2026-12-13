import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useT, LOCALE_INFO, type Locale } from '../lib/i18n/index.js';
import { foldForSearch, localeMatches, sortedLocales } from '../lib/i18n/locales.js';
import { cn, IconCheck, IconChevronDown, IconLanguages, IconSearch, Modal, Portal, useLayer } from './ui/index.js';
import { computePosition, type Align, type Side } from './ui/portal.js';

const ORDERED = sortedLocales();
const PAGE = 5;

/** Each language's name in the interface language ("allemand" next to Deutsch), when the browser knows it. */
function useDisplayNames(uiLocale: string) {
  return useMemo(() => {
    try {
      const names = new Intl.DisplayNames([uiLocale], { type: 'language' });
      return (code: Locale) => names.of(code) ?? '';
    } catch {
      return () => '';
    }
  }, [uiLocale]);
}

interface LanguageListProps {
  value: Locale;
  onSelect: (locale: Locale) => void;
}

/**
 * Search field and list of the 25 languages, as an ARIA combobox: the focus
 * stays in the field, the arrows (and Page Up / Page Down) move the active
 * option, Enter picks it. Names are native ("Deutsch"), with the name in the
 * current interface language underneath; typing matches either, the English
 * name or the code.
 */
export function LanguageList({ value, onSelect }: LanguageListProps) {
  const { t, locale } = useT();
  const displayName = useDisplayNames(locale);
  const [query, setQuery] = useState('');
  const items = useMemo(() => ORDERED.filter((l) => localeMatches(l, query, displayName(l))), [query, displayName]);
  const [active, setActive] = useState(() => Math.max(0, ORDERED.indexOf(value)));
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (code: Locale) => `${baseId}-${code}`;
  const current = items[active];

  // The current language opens in the middle of the list; later moves scroll just enough.
  // Only the list scrolls (scrollIntoView would also move the page behind a popover).
  const opened = useRef(false);
  useEffect(() => {
    const list = document.getElementById(listId);
    const option = current ? document.getElementById(optionId(current)) : null;
    if (!list || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (!opened.current) list.scrollTop = top - (list.clientHeight - option.offsetHeight) / 2;
    else if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    opened.current = true;
    // optionId only depends on the stable baseId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const move = (next: number) => {
    if (items.length === 0) return;
    setActive(Math.min(items.length - 1, Math.max(0, next)));
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => (items.length ? (i + 1) % items.length : 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
        break;
      case 'PageDown':
        e.preventDefault();
        move(active + PAGE);
        break;
      case 'PageUp':
        e.preventDefault();
        move(active - PAGE);
        break;
      case 'Home':
      case 'End':
        // With nothing typed there is no caret to move: jump in the list instead.
        if (!query) {
          e.preventDefault();
          move(e.key === 'Home' ? 0 : items.length - 1);
        }
        break;
      case 'Enter':
        e.preventDefault();
        if (current) onSelect(current);
        break;
    }
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="relative p-2">
        <IconSearch size={16} className="pointer-events-none absolute left-[18px] top-1/2 -translate-y-1/2 text-fg-subtle" />
        <input
          type="text"
          role="combobox"
          aria-label={t.language.search}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current ? optionId(current) : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder={t.language.search}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          className="h-9 w-full rounded-md border border-border-strong bg-surface pl-8 pr-2.5 text-sm text-fg placeholder:text-fg-faint transition-colors hover:border-border-emphasis focus:border-focus-ring"
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={t.language.label}
        className="relative max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain px-1 pb-1"
      >
        {items.map((code, index) => {
          const info = LOCALE_INFO[code];
          const localName = displayName(code);
          const showLocal = localName && foldForSearch(localName) !== foldForSearch(info.native);
          const selected = code === value;
          return (
            <li
              key={code}
              id={optionId(code)}
              role="option"
              aria-selected={index === active}
              // Keep the focus in the search field.
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => { if (index !== active) setActive(index); }}
              onClick={() => onSelect(code)}
              className={cn(
                'flex min-h-10 cursor-pointer select-none items-center gap-3 rounded-md px-2.5 py-1.5',
                index === active ? 'bg-surface-hover text-fg' : 'text-fg-secondary',
              )}
            >
              <span className="min-w-0 flex-1">
                <span lang={code} className={cn('block truncate text-sm', selected ? 'font-bold text-fg' : 'font-semibold')}>{info.native}</span>
                {showLocal && <span className="block truncate text-xs text-fg-subtle">{localName}</span>}
              </span>
              <span className="font-mono text-[11px] font-medium uppercase text-fg-subtle" aria-hidden="true">{code}</span>
              <IconCheck size={15} className={cn('text-accent-text', !selected && 'invisible')} />
              {selected && <span className="sr-only">{t.common.current}</span>}
            </li>
          );
        })}
      </ul>
      {items.length === 0 && (
        <p role="status" className="px-4 pb-4 pt-1 text-sm text-fg-subtle">{t.language.noResults}</p>
      )}
    </div>
  );
}

export interface LanguagePopoverProps {
  /**
   * Called with every choice, the language on screen included: a quick A → B → A
   * must cancel B while it loads, and re-picking the current language can still
   * save it on an account that has none. Switching is up to the caller.
   */
  onChange: (locale: Locale) => void;
  side?: Side;
  align?: Align;
  className?: string;
}

/**
 * Button showing the current language that opens the searchable list in a
 * popover. Used where there is no account menu: the auth screens and the
 * public watch page.
 */
export function LanguagePopover({ onChange, side = 'bottom', align = 'end', className }: LanguagePopoverProps) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    setPos(null);
    if (restoreFocus) triggerRef.current?.focus();
  };

  useLayer(open, () => close(true));

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!triggerRef.current || !panelRef.current) return;
      const rect = panelRef.current.getBoundingClientRect();
      const p = computePosition(triggerRef.current.getBoundingClientRect(), { width: rect.width, height: rect.height }, side, align);
      setPos({ top: p.top, left: p.left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, side, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  /* Into the search field once the panel is placed (it is hidden until then). */
  useEffect(() => {
    if (open && pos) panelRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    // Only when the panel first gets a position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pos !== null]);

  const native = LOCALE_INFO[locale].native;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={t.language.trigger.replace('{language}', native)}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={cn(
          'inline-flex h-9 items-center gap-2 rounded-md border border-border-strong bg-surface px-2.5 text-xs font-semibold text-fg-secondary transition-colors hover:border-border-emphasis hover:text-fg aria-expanded:border-border-emphasis aria-expanded:text-fg',
          className,
        )}
      >
        <IconLanguages size={16} className="text-fg-subtle" />
        <span lang={locale}>{native}</span>
        <IconChevronDown size={14} className="text-fg-subtle" />
      </button>
      {open && (
        <Portal>
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={t.language.label}
            onKeyDown={(e) => { if (e.key === 'Tab') { e.preventDefault(); close(true); } }}
            style={{ position: 'fixed', top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
            className="z-[60] flex w-[min(18rem,calc(100vw-16px))] flex-col rounded-lg border border-border bg-surface-raised text-fg shadow-lg motion-safe:animate-fadeIn"
          >
            <LanguageList
              value={locale}
              onSelect={(next) => {
                close(true);
                onChange(next);
              }}
            />
          </div>
        </Portal>
      )}
    </>
  );
}

/** The same list in a dialog, opened from the account menu (every choice is forwarded, as above). */
export function LanguageDialog({ onClose, onChange }: { onClose: () => void; onChange: (locale: Locale) => void }) {
  const { t, locale } = useT();
  return (
    <Modal title={t.language.label} onClose={onClose} size="sm">
      <div className="px-4 pb-4 pt-2">
        <LanguageList
          value={locale}
          onSelect={(next) => {
            onClose();
            onChange(next);
          }}
        />
      </div>
    </Modal>
  );
}
