import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn.js';
import { IconCheck } from './icons.js';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: ReactNode;
  description?: ReactNode;
  hideLabel?: boolean;
}

/** Native checkbox (form semantics, keyboard) drawn with the theme tokens. */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, hideLabel = false, id: idProp, className, disabled, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <div className={cn('flex items-start gap-2.5', disabled && 'opacity-60', className)}>
      <span className="relative mt-0.5 inline-flex h-4 w-4 shrink-0">
        <input
          ref={ref}
          id={id}
          type="checkbox"
          disabled={disabled}
          aria-describedby={description ? `${id}-desc` : undefined}
          className={cn(
            'peer h-4 w-4 appearance-none rounded-xs border border-border-strong bg-surface transition-colors duration-150',
            'checked:border-accent checked:bg-accent hover:border-border-emphasis checked:hover:border-accent-hover checked:hover:bg-accent-hover',
            'disabled:cursor-not-allowed',
            !disabled && 'cursor-pointer',
          )}
          {...rest}
        />
        <IconCheck size={12} strokeWidth={3} className="pointer-events-none absolute left-0.5 top-0.5 hidden text-accent-foreground peer-checked:block" />
      </span>
      <div className={cn('min-w-0', hideLabel && 'sr-only')}>
        <label htmlFor={id} className={cn('block text-sm font-medium text-fg-secondary', !disabled && 'cursor-pointer')}>{label}</label>
        {description && <p id={`${id}-desc`} className="mt-0.5 text-xs text-fg-subtle">{description}</p>}
      </div>
    </div>
  );
});
