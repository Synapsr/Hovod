import { UsageBar } from '../UsageBar.js';
import {
  formatDate,
  formatStorageGb,
  subscriptionChip,
  useBillingPortal,
} from '../../lib/billing.js';
import { PLANS } from '../../lib/plans.js';
import { useT } from '../../lib/i18n/index.js';
import type { MeData } from '../../lib/types.js';

/* ─── Subscription card (cloud only) ─────────────────────── */

export function SubscriptionCard({
  me,
  portal,
  canManage = true,
}: {
  me: MeData;
  portal: ReturnType<typeof useBillingPortal>;
  /** The Stripe portal is for owners and admins (the API checks it too): members get a note instead. */
  canManage?: boolean;
}) {
  const { t, locale } = useT();
  const org = me.org;
  const limits = me.limits;
  const chip = subscriptionChip(org, t);
  const planName = org.plan ? PLANS[org.plan]?.name ?? org.plan : '\u2014';

  // Which date matters depends on where the subscription is heading.
  const dateLine = org.subscriptionStatus === 'canceled'
    ? t.billing.endedOn.replace('{date}', formatDate(org.currentPeriodEnd, locale))
    : org.cancelAtPeriodEnd
      ? t.billing.cancelsOn.replace('{date}', formatDate(org.currentPeriodEnd, locale))
      : org.trial
        ? t.billing.trialEndsOn.replace('{date}', formatDate(org.trial.endsAt, locale))
        : org.currentPeriodEnd
          ? t.billing.renewsOn.replace('{date}', formatDate(org.currentPeriodEnd, locale))
          : null;

  return (
    <section className="p-5 bg-surface/60 border border-border/60 rounded-xl" data-testid="subscription-card">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-sm font-semibold text-fg-secondary">{t.billing.subscription}</h2>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="text-base font-semibold text-fg">{planName}</span>
            <span className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-full border ${chip.className}`}>
              {chip.label}
            </span>
          </div>
          {dateLine && <p className="text-xs text-fg-subtle mt-1">{dateLine}</p>}
        </div>
      </div>

      {limits && (
        <div className="space-y-4">
          <UsageBar
            label={t.billing.usageEncoding}
            current={Math.round(me.usage.encodingMinutes)}
            limit={limits.encodingMinutes}
            unit="min"
          />
          <UsageBar
            label={t.billing.usageAi}
            current={Math.round(me.usage.aiMinutes)}
            limit={limits.aiMinutes}
            unit="min"
          />
          <UsageBar
            label={t.billing.usageStorage}
            current={formatStorageGb(me.usage.storageBytes)}
            limit={limits.storageGb}
            unit="GB"
          />
          <p className="text-[11px] text-fg-faint">{org.trial ? t.billing.trialUsage : t.billing.usageResets}</p>
        </div>
      )}

      {!canManage ? (
        <p className="mt-5 text-sm text-fg-muted">{t.settings.billingMembersOnly}</p>
      ) : (
        <div className="flex flex-wrap gap-2 mt-5">
          <button
            type="button"
            onClick={() => portal.mutate()}
            disabled={portal.isPending}
            className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {portal.isPending ? t.billing.opening : t.billing.manageBilling}
          </button>
          <button
            type="button"
            onClick={() => portal.mutate()}
            disabled={portal.isPending}
            className="h-9 px-4 text-sm font-medium rounded-lg border border-border-strong text-fg-secondary hover:bg-surface-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t.billing.changePlan}
          </button>
        </div>
      )}
    </section>
  );
}
