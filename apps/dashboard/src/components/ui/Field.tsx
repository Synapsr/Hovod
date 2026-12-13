import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn.js';
import { IconChevronDown } from './icons.js';

/** Base look of text fields, selects and text areas. */
export const fieldClasses = cn(
  'w-full rounded-md border border-border-strong bg-surface text-sm text-fg placeholder:text-fg-faint',
  'transition-[border-color,box-shadow] duration-150 ease-[var(--ease-cue)]',
  'hover:border-border-emphasis',
  'focus:outline-none focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/30',
  'disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-surface-raised/50',
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:ring-danger/30',
);

interface FieldOwnProps {
  /** Visible label. Without it, pass an `aria-label`. */
  label?: ReactNode;
  /** Help text under the field. */
  hint?: ReactNode;
  /** Error message; marks the field invalid. */
  error?: ReactNode;
  /** Small tag next to the label, e.g. "optional". */
  tag?: ReactNode;
  /** Classes for the wrapper (label + field + messages). */
  wrapperClassName?: string;
}

interface FieldFrameProps extends FieldOwnProps {
  id: string;
  children: ReactNode;
}

function FieldFrame({ id, label, hint, error, tag, wrapperClassName, children }: FieldFrameProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', wrapperClassName)}>
      {label && (
        <label htmlFor={id} className="block text-sm font-semibold text-fg">
          {label}
          {tag && <span className="ml-2 text-xs font-medium text-fg-subtle">{tag}</span>}
        </label>
      )}
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs text-fg-subtle">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-xs font-semibold text-danger">{error}</p>}
    </div>
  );
}

function describedBy(id: string, hint: ReactNode, error: ReactNode, extra?: string) {
  return [error ? `${id}-error` : hint ? `${id}-hint` : null, extra].filter(Boolean).join(' ') || undefined;
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldOwnProps {
  /** Element drawn inside the field on the left (an icon). */
  leading?: ReactNode;
  /** Element drawn inside the field on the right (a hint, a button). */
  trailing?: ReactNode;
  inputSize?: 'sm' | 'md';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, tag, wrapperClassName, leading, trailing, inputSize = 'md', id: idProp, className, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const input = (
    <div className="relative">
      {leading && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle">{leading}</span>}
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy(id, hint, error, rest['aria-describedby'])}
        className={cn(
          fieldClasses,
          inputSize === 'sm' ? 'h-8 px-2.5' : 'h-[38px] px-3',
          leading ? 'pl-9' : '',
          trailing ? 'pr-10' : '',
          className,
        )}
        {...rest}
      />
      {trailing && <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">{trailing}</span>}
    </div>
  );
  if (!label && !hint && !error) return input;
  return <FieldFrame id={id} label={label} hint={hint} error={error} tag={tag} wrapperClassName={wrapperClassName}>{input}</FieldFrame>;
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldOwnProps {}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, tag, wrapperClassName, id: idProp, className, rows = 4, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const field = (
    <textarea
      ref={ref}
      id={id}
      rows={rows}
      aria-invalid={error ? true : rest['aria-invalid']}
      aria-describedby={describedBy(id, hint, error, rest['aria-describedby'])}
      className={cn(fieldClasses, 'min-h-[76px] px-3 py-2 leading-5 resize-y', className)}
      {...rest}
    />
  );
  if (!label && !hint && !error) return field;
  return <FieldFrame id={id} label={label} hint={hint} error={error} tag={tag} wrapperClassName={wrapperClassName}>{field}</FieldFrame>;
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldOwnProps {
  selectSize?: 'sm' | 'md';
}

/** Native select (keyboard, screen readers and mobile pickers for free), restyled. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, tag, wrapperClassName, selectSize = 'md', id: idProp, className, children, ...rest },
  ref,
) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const field = (
    <div className="relative">
      <select
        ref={ref}
        id={id}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={describedBy(id, hint, error, rest['aria-describedby'])}
        className={cn(fieldClasses, 'appearance-none pr-9 cursor-pointer', selectSize === 'sm' ? 'h-8 pl-2.5' : 'h-[38px] pl-3', className)}
        {...rest}
      >
        {children}
      </select>
      <IconChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
    </div>
  );
  if (!label && !hint && !error) return field;
  return <FieldFrame id={id} label={label} hint={hint} error={error} tag={tag} wrapperClassName={wrapperClassName}>{field}</FieldFrame>;
});
