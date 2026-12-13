import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, SUBSCRIPTION_REQUIRED_EVENT, type SubscriptionRequiredDetail } from '../lib/api.js';
import { useBillingPortal, useCheckout, useEndTrial, formatDate, limitMessage } from '../lib/billing.js';
import { canOfferEndTrial, paywallTrialDays } from '../lib/trial.js';
import { resolvePlans, DEFAULT_PLAN } from '../lib/plans.js';
import { useServerConfig } from '../lib/server-config.js';
import { useT } from '../lib/i18n/index.js';
import { Modal } from './ui/index.js';
import { PlanCards } from './PlanCards.js';
import type { Entitlement, MeData, MeOrg, PlanId } from '../lib/types.js';
import { useAccountLocale } from '../lib/account-locale.js';

/** Where a would-be cloud customer is pointed when they'd rather self-host. */
export const SELF_HOST_README_URL = 'https://github.com/Synapsr/Hovod#readme';

/* ─── `GET /v1/auth/me` ──────────────────────────────────── */

/**
 * One shared query for the session. The sidebar, the settings page and this gate
 * all read the same cache entry, so the dashboard asks the API once.
 */
export const ME_QUERY_KEY = ['me'] as const;

export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () => api<MeData>('/v1/auth/me'),
    staleTime: 30_000,
  });
}

/* ─── Context ────────────────────────────────────────────── */

interface SubscriptionContextValue {
  me: MeData | null;
  /** `selfhost` whenever the API has not (yet) said otherwise — never lock a self-host install out. */
  entitlement: Entitlement;
  cloud: boolean;
  /** Refresh `/v1/auth/me`. */
  refetch: () => void;
}

const SubscriptionContext = createContext<SubscriptionContextValue>({
  me: null,
  entitlement: 'selfhost',
  cloud: false,
  refetch: () => {},
});

export function useSubscription() {
  return useContext(SubscriptionContext);
}

/* ─── Screens ────────────────────────────────────────────── */

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-fg px-4 py-12 flex items-start sm:items-center justify-center">
      <div className="w-full max-w-2xl">{children}</div>
    </div>
  );
}

function Spinner() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center" aria-busy="true">
      <div className="w-6 h-6 rounded-full border-2 border-border-strong border-t-accent animate-spin" />
    </div>
  );
}

/**
 * Shown full-page while the org has no subscription at all (`pending`), and inside
 * the read-only modal as the way back to an active plan.
 */
