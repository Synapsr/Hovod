import { forwardRef, useId, useState, type ReactNode } from 'react';
import { HovodLogo } from './HovodLogo.js';
import { LanguagePopover } from './LanguagePicker.js';
import { useLanguageChoice, type AccountLocaleTarget } from '../lib/account-locale.js';
import { useT } from '../lib/i18n/index.js';
import { Button, IconCircleAlert, IconInfo, Input, cn, type ButtonProps, type InputProps } from './ui/index.js';

/** The Hovod mark used on every logged-out page. */
export function AuthLogo() {
  return (
    <div className="flex justify-center mb-8 text-fg">
      <HovodLogo className="h-9 w-auto" />
    </div>
  );
}

/**
 * The interface language picker of the logged-out pages. Before sign-in the
 * language is this browser's; it becomes the account's at sign-up. Signed in
 * (the paywall), pass `account` so the choice is saved on it.
 */
export function AuthLanguagePicker({ account }: { account?: AccountLocaleTarget }) {
  const chooseLanguage = useLanguageChoice();
  return <LanguagePopover side="top" align="center" onChange={(next) => { void chooseLanguage(next, account); }} />;
}

/**
 * Centred card layout shared by sign-in, sign-up, password reset, invitation
 * and checkout pages, so they line up pixel for pixel whichever one the user
 * lands on. The language picker sits in the footer, under the card.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  width = 'sm',
  header,
}: {
  title?: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Line under the card ("Already have an account? Sign in"). */
  footer?: ReactNode;
  width?: 'sm' | 'md' | 'lg';
  /** Replaces the centred logo (the paywall puts its account bar there). */
  header?: ReactNode;
}) {
  const maxWidth = width === 'lg' ? 'max-w-4xl' : width === 'md' ? 'max-w-xl' : 'max-w-[400px]';
  return (
    <div className="min-h-screen bg-background text-fg flex flex-col">
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 pt-10 pb-6 sm:py-12">
        <div className={cn('w-full', maxWidth)}>
          {header ?? <AuthLogo />}
          <div className="bg-surface border border-border rounded-xl p-5 sm:p-8 shadow-sm">
            {title && (
              <h1 className="text-[24px] leading-[30px] font-[740] tracking-[-0.02em] text-fg text-center">{title}</h1>
            )}
            {subtitle && <p className="text-sm text-fg-muted text-center mt-2 mb-6">{subtitle}</p>}
            {title && !subtitle && <div className="mb-6" />}
            {children}
          </div>
          {footer && <div className="text-center text-sm text-fg-muted mt-5">{footer}</div>}
        </div>
      </main>
      <footer className="flex justify-center px-4 pb-6">
        <AuthLanguagePicker />
      </footer>
    </div>
  );
}

/** Text input with the kit's field styling and a visible label. */
export const AuthField = forwardRef<HTMLInputElement, InputProps & { id: string; label: string }>(function AuthField(
  { className, ...props },
  ref,
) {
  return <Input ref={ref} className={cn('h-10', className)} {...props} />;
});

function IconEye({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function IconEyeOff({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.97 0 8.88 3.06 9.94 6.65a1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49" />
      <path d="M14.08 14.16a3 3 0 0 1-4.24-4.24" />
      <path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14" />
      <path d="m2 2 20 20" />
    </svg>
  );
}

export function IconLock({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="shrink-0">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

/**
 * Password input with a show / hide toggle. The toggle is a real button with
 * a pressed state; keyboard users reach it right after the field.
 */
export function PasswordField({ id, label, ...props }: Omit<InputProps, 'type' | 'trailing'> & { id: string; label: string }) {
  const { t } = useT();
  const [visible, setVisible] = useState(false);
  return (
    <AuthField
      id={id}
      label={label}
      type={visible ? 'text' : 'password'}
      // Never let a browser offer to translate or autocorrect a visible password.
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      {...props}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-controls={id}
          aria-label={visible ? t.auth.hidePassword : t.auth.showPassword}
          title={visible ? t.auth.hidePassword : t.auth.showPassword}
          className="grid h-8 w-8 place-items-center rounded-md text-fg-subtle hover:text-fg hover:bg-surface-raised transition-colors"
        >
          {visible ? <IconEyeOff /> : <IconEye />}
        </button>
      }
    />
  );
}

/** Error under a form; `children` can carry an action (a link to sign in instead). */
export function AuthError({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div className="flex gap-2 text-sm text-danger-emphasis bg-danger-subtle border border-danger-border rounded-lg px-3 py-2.5" role="alert">
      <IconCircleAlert size={16} className="mt-0.5 text-danger" />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p>{message}</p>
        {children}
      </div>
    </div>
  );
}

/** A neutral note above or inside a form. */
export function AuthNotice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' }) {
  const id = useId();
  return (
    <div
      id={id}
      role="status"
      className={cn(
        'flex gap-2 text-sm rounded-lg px-3 py-2.5 border',
        tone === 'warning'
          ? 'text-warning-emphasis bg-warning-subtle border-warning-border'
          : 'text-fg-secondary bg-surface-raised border-border',
      )}
    >
      <IconInfo size={16} className={cn('mt-0.5', tone === 'warning' ? 'text-warning' : 'text-accent-text')} />
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </div>
  );
}

export function AuthSubmit({ children, className, ...props }: ButtonProps) {
  return (
    <Button type="submit" variant="primary" className={cn('w-full h-10 mt-1', className)} {...props}>
      {children}
    </Button>
  );
}

/** Link styled like the rest of the auth footers. */
export const authLinkClass = 'font-semibold text-accent-text hover:underline underline-offset-4 rounded-sm';
