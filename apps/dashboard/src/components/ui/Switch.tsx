import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn.js';

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'aria-label'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Visible label. Use `hideLabel` to keep it for screen readers only. */
  label: ReactNode;
  description?: ReactNode;
  hideLabel?: boolean;
  size?: 'sm' | 'md';
}

/** On/off control with a real label (role="switch"). Clicking the label toggles it too. */
export function Switch({ checked, onCheckedChange, label, description, hideLabel = false, size = 'md', disabled, className, id: idProp, onClick, ...rest }: SwitchProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const track = size === 'sm' ? 'h-4 w-7' : 'h-5 w-9';
  const knob = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  const shift = size === 'sm' ? 'translate-x-[14px]' : 'translate-x-[18px]';
  return (
    <div className={cn('flex items-start gap-3', disabled && 'opacity-60', className)}>
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        className={cn(
          'relative mt-px inline-flex shrink-0 items-center rounded-full border border-transparent transition-colors duration-150 ease-[var(--ease-cue)] disabled:cursor-not-allowed',
          track,
          checked ? 'bg-accent' : 'bg-border-strong',
        )}
        {...rest}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented) onCheckedChange(!checked);
        }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'block rounded-full shadow-sm transition-transform duration-150 ease-[var(--ease-cue)] motion-reduce:transition-none',
            knob,
            checked ? cn(shift, 'bg-accent-foreground') : 'translate-x-[3px] bg-control-knob',
          )}
        />
      </button>
      <div className={cn('min-w-0', hideLabel && 'sr-only')}>
        <label
          id={`${id}-label`}
          htmlFor={id}
          className={cn('block text-sm font-semibold text-fg', !disabled && 'cursor-pointer')}
        >
          {label}
        </label>
        {description && <p id={`${id}-desc`} className="mt-0.5 text-xs text-fg-subtle">{description}</p>}
      </div>
    </div>
  );
}
