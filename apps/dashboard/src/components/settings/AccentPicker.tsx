import { useId } from 'react';
import { DEFAULT_ORG_ACCENT, HOVOD_DEFAULT_ACCENT, isCustomAccent } from '../../lib/accent.js';
import { useT } from '../../lib/i18n/index.js';
import { cn, fieldClasses, IconCheck } from '../ui/index.js';
import { HEX_RE } from './rules.js';

// The first entry is the stored default: it shows the Hovod accent.
const PRESETS = [
  DEFAULT_ORG_ACCENT,
  '#2563eb', // blue
  '#7c3aed', // violet
  '#db2777', // pink
  '#dc2626', // red
  '#ea580c', // orange
  '#16a34a', // green
  '#0891b2', // cyan
];

/**
 * Preset swatches, the native colour picker and a hex field. Everything wraps,
 * so nothing overflows on a 360 px screen. `value` is always a complete hex
 * (swatches, picker, preview); `text` is the field's own text, which may be a
 * partial colour the parent keeps in its draft so it is never saved as is.
 */
export function AccentPicker({
  value,
  text,
  showError,
  onPick,
  onText,
  onBlur,
  disabled,
}: {
  value: string;
  text: string;
  /** Show the error for an incomplete colour (after leaving the field or trying to save). */
  showError: boolean;
  onPick: (hex: string) => void;
  onText: (raw: string) => void;
  onBlur: () => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const current = value.toLowerCase();
  const invalid = showError && text !== '' && !HEX_RE.test(text);
  const isPreset = PRESETS.includes(current);

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={t.settings.presets} className="flex flex-wrap gap-2">
        {PRESETS.map((c) => {
          const selected = current === c;
          const label = c === DEFAULT_ORG_ACCENT ? t.settings.defaultColor : c;
          return (
            <button
              key={c}
              type="button"
              disabled={disabled}
              onClick={() => onPick(c)}
              aria-pressed={selected}
              aria-label={label}
              title={label}
              className={cn(
                'relative grid h-9 w-9 place-items-center rounded-md border border-black/10 transition-transform duration-150 motion-reduce:transition-none disabled:cursor-not-allowed',
                'ring-offset-2 ring-offset-surface',
                selected ? 'ring-2 ring-fg' : 'hover:scale-105',
              )}
              style={{ backgroundColor: c === DEFAULT_ORG_ACCENT ? HOVOD_DEFAULT_ACCENT : c }}
            >
              {selected && <IconCheck size={16} className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-start gap-2">
        <label
          className={cn(
            'relative grid h-[38px] w-[38px] shrink-0 cursor-pointer place-items-center overflow-hidden rounded-md border border-border-strong',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring',
            !isPreset && 'ring-2 ring-fg ring-offset-2 ring-offset-surface',
            disabled && 'cursor-not-allowed opacity-60',
          )}
          // A preset is selected: a colour wheel says "pick your own"; otherwise it shows the custom colour.
          style={isPreset
            ? { backgroundImage: 'conic-gradient(#ef4444, #f59e0b, #84cc16, #10b981, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)' }
            : { backgroundColor: current }}
          title={t.settings.customColor}
        >
          <span className="sr-only">{t.settings.customColor}</span>
          <input
            type="color"
            data-focus-ring="parent"
            disabled={disabled}
            value={isCustomAccent(current) ? current : HOVOD_DEFAULT_ACCENT}
            onChange={(e) => onPick(e.target.value.toLowerCase())}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </label>
        <div className="flex w-[8.5rem] flex-col gap-1">
          <label htmlFor={`${id}-hex`} className="sr-only">{t.settings.hexLabel}</label>
          <input
            id={`${id}-hex`}
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={7}
            disabled={disabled}
            value={text}
            placeholder={t.settings.hexPlaceholder}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-hex-error` : `${id}-hex-hint`}
            onChange={(e) => onText(e.target.value)}
            onBlur={onBlur}
            className={cn(fieldClasses, 'h-[38px] px-3 font-mono text-[13px] uppercase placeholder:normal-case')}
          />
          {invalid ? (
            <p id={`${id}-hex-error`} className="text-xs font-semibold text-danger">{t.settings.hexInvalid}</p>
          ) : (
            <p id={`${id}-hex-hint`} className="text-xs text-fg-subtle">{t.settings.hexHint}</p>
          )}
        </div>
      </div>
    </div>
  );
}
