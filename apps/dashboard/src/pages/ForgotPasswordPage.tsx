import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useServerConfig } from '../lib/server-config.js';
import { useT } from '../lib/i18n/index.js';
import { AuthError, AuthField, AuthShell, AuthSubmit, authLinkClass } from '../components/AuthShell.js';
import { IconCheck, IconCircleCheck, IconCopy, Skeleton, copyText } from '../components/ui/index.js';

/** The reset command of the all-in-one image (`hovod` is the container name used by the docs). */
export function resetCommand(email: string): string {
  return `docker exec hovod hovod-cli reset-password ${email.trim() || '<email>'}`;
}

/**
 * `/forgot-password` — available in both modes. The API always answers 200 so the
 * page can never be used to probe which addresses have an account. A server that
 * cannot send email shows how an administrator creates the link instead of a
 * form that would only pretend to send one.
 */
export function ForgotPasswordPage() {
  const { t } = useT();
  const { emailEnabled, isLoading } = useServerConfig();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/v1/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
    } finally {
      setLoading(false);
    }
  };

  const footer = (
    <Link to="/login" className={authLinkClass}>
      {t.password.backToSignIn}
    </Link>
  );

  if (isLoading) {
    return (
      <AuthShell title={t.password.forgotTitle} footer={footer}>
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-4 w-3/4 mx-auto" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      </AuthShell>
    );
  }

  if (!emailEnabled) {
    return (
      <AuthShell title={t.password.forgotTitle} subtitle={t.password.noEmailTitle} footer={footer}>
        <div className="space-y-4" data-testid="reset-cli-hint">
          <p className="text-sm text-fg-secondary">{t.password.noEmailBody}</p>
          <AuthField
            id="email"
            label={t.password.noEmailYourEmail}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            inputMode="email"
            placeholder={t.auth.emailPlaceholder}
          />
          <CommandBlock label={t.password.noEmailCommand} command={resetCommand(email)} />
          <p className="text-xs text-fg-subtle leading-relaxed [overflow-wrap:anywhere]">{t.password.noEmailHint}</p>
        </div>
      </AuthShell>
    );
  }

  if (sent) {
    return (
      <AuthShell footer={footer}>
        <div className="text-center" data-testid="forgot-sent" role="status">
          <IconCircleCheck size={28} className="mx-auto mb-3 text-success" />
          <h1 className="text-[24px] leading-[30px] font-[740] tracking-[-0.02em] text-fg">{t.password.sentTitle}</h1>
          <p className="text-sm text-fg-muted mt-2 [overflow-wrap:anywhere]">{t.password.sentBody.replace('{email}', email)}</p>
          <p className="text-xs text-fg-subtle mt-4">{t.password.sentHelp}</p>
          <button type="button" onClick={() => setSent(false)} className={`${authLinkClass} mt-3 text-sm`}>
            {t.password.tryAnotherEmail}
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.password.forgotTitle} subtitle={t.password.forgotBody} footer={footer}>
      <form onSubmit={submit} className="space-y-4">
        <AuthField
          id="email"
          label={t.auth.email}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
          autoComplete="email"
          inputMode="email"
          placeholder={t.auth.emailPlaceholder}
        />
        {error && <AuthError message={error} />}
        <AuthSubmit loading={loading}>{loading ? t.password.sending : t.password.sendLink}</AuthSubmit>
      </form>
    </AuthShell>
  );
}

/** A shell command shown whole (wrapped, never cut off), with a copy button. */
function CommandBlock({ label, command }: { label: string; command: string }) {
  const { t } = useT();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(command);
    setState(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), ok ? 2000 : 5000);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-fg-subtle">{label}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={t.ui.copyValue.replace('{label}', label)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2.5 text-[13px] font-[650] text-fg hover:bg-surface-hover transition-colors"
        >
          {state === 'copied' ? <IconCheck size={15} className="text-success" /> : <IconCopy size={15} />}
          <span aria-hidden="true">{state === 'copied' ? t.common.copied : t.common.copy}</span>
        </button>
      </div>
      <pre className="rounded-md border border-border-strong bg-background px-3 py-2.5 font-mono text-[13px] leading-5 text-fg-secondary whitespace-pre-wrap [overflow-wrap:anywhere]">
        <code>{command}</code>
      </pre>
      <p role="status" className={state === 'failed' ? 'mt-1.5 text-xs font-semibold text-danger' : 'sr-only'}>
        {state === 'copied' ? t.ui.copiedToClipboard : state === 'failed' ? t.ui.copyFailed : ''}
      </p>
    </div>
  );
}
