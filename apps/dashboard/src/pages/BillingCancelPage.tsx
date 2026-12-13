import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCheckout } from '../lib/billing.js';
import { DEFAULT_PLAN, resolvePlans, toPlanId } from '../lib/plans.js';
import { useServerConfig } from '../lib/server-config.js';
import { isLoggedIn, logout } from '../lib/auth.js';
import { checkoutCurrencyFor, planInCurrency, readSignupIntent } from '../lib/signup-intent.js';
import { AuthError, AuthShell, authLinkClass } from '../components/AuthShell.js';
import { PlanCards } from '../components/PlanCards.js';
import { buttonClasses } from '../components/ui/index.js';
import { SELF_HOST_README_URL } from '../components/SubscriptionGate.js';
import { useT } from '../lib/i18n/index.js';
import type { PlanId } from '../lib/types.js';

/** `cancel_url` of the Stripe Checkout session — nothing was charged. */
export function BillingCancelPage() {
  const { t } = useT();
  const [searchParams] = useSearchParams();
  const { config, cloud, isLoading } = useServerConfig();
  const [error, setError] = useState('');
  const [intent] = useState(readSignupIntent);
  const plans = useMemo(() => resolvePlans(config?.plans), [config]);
  const shownPlans = useMemo(() => plans.map((p) => planInCurrency(p, intent.currency)), [plans, intent.currency]);
  const [selected, setSelected] = useState<PlanId>(() => toPlanId(searchParams.get('plan')) ?? intent.plan ?? DEFAULT_PLAN);
  const checkout = useCheckout(setError, t);
  const signedIn = isLoggedIn();

  const restart = (plan: PlanId) => {
    setSelected(plan);
    setError('');
    checkout.mutate({ plan, currency: checkoutCurrencyFor(plans.find((p) => p.id === plan), intent.currency) });
  };

  if (!cloud && !isLoading) {
    return (
      <AuthShell>
        <p className="text-sm text-fg-muted text-center">{t.billing.notAvailable}</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={t.billing.cancelTitle}
      subtitle={signedIn ? `${t.billing.cancelBody} ${t.billing.cancelAccountKept}` : t.billing.cancelBody}
      width="md"
      footer={
        signedIn ? (
          <span className="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Link to="/videos" className={authLinkClass}>{t.billing.backToDashboard}</Link>
            <button type="button" onClick={logout} className={authLinkClass}>{t.nav.signOut}</button>
          </span>
        ) : undefined
      }
    >
      {error && <div className="mb-4"><AuthError message={error} /></div>}

      {signedIn ? (
        <PlanCards
          plans={shownPlans}
          selected={selected}
          onSelect={restart}
          ctaLabel={t.billing.retryCheckout}
          pendingPlan={checkout.isPending ? checkout.variables?.plan ?? null : null}
          disabled={checkout.isPending}
        />
      ) : (
        // Without a session there is no organization to check out for: sign in first.
        <Link to={`/login?from=${encodeURIComponent('/billing/cancel')}`} className={buttonClasses({ variant: 'primary', className: 'h-10 w-full' })}>
          {t.billing.signInToRestart}
        </Link>
      )}

      <div className="mt-6 rounded-lg border border-border bg-surface-raised px-4 py-3">
        <p className="text-xs text-fg-muted">{t.billing.paywallSelfHost}</p>
        <a
          href={SELF_HOST_README_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="text-xs font-semibold text-accent-text hover:underline underline-offset-4"
        >
          {t.billing.selfHostDocs} →
        </a>
      </div>
    </AuthShell>
  );
}
