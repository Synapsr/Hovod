import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { isLoggedIn, setToken } from '../lib/auth.js';
import { isLocale, useT } from '../lib/i18n/index.js';
import { intentQuery, readSignupIntent } from '../lib/signup-intent.js';
import { AuthError, AuthField, AuthNotice, AuthShell, AuthSubmit, PasswordField, authLinkClass } from './AuthShell.js';

/** Only allow same-origin, absolute in-app paths from ?from= (no open redirect). */
export function safeRedirect(from: string | null): string {
  if (!from) return '/videos';
  if (!from.startsWith('/') || from.startsWith('//')) return '/videos';
  if (from.startsWith('/login')) return '/videos';
  return from;
}

/** Router state the sign-up page passes when the email already has an account. */
export interface LoginState {
  email?: string;
  /** The account exists but its subscription was never paid: say what signing in is for. */
  finishCheckout?: boolean;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Rendered in place of a protected page (no redirect happened): come back to that page.
  const here = location.pathname === '/login' ? null : location.pathname + location.search;
  const target = safeRedirect(searchParams.get('from') ?? here);
  const state = (location.state ?? {}) as LoginState;
  const [email, setEmail] = useState(state.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { t, locale, setLocale } = useT();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api<{ token: string; user: { locale?: string | null } }>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      // The language saved on the account follows the user to this device.
      if (isLocale(data.user?.locale) && data.user.locale !== locale) await setLocale(data.user.locale);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  };

  // Someone who is already signed in has nothing to do here.
  if (isLoggedIn()) return <Navigate to={target} replace />;

  return (
    <AuthShell
      title={t.auth.signIn}
      subtitle={t.auth.enterCredentials}
      footer={
        <>
          {t.auth.noAccount}{' '}
          {/* The plan and currency the site link asked for go along to sign-up. */}
          <Link to={`/signup${intentQuery(readSignupIntent())}`} className={authLinkClass}>
            {t.auth.signUp}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {state.finishCheckout && <AuthNotice>{t.auth.signInToFinish}</AuthNotice>}
        <AuthField
          id="email"
          label={t.auth.email}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          inputMode="email"
          autoFocus={!state.email}
          placeholder={t.auth.emailPlaceholder}
        />
        <div>
          <PasswordField
            id="password"
            label={t.auth.password}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="current-password"
            autoFocus={!!state.email}
            placeholder={t.auth.yourPassword}
          />
          <div className="mt-2 text-right">
            <Link to="/forgot-password" className="text-[13px] font-semibold text-fg-muted hover:text-fg underline-offset-4 hover:underline rounded-sm">
              {t.auth.forgotPassword}
            </Link>
          </div>
        </div>

        {error && <AuthError message={error} />}

        <AuthSubmit loading={loading}>{loading ? t.auth.signingIn : t.auth.signIn}</AuthSubmit>
      </form>
    </AuthShell>
  );
}
