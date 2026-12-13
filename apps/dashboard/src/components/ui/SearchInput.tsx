import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type InputHTMLAttributes } from 'react';
import { cn } from './cn.js';
import { fieldClasses } from './Field.js';
import { IconSearch, IconX } from './icons.js';
import { Kbd } from './Kbd.js';
import { hasOpenLayer } from './layers.js';
import { useT } from '../../lib/i18n/index.js';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible name (the placeholder is not one). */
  label: string;
  /** Pressing "/" outside an editable field focuses this input. On by default; one per page. */
  shortcut?: boolean;
}

/** True when the key press belongs to a field the user is typing in. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
}

/**
 * Search field with a "/" shortcut hint. Escape clears the query, then leaves
 * the field. The shortcut is ignored while a dialog is open or with a modifier.
 */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { value, onValueChange, label, shortcut = true, className, placeholder, onKeyDown, onFocus, onBlur, ...rest },
  ref,
) {
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (isEditableTarget(e.target)) return;
      if (hasOpenLayer() || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcut]);

  return (
    <div className={cn('relative', className)}>
      <IconSearch size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        aria-label={label}
        aria-keyshortcuts={shortcut ? '/' : undefined}
        placeholder={placeholder}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.key !== 'Escape') return;
          if (value) {
            e.preventDefault();
            onValueChange('');
          } else {
            inputRef.current?.blur();
          }
        }}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        className={cn(fieldClasses, 'h-[38px] pl-9 pr-10 [&::-webkit-search-cancel-button]:appearance-none')}
        {...rest}
      />
      <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
        {value ? (
          <button
            type="button"
            onClick={() => { onValueChange(''); inputRef.current?.focus(); }}
            aria-label={t.ui.clearSearch}
            className="flex h-6 w-6 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-raised hover:text-fg"
          >
            <IconX size={14} />
          </button>
        ) : (
          shortcut && !focused && <Kbd aria-hidden="true">/</Kbd>
        )}
      </span>
    </div>
  );
});
