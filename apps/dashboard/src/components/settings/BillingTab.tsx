import { useState } from 'react';
import { useBillingPortal } from '../../lib/billing.js';
import { useT } from '../../lib/i18n/index.js';
import { useMe } from '../SubscriptionGate.js';
import { Button, EmptyState, IconCircleAlert, Skeleton } from '../ui/index.js';
import { RefreshFailed } from './notices.js';
import { canManageOrg } from './rules.js';
import { SubscriptionCard } from './SubscriptionCard.js';

/** Plan, usage and the Stripe portal (Hovod Cloud only). */
export function BillingTab() {
  const { t } = useT();
  // `/v1/auth/me` is already loaded by SubscriptionGate — plan, limits and usage all come from it.
  const { data: me, isPending, isError, isFetching, refetch } = useMe();
  const [error, setError] = useState('');
  /* Leaves the SPA for Stripe, so it shows a pending state instead of letting the user click twice. */
  const portalMutation = useBillingPortal(setError, t);

  if (isPending) return <Skeleton className="h-72 rounded-lg" aria-busy="true" />;

  // A failed refresh keeps the last loaded plan on screen.
  if (!me) {
    return (
      <div className="py-12">
        <EmptyState
          icon={<IconCircleAlert size={28} className="text-danger" />}
          title={t.settings.failedLoadSettings}
          action={<Button onClick={() => refetch()} loading={isFetching}>{t.common.retry}</Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-subtle px-3 py-2 text-sm text-danger">
          <span>{error}</span>
          <Button size="sm" variant="ghost" onClick={() => setError('')}>{t.common.dismiss}</Button>
        </div>
      )}
      {isError && <RefreshFailed onRetry={() => { void refetch(); }} retrying={isFetching} />}
      <SubscriptionCard me={me} portal={portalMutation} canManage={canManageOrg(me.org.role)} />
    </div>
  );
}
