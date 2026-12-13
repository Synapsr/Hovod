import type { ReactNode } from 'react';
import { HovodLogo } from './HovodLogo.js';
import { LanguagePopover } from './LanguagePicker.js';
import { useLanguageChoice } from '../lib/account-locale.js';

/** The Hovod mark used on every logged-out page. */
export function AuthLogo() {
  return (
    <div className="flex justify-center mb-8 text-fg">
      <HovodLogo className="h-9 w-auto" />
    </div>
  );
}

/**
 * Centred card layout shared by sign-in, sign-up, password reset and invitation
 * pages, so they line up pixel for pixel whichever one the user lands on.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  width = 'sm',
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: 'sm' | 'lg';
}) {
  const chooseLanguage = useLanguageChoice();
  return (
    <div className="relative min-h-screen bg-background flex items-center justify-center px-4 pb-10 pt-16 sm:pt-10">
      {/* Before sign-in the language is this browser's; it becomes the account's at sign-up. */}
      <div className="absolute right-4 top-4">
        <LanguagePopover onChange={(next) => { void chooseLanguage(next); }} />
      </div>
      <div className={width === 'lg' ? 'w-full max-w-3xl' : 'w-full max-w-sm'}>
        <AuthLogo />
        <div className="bg-surface/60 border border-border/60 rounded-2xl p-6">
          <h1 className="text-section font-bold text-fg text-center mb-1">{title}</h1>
          {subtitle && <p className="text-sm text-fg-subtle text-center mb-6">{subtitle}</p>}
          {children}
        </div>
        {footer && <div className="text-center text-sm text-fg-subtle mt-5">{footer}</div>}
      </div>
    </div>
  );
}

/** Text input with the dashboard's field styling. */
export function AuthField({
  id,
  label,
  ...input
}: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-fg-muted mb-1.5">{label}</label>
      <input
        id={id}
        {...input}
        className="w-full h-10 px-3 text-sm bg-surface-raised/60 border border-border-strong rounded-lg text-fg placeholder-fg-faint outline-none focus:border-focus-ring transition-colors"
      />
    </div>
  );
}

export function AuthError({ message }: { message: string }) {
  return (
    <p className="text-xs text-danger bg-danger-subtle border border-danger-border rounded-lg px-3 py-2" role="alert">
      {message}
    </p>
  );
}

export function AuthSubmit({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="submit"
      {...props}
      className="w-full h-10 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-1"
    >
      {children}
    </button>
  );
}
