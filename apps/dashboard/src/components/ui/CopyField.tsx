import { useEffect, useId, useRef, useState } from 'react';
import { cn } from './cn.js';
import { fieldClasses } from './Field.js';
import { IconCheck, IconCopy } from './icons.js';
import { useT } from '../../lib/i18n/index.js';

export interface CopyFieldProps {
  label: string;
  value: string;
  /** Hide the visible label (it stays the accessible name). */
  hideLabel?: boolean;
  /** Called after a successful copy. */
  onCopy?: () => void;
  className?: string;
}

/** Copy text to the clipboard, with a fallback for non-secure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Read-only value (an ID, a URL, embed code) with a copy button. The value is a
 * real read-only input, so it can also be selected by hand; the result of the
 * copy is announced.
 */
export function CopyField({ label, value, hideLabel = false, onCopy, className }: CopyFieldProps) {
  const { t } = useT();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(value);
    setState(ok ? 'copied' : 'failed');
    if (ok) onCopy?.();
    else inputRef.current?.select();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), ok ? 2000 : 5000);
  };

  return (
    <div className={className}>
      <label htmlFor={id} className={cn('mb-1.5 block text-xs font-semibold text-fg-subtle', hideLabel && 'sr-only')}>{label}</label>
      <div className="flex items-stretch gap-2">
        <input
          ref={inputRef}
          id={id}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          spellCheck={false}
          className={cn(fieldClasses, 'h-[38px] min-w-0 flex-1 truncate px-3 font-mono text-[13px] text-fg-secondary')}
        />
        <button
          type="button"
          onClick={copy}
          aria-label={t.ui.copyValue.replace('{label}', label)}
          className={cn(
            'inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-md border px-3 text-[13px] font-[650] shadow-sm transition-colors duration-150',
            state === 'copied'
              ? 'border-success-border bg-success-subtle text-success'
              : 'border-border bg-surface-raised text-fg hover:bg-surface-hover hover:border-border-hover',
          )}
        >
          {state === 'copied' ? <IconCheck size={15} /> : <IconCopy size={15} />}
          <span aria-hidden="true">{state === 'copied' ? t.common.copied : t.common.copy}</span>
        </button>
      </div>
      <p role="status" className={cn('text-xs', state === 'failed' ? 'mt-1.5 font-semibold text-danger' : 'sr-only')}>
        {state === 'copied' ? t.ui.copiedToClipboard : state === 'failed' ? t.ui.copyFailed : ''}
      </p>
    </div>
  );
}
