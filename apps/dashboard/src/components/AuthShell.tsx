import type { ReactNode } from 'react';

/** The Hovod mark used on every logged-out page. */
export function AuthLogo() {
  return (
    <div className="flex justify-center mb-8">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-accent text-accent-foreground flex items-center justify-center" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <path d="M3 1v12l9.5-6z" />
          </svg>
        </div>
        <span className="text-lg font-semibold tracking-tight text-fg">Hovod</span>
      </div>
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
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-10">
      <div className={width === 'lg' ? 'w-full max-w-3xl' : 'w-full max-w-sm'}>
        <AuthLogo />
        <div className="bg-surface/60 border border-border/60 rounded-2xl p-6">
          <h1 className="text-lg font-semibold text-fg text-center mb-1">{title}</h1>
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
        className="w-full h-10 px-3 text-sm bg-surface-raised/60 border border-border-strong/60 rounded-lg text-fg-body placeholder-fg-faint outline-none focus:border-focus-ring/60 transition-colors"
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