export function Paywall({ title, body }: { title?: string; body?: string }) {
  const { t } = useT();
  const { config } = useServerConfig();
  const { me } = useSubscription();
  const [error, setError] = useState('');
  const plans = useMemo(() => resolvePlans(config?.plans), [config]);
  // Set when the server refused the promised trial: the offer is re-worded and the
  // next click opens a paid Checkout knowingly.
  const [trialLost, setTrialLost] = useState(false);
  const checkout = useCheckout(setError, t, () => setTrialLost(true));
  const [selected, setSelected] = useState<PlanId>(me?.org.plan ?? DEFAULT_PLAN);
  // Only promise the trial when the server offers one and this org can still get it.
  const trialDays = paywallTrialDays(config, me?.org, trialLost);

  const start = (plan: PlanId) => {
    setSelected(plan);
    setError('');
    checkout.mutate({ plan, expectTrial: !!trialDays });
  };

  return (
    <div>
      <h1 className="text-xl font-semibold text-fg">{title ?? t.billing.paywallTitle}</h1>
      <p className="text-sm text-fg-muted mt-1.5">{body ?? t.billing.paywallBody}</p>

      {error && (
        <p className="mt-4 text-xs text-danger bg-danger-subtle border border-danger-border rounded-lg px-3 py-2" role="alert">
          {error}
        </p>
      )}

      <div className="mt-6">
        <PlanCards
          plans={plans}
          selected={selected}
          onSelect={start}
          ctaLabel={trialDays ? t.plans.startTrial : t.plans.selectPlan}
          pendingPlan={checkout.isPending ? checkout.variables?.plan ?? null : null}
          disabled={checkout.isPending}
          trialDays={trialDays}
        />
      </div>

      <div className="mt-6 rounded-xl border border-border/60 bg-surface/40 px-4 py-3">
        <p className="text-xs text-fg-subtle">{t.billing.paywallSelfHost}</p>
        <a
          href={SELF_HOST_README_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="text-xs font-medium text-accent-text hover:text-accent-hover transition-colors"
        >
          {t.billing.paywallSelfHostLink} →
        </a>
      </div>
    </div>
  );
}

/**
 * Sticky notice above the dashboard: a grace-period warning while Stripe retries
 * the card, or a read-only notice once the grace period is over.
 * Rendered by `DashboardLayout` so it sits above the scroll area, not over it.
 */
export function SubscriptionBanner() {
  const { t, locale } = useT();
  const { me, entitlement } = useSubscription();
  const [error, setError] = useState('');
  const portal = useBillingPortal(setError, t);

  if (entitlement !== 'grace' && entitlement !== 'readonly') return null;

  const isGrace = entitlement === 'grace';
  const deadline = me?.org.graceUntil;
  const message = isGrace
    ? (deadline
        ? t.billing.graceBanner.replace('{date}', formatDate(deadline, locale))
        : t.billing.graceBannerNoDate)
    : t.billing.readonlyBanner;

  return (
    <div
      role="status"
      data-testid="subscription-banner"
      className={`sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-xs border-b ${
        isGrace
          ? 'bg-warning-subtle border-warning-border text-warning-emphasis'
          : 'bg-danger-subtle border-danger-border text-danger-emphasis'
      }`}
    >
      <span className="flex-1 min-w-0">{error || message}</span>
      <button
        type="button"
        onClick={() => { setError(''); portal.mutate(); }}
        disabled={portal.isPending}
        className="shrink-0 h-7 px-3 font-medium rounded-lg bg-surface/60 border border-fg/10 text-fg hover:bg-surface transition-colors disabled:opacity-50"
      >
        {portal.isPending ? t.billing.opening : t.billing.manageBilling}
      </button>
    </div>
  );
}

/** A 402, with the organization it was raised for (captured then, not read later). */
interface BlockedState {
  detail: SubscriptionRequiredDetail;
  org: MeOrg | null;
}

/**
 * Modal raised by any 402 answer — quota reached, or org no longer entitled.
 * A quota hit during the free trial is lifted by starting the paid plan now
 * (the billing portal cannot end a trial), after a confirmation that names the
 * plan and the organization the 402 was for.
 */
function BlockedModal({ detail, org, onClose }: BlockedState & { onClose: () => void }) {
  const { t } = useT();
  const { refetch } = useSubscription();
  const { config } = useServerConfig();
  const planName = resolvePlans(config?.plans).find((p) => p.id === org?.plan)?.name ?? org?.plan ?? '';
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const portal = useBillingPortal(setError, t);
  const endTrial = useEndTrial(setError, (result) => {
    refetch();
    if (result.paymentPending) {
      setConfirming(false);
      setPaymentPending(true);
      return;
    }
    onClose();
  }, t);
  const canEndTrial = canOfferEndTrial(org, detail.code, paymentPending);
  const busy = portal.isPending || endTrial.isPending;
  const message = paymentPending
    ? t.billing.endTrialPaymentPending
    : confirming && org?.plan
      ? t.billing.endTrialConfirm.replace('{plan}', planName).replace('{org}', org.name)
      : detail.error || limitMessage(detail.code, t);

  return (
    <Modal title={t.billing.blockedTitle} onClose={onClose} align="center" size="sm" showHeader={false}>
      <div className="p-6" data-testid="subscription-blocked-modal">
        <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-warning-subtle border border-warning-border flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-warning">
            <rect x="1" y="4" width="22" height="16" rx="2" />
            <line x1="1" y1="10" x2="23" y2="10" />
          </svg>
        </div>
        <h2 className="text-base font-semibold text-fg text-center mb-1">{t.billing.blockedTitle}</h2>
        <p className="text-xs text-fg-subtle text-center mb-5" aria-live="polite">{message}</p>
        {error && (
          <p className="text-xs text-danger bg-danger-subtle border border-danger-border rounded-lg px-3 py-2 mb-4" role="alert">{error}</p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-sm font-medium rounded-lg text-fg-muted hover:text-fg hover:bg-surface-raised transition-colors"
          >
            {t.common.close}
          </button>
          {canEndTrial && org?.plan ? (
            <button
              type="button"
              data-testid="end-trial"
              onClick={() => {
                setError('');
                if (!confirming) { setConfirming(true); return; }
                endTrial.mutate({ orgId: org.id, plan: org.plan! });
              }}
              disabled={busy}
              className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              {endTrial.isPending ? t.common.loading : confirming ? t.billing.endTrialConfirmButton : t.billing.endTrialNow}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { setError(''); portal.mutate(); }}
              disabled={busy}
              className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              {portal.isPending ? t.billing.opening : t.billing.manageBilling}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ─── Gate ───────────────────────────────────────────────── */

/**
 * Layout route wrapped around `DashboardLayout`.
 *
 * Self-host (`entitlement: 'selfhost'`, or an API that says nothing) renders the
 * dashboard untouched — no query result may ever turn into a paywall there.
 */
export function SubscriptionGate() {
  const { data: me, isLoading, isError, refetch } = useMe();
  useAccountLocale(me?.user);
  const [blocked, setBlocked] = useState<BlockedState | null>(null);
  const meRef = useRef(me);
  meRef.current = me;

  // Any 402 from `api()` lands here, wherever it was triggered from. The org is
  // captured now: another tab may switch the session to another org meanwhile.
  useEffect(() => {
    const onBlocked = (e: Event) => {
      setBlocked({ detail: (e as CustomEvent<SubscriptionRequiredDetail>).detail, org: meRef.current?.org ?? null });
      // The entitlement almost certainly changed — pull a fresh `me`.
      refetch();
    };
    window.addEventListener(SUBSCRIPTION_REQUIRED_EVENT, onBlocked);
    return () => window.removeEventListener(SUBSCRIPTION_REQUIRED_EVENT, onBlocked);
  }, [refetch]);

  const entitlement: Entitlement = me?.org.entitlement ?? 'selfhost';

  const value = useMemo<SubscriptionContextValue>(
    () => ({ me: me ?? null, entitlement, cloud: me?.cloud === true, refetch: () => { refetch(); } }),
    [me, entitlement, refetch],
  );

  const dismiss = useCallback(() => setBlocked(null), []);

  if (isLoading && !me) return <Spinner />;

  // A failed /v1/auth/me is a transport problem, not a billing verdict.
  if (!isError && entitlement === 'pending') {
    return (
      <SubscriptionContext.Provider value={value}>
        <FullScreen>
          <div data-testid="paywall"><Paywall /></div>
        </FullScreen>
      </SubscriptionContext.Provider>
    );
  }

  return (
    <SubscriptionContext.Provider value={value}>
      <Outlet />
      {blocked && <BlockedModal detail={blocked.detail} org={blocked.org} onClose={dismiss} />}
    </SubscriptionContext.Provider>
  );
}
