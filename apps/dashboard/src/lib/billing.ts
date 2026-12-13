import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from './api.js';
import type { MeOrg, PlanId } from './types.js';
import type { Translations } from './i18n/index.js';

/** Both the signup and the checkout endpoints hand back a Stripe URL — under either name. */
interface RedirectResponse {
  url?: string;
  checkoutUrl?: string;
}

function redirectTo(res: RedirectResponse): void {
  const url = res.checkoutUrl ?? res.url;
  if (url) window.location.href = url;
}

/**
 * `POST /v1/billing/checkout { plan, expectTrial, currency? }` — creates a Stripe Checkout
 * session for the current org and leaves the SPA. Returns a pending state so the
 * button can be disabled while the browser is on its way out. When the page
 * promised a free trial the server can no longer give, it answers 409
 * `trial_unavailable` instead of silently opening a paid Checkout:
 * `onTrialUnavailable` lets the page re-word the offer before the next click.
 */
export function useCheckout(onError: (message: string) => void, t: Translations, onTrialUnavailable?: () => void) {
  return useMutation({
    mutationFn: ({ plan, expectTrial, currency }: { plan: PlanId; expectTrial?: boolean; currency?: string }) =>
      api<RedirectResponse>('/v1/billing/checkout', { method: 'POST', body: JSON.stringify({ plan, expectTrial, ...(currency ? { currency } : {}) }) }),
    onSuccess: redirectTo,
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'trial_unavailable' && onTrialUnavailable) {
        onTrialUnavailable();
        onError(t.billing.trialUnavailable);
        return;
      }
      onError(err instanceof Error ? err.message : t.billing.failedCheckout);
    },
  });
}

/** `POST /v1/billing/portal` — Stripe customer portal (plan change, card, invoices). */
export function useBillingPortal(onError: (message: string) => void, t: Translations) {
  return useMutation({
    mutationFn: () => api<RedirectResponse>('/v1/billing/portal', { method: 'POST' }),
    onSuccess: redirectTo,
    onError: (err) => onError(err instanceof Error ? err.message : t.billing.failedPortal),
  });
}

/** The organization (and plan) the early-charge confirmation was shown for. */
export interface EndTrialTarget {
  orgId: string;
  plan: PlanId;
}

export interface EndTrialResult {
  orgId: string;
  status: string | null;
  /** The first invoice failed or needs authentication: the card must be fixed in the portal. */
  paymentPending: boolean;
}

/**
 * `POST /v1/billing/orgs/:orgId/end-trial { plan }` — start the paid plan now
 * instead of at the end of the free trial, which lifts the trial quotas. The
 * org is the one captured when the limit dialog opened, never whichever org the
 * session switched to since. Stays in the SPA.
 */
export function useEndTrial(onError: (message: string) => void, onDone: (result: EndTrialResult) => void, t: Translations) {
  return useMutation({
    mutationFn: (target: EndTrialTarget) =>
      api<EndTrialResult>(`/v1/billing/orgs/${encodeURIComponent(target.orgId)}/end-trial`, {
        method: 'POST',
        body: JSON.stringify({ plan: target.plan }),
      }),
    onSuccess: onDone,
    onError: (err) => onError(err instanceof Error ? err.message : t.billing.failedEndTrial),
  });
}

/* ─── Presentation helpers ───────────────────────────────── */

export function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatStorageGb(bytes: number): number {
  return Math.round((bytes / 1_000_000_000) * 10) / 10;
}

export type SubscriptionChip = { label: string; className: string };

/**
 * The chip next to the plan name in Settings. `cancelAtPeriodEnd` wins over a
 * plain "active" — a subscription that is running out is not the same thing.
 */
export function subscriptionChip(org: MeOrg, t: Translations): SubscriptionChip {
  const status = org.subscriptionStatus;
  if (status === 'past_due' || status === 'unpaid') {
    return { label: t.billing.statusPastDue, className: 'text-warning bg-warning-subtle border-warning-border' };
  }
  if (status === 'canceled' || org.entitlement === 'readonly') {
    return { label: t.billing.statusCanceled, className: 'text-danger bg-danger-subtle border-danger-border' };
  }
  if (org.cancelAtPeriodEnd) {
    return { label: t.billing.statusCanceling, className: 'text-warning bg-warning-subtle border-warning-border' };
  }
  if (status === 'active' || status === 'trialing' || org.entitlement === 'active') {
    return { label: t.billing.statusActive, className: 'text-success bg-success-subtle border-success-border' };
  }
  return { label: t.billing.statusPending, className: 'text-fg-muted bg-surface-raised border-border-strong' };
}

/** Message for a 402 `code`, falling back to the generic "subscription required". */
export function limitMessage(code: string | null | undefined, t: Translations): string {
  switch (code) {
    case 'storage_limit': return t.billing.limitStorage;
    case 'encoding_limit': return t.billing.limitEncoding;
    case 'ai_limit': return t.billing.limitAi;
    case 'api_keys_limit': return t.billing.limitApiKeys;
    case 'members_limit': return t.billing.limitMembers;
    default: return t.billing.blockedBody;
  }
}
