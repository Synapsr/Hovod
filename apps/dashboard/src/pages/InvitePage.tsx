import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../lib/api.js';
import { getUser, isLoggedIn, setToken } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { AuthError, AuthField, AuthNotice, AuthShell, AuthSubmit, PasswordField, authLinkClass } from '../components/AuthShell.js';
import { Skeleton } from '../components/ui/index.js';
import type { InvitePreview, MeData } from '../lib/types.js';

/**
 * `/invite/:token` — public. Shows which organization is inviting, then either
 * creates the account (name + password), joins with the session of the invited
 * account, or asks for that account's password. A browser signed in as someone
 * else is told which account it will end up signed in as.
 */
export function InvitePage() {
  const { t, locale } = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { token = '' } = useParams();

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { data: invite, isLoading, isError, error: loadError, refetch } = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api<InvitePreview>(`/v1/invitations/${encodeURIComponent(token)}`),
    enabled: !!token,
    retry: false,
  });

  // Who this browser is signed in as, if anyone (a 401 just means nobody). Keyed
  // by the session's account, so another sign-in in this tab is never answered
  // from the previous one's cache.
  const signedIn = isLoggedIn();
  const sessionUser = signedIn ? getUser()?.sub ?? null : null;
  const { data: me, isLoading: meLoading } = useQuery({
    queryKey: ['invite-session', sessionUser],
    queryFn: () => api<MeData>('/v1/auth/me'),
    enabled: signedIn,
    retry: false,
    staleTime: 30_000,
  });
  const currentEmail = me?.user.email ?? null;
  const sameAccount = !!invite && !!currentEmail && currentEmail.toLowerCase() === invite.email.toLowerCase();
  const otherAccount = !!invite && !!currentEmail && !sameAccount;
  const needsPassword = !!invite && !invite.requiresSignup && !sameAccount;

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const body: Record<string, string> = {};
      if (invite?.requiresSignup) {
        body.name = name;
        body.password = password;
        body.locale = locale;
      } else if (needsPassword) {
        body.password = password;
      }
      const data = await api<{ token: string }>(`/v1/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setToken(data.token);
      // The session may now be another account or organization: nothing cached
      // for the previous one (me, orgs, videos…) may carry over.
      queryClient.clear();
      navigate('/videos', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && needsPassword) {
        setError(t.invite.wrongPassword);
      } else {
        setError(err instanceof Error ? err.message : t.invite.failedAccept);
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

  if (isLoading || (signedIn && meLoading)) {
    return (
      <AuthShell title={t.invite.title}>
        <div className="space-y-3" aria-busy="true" aria-label={t.invite.loading}>
          <Skeleton className="h-4 w-2/3 mx-auto" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      </AuthShell>
    );
  }

  if (isError || !invite) {
    // A network or server failure is not an expired invitation: offer to try again.
    const network = isError && !(loadError instanceof ApiError && loadError.status >= 400 && loadError.status < 500);
    return (
      <AuthShell title={t.invite.title} footer={footer}>
        <p className="text-sm text-fg-muted text-center" data-testid="invite-invalid">{network ? t.invite.loadFailed : t.invite.invalid}</p>
        {network && (
          <p className="text-center mt-3">
            <button type="button" className={`${authLinkClass} text-sm`} onClick={() => void refetch()}>{t.common.retry}</button>
          </p>
        )}
      </AuthShell>
    );
  }

  const subtitle = invite.requiresSignup
    ? t.invite.createAccountHint
    : sameAccount
      ? t.invite.signInHint
      : t.invite.passwordHint.replace('{email}', invite.email);

  return (
    <AuthShell
      title={t.invite.joinOrg.replace('{org}', invite.orgName)}
      subtitle={subtitle}
      footer={footer}
    >
      <form onSubmit={accept} className="space-y-4" data-testid="invite-form">
        <p className="text-sm text-fg-secondary bg-surface-raised border border-border rounded-lg px-3 py-2 [overflow-wrap:anywhere]">
          {t.invite.invitedAs.replace('{email}', invite.email)}
        </p>

        {otherAccount && (
          <AuthNotice tone="warning">
            <span data-testid="invite-other-account">
              {t.invite.otherAccount.replace('{current}', currentEmail!).replace(/\{invited\}/g, invite.email)}
            </span>
          </AuthNotice>
        )}

        {invite.requiresSignup && (
          <>
            <AuthField
              id="name"
              label={t.auth.name}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={255}
              autoComplete="name"
              placeholder={t.auth.yourName}
            />
            <PasswordField
              id="password"
              label={t.auth.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              hint={t.auth.passwordHint}
            />
          </>
        )}

        {needsPassword && (
          <div>
            {/* Lets password managers file the password under the invited account. */}
            <input type="email" name="username" autoComplete="username" value={invite.email} readOnly hidden />
            <PasswordField
              id="password"
              label={t.invite.passwordOf.replace('{email}', invite.email)}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder={t.auth.yourPassword}
            />
            <div className="mt-2 text-right">
              <Link to="/forgot-password" className="text-[13px] font-semibold text-fg-muted hover:text-fg underline-offset-4 hover:underline rounded-sm">
                {t.auth.forgotPassword}
              </Link>
            </div>
          </div>
        )}

        {error && <AuthError message={error} />}

        <AuthSubmit loading={loading}>{loading ? t.invite.accepting : t.invite.accept}</AuthSubmit>
      </form>
    </AuthShell>
  );
}
