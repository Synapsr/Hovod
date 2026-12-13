import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api.js';
import { useT } from '../lib/i18n/index.js';
import { AuthError, AuthShell, AuthSubmit, PasswordField, authLinkClass } from '../components/AuthShell.js';
import { IconCircleCheck, buttonClasses } from '../components/ui/index.js';

/** `/reset-password/:token` — the link sent by email (or printed by the CLI). */
export function ResetPasswordPage() {
  const { t } = useT();
  const { token = '' } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setError('');
    setExpired(false);
    setLoading(true);
    try {
      await api('/v1/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      setDone(true);
    } catch (err) {
      // 400/404 means the token is spent or expired — say so instead of "request failed".
      if (err instanceof ApiError && (err.status === 400 || err.status === 404 || err.status === 410)) {
        setExpired(true);
      } else {
        setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      }
    } finally {
      setLoading(false);
    }
  };

  const footer = (
    <Link to="/login" className={authLinkClass}>
      {t.password.backToSignIn}
    </Link>
  );

  if (done) {
    return (
      <AuthShell>
        <div className="text-center" data-testid="reset-done" role="status">
          <IconCircleCheck size={28} className="mx-auto mb-3 text-success" />
          <h1 className="text-[24px] leading-[30px] font-[740] tracking-[-0.02em] text-fg">{t.password.doneTitle}</h1>
          <p className="text-sm text-fg-muted mt-2">{t.password.doneBody}</p>
          <Link to="/login" replace className={buttonClasses({ variant: 'primary', className: 'w-full h-10 mt-6' })}>
            {t.auth.signIn}
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.password.resetTitle} subtitle={t.password.resetBody} footer={footer}>
      <form onSubmit={submit} className="space-y-4">
        <PasswordField
          id="password"
          label={t.password.newPassword}
          value={password}
          onChange={(e) => { setPassword(e.target.value); setMismatch(false); }}
          required
          autoFocus
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          hint={t.auth.passwordHint}
        />
        <PasswordField
          id="confirm"
          label={t.password.confirmPassword}
          value={confirm}
          onChange={(e) => { setConfirm(e.target.value); setMismatch(false); }}
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          error={mismatch ? t.password.mismatch : undefined}
        />
        {expired && (
          <AuthError message={t.password.invalidToken}>
            <Link to="/forgot-password" className={`${authLinkClass} mt-1 inline-block`}>{t.password.requestNewLink}</Link>
          </AuthError>
        )}
        {error && <AuthError message={error} />}
        <AuthSubmit loading={loading} disabled={!token}>
          {loading ? t.password.updating : t.password.updateCta}
        </AuthSubmit>
      </form>
    </AuthShell>
  );
}
