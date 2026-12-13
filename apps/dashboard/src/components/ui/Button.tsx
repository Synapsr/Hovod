import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cn } from './cn.js';
import { Spinner } from './Spinner.js';
import { Tooltip } from './Tooltip.js';
import type { Side } from './portal.js';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';
export type ButtonSize = 'sm' | 'md';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-foreground border border-transparent shadow-sm hover:bg-accent-hover',
  secondary: 'bg-surface-raised text-fg border border-border shadow-sm hover:bg-surface-hover hover:border-border-hover',
  ghost: 'bg-transparent text-fg-muted border border-transparent hover:bg-surface-raised hover:text-fg',
  danger: 'bg-danger-solid text-danger-foreground border border-transparent shadow-sm hover:bg-danger-hover',
  link: 'bg-transparent text-accent-text border-0 underline-offset-4 hover:underline',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 gap-1.5 text-[13px] rounded-md',
  md: 'h-[38px] px-3.5 gap-2 text-sm rounded-md',
};

/** Shared look, also used by links styled as buttons. */
export function buttonClasses({ variant = 'secondary', size = 'md', className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    'inline-flex items-center justify-center whitespace-nowrap font-[650] leading-none select-none',
    'transition-[background-color,border-color,color,box-shadow,transform] duration-100 ease-[var(--ease-cue)]',
    'active:translate-y-px motion-reduce:active:translate-y-0 motion-reduce:transition-none',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    VARIANTS[variant],
    variant === 'link' ? 'h-auto px-0 gap-1.5 text-sm rounded-sm' : SIZES[size],
    className,
  );
}

/**
 * While loading, the button stays focusable (aria-disabled instead of disabled),
 * so pressing Enter on it does not drop keyboard focus to the page.
 */
function busyProps(loading: boolean, disabled: boolean | undefined, onClick: ((e: MouseEvent<HTMLButtonElement>) => void) | undefined) {
  return {
    disabled: disabled && !loading ? true : undefined,
    'aria-disabled': loading || undefined,
    'aria-busy': loading || undefined,
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      if (loading) {
        e.preventDefault();
        return;
      }
      onClick?.(e);
    },
  };
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, keeps the width and blocks clicks. */
  loading?: boolean;
  /** Icon before the label (16 px). */
  icon?: ReactNode;
  /** Icon after the label. */
  trailingIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, trailingIcon, className, children, disabled, type = 'button', onClick, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClasses({ variant, size, className })}
      {...rest}
      {...busyProps(loading, disabled, onClick)}
    >
      {loading ? <Spinner size={size === 'sm' ? 14 : 16} /> : icon}
      {children}
      {!loading && trailingIcon}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  /** Accessible name, also shown as the tooltip. Required: an icon alone names nothing. */
  label: string;
  icon: ReactNode;
  variant?: Exclude<ButtonVariant, 'link'>;
  size?: ButtonSize;
  /** Where the tooltip opens. */
  tooltipSide?: Side;
  /** Turn the tooltip off when the label is already visible next to the button. */
  tooltip?: boolean;
  loading?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = 'ghost', size = 'md', tooltipSide = 'top', tooltip = true, loading = false, className, type = 'button', disabled, onClick, ...rest },
  ref,
) {
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={buttonClasses({
        variant,
        size,
        className: cn(size === 'sm' ? 'w-8 px-0' : 'w-[38px] px-0', className),
      })}
      {...rest}
      {...busyProps(loading, disabled, onClick)}
    >
      {loading ? <Spinner size={16} /> : icon}
    </button>
  );
  if (!tooltip) return button;
  return (
    <Tooltip content={label} side={tooltipSide} labelOnly>
      {button}
    </Tooltip>
  );
});
