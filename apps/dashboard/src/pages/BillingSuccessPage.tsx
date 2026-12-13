import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { ME_QUERY_KEY } from '../components/SubscriptionGate.js';
import { useServerConfig } from '../lib/server-config.js';
import { AuthShell } from '../components/AuthShell.js';
import { Button, Spinner, buttonClasses } from '../components/ui/index.js';
import { clearSignupIntent } from '../lib/signup-intent.js';
import { useT } from '../lib/i18n/index.js';
import type { MeData } from '../lib/types.js';

const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 30_000;

/** Passed to /videos so the dashboard can pop a welcome toast once. */
export const WELCOME_FLAG_KEY = 'hovod_welcome';

/**
 * Return leg from Stripe Checkout.
 *
 * `POST /v1/billing/sync` reads the session straight from Stripe, which removes
 * the race with the webhook; the poll after it only waits for the write to land.
 */
export function BillingSuccessPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { cloud, isLoading: configLoading } = useServerConfig();
  const sessionId = searchParams.get('session_id');

  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState('');
  const startedRef = useRef(false);

  const run = useCallback(async () => {
    setTimedOut(false);
    setError('');

    if (sessionId) {
      // Best effort: the webhook may already have done the work.
      try {
        await api('/v1/billing/sync', { method: 'POST', body: JSON.stringify({ sessionId }) });
      } catch { /* fall through to the poll — the webhook is the backstop */ }
    }

    const deadline = Date.now() + POLL_TIMEOUT_MS;
    for (;;) {
      try {
        const me = await api<MeData>('/v1/auth/me');
        queryClient.setQueryData(ME_QUERY_KEY, me);
        if (me.org.entitlement === 'active') {
          try {
            sessionStorage.setItem(WELCOME_FLAG_KEY, me.org.plan ?? '');
          } catch { /* storage unavailable — skip the toast */ }
          clearSignupIntent();
          navigate('/videos', { replace: true });
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      }
      if (Date.now() >= deadline) {
        setTimedOut(true);
        return;
      }
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  }, [sessionId, navigate, queryClient, t]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void run();
  }, [run]);

  const retry = () => {
    startedRef.current = true;
    void run();
  };

  return (
    <AuthShell>
      <div className="text-center">
        {!cloud && !configLoading ? (
          <p className="text-sm text-fg-muted">{t.billing.notAvailable}</p>
        ) : timedOut ? (
          <div data-testid="billing-success-slow" role="status">
            <h1 className="text-[20px] leading-[26px] font-[740] tracking-[-0.02em] text-fg mb-2">{t.billing.slowTitle}</h1>
            <p className="text-sm text-fg-muted">{t.billing.slowBody}</p>
            {error && <p className="text-xs text-danger mt-3" role="alert">{error}</p>}
            <div className="mt-6 flex flex-col gap-2">
              <Button variant="primary" className="h-10 w-full" onClick={retry}>{t.billing.refresh}</Button>
              <Link to="/videos" className={buttonClasses({ variant: 'ghost', className: 'h-10 w-full' })}>
                {t.billing.goToDashboard}
              </Link>
            </div>
          </div>
        ) : (
          <div data-testid="billing-success-pending" aria-busy="true" role="status">
            <Spinner size={24} className="mx-auto mb-4 text-accent-text" />
            <h1 className="text-[20px] leading-[26px] font-[740] tracking-[-0.02em] text-fg mb-2">{t.billing.successTitle}</h1>
            <p className="text-sm text-fg-muted">{t.billing.successBody}</p>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
