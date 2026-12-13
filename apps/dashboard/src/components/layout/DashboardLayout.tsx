import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useSettings } from '../../lib/settings-context.js';
import { useT } from '../../lib/i18n/index.js';
import { SubscriptionBanner, useSubscription } from '../SubscriptionGate.js';
import { WELCOME_FLAG_KEY } from '../../pages/BillingSuccessPage.js';
import { PLANS } from '../../lib/plans.js';
import { Sidebar } from './Sidebar.js';
import type { PlanId } from '../../lib/types.js';

/**
 * One-shot confirmation after Stripe Checkout. `/billing/success` leaves a flag in
 * sessionStorage right before it navigates here, so the toast survives the redirect
 * and shows exactly once.
 */
function WelcomeToast() {
  const { t } = useT();
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    let flag: string | null = null;
    try {
      flag = sessionStorage.getItem(WELCOME_FLAG_KEY);
      if (flag !== null) sessionStorage.removeItem(WELCOME_FLAG_KEY);
    } catch { /* storage unavailable — no toast */ }
    if (flag === null) return;
    setPlan(flag);
    const timer = setTimeout(() => setPlan(null), 8_000);
    return () => clearTimeout(timer);
  }, []);

  if (plan === null) return null;

  const planName = PLANS[plan as PlanId]?.name ?? '';

  return (
    <div
      role="status"
      data-testid="welcome-toast"
      className="fixed bottom-5 right-5 z-50 max-w-xs rounded-xl border border-success-border bg-success-subtle px-4 py-3 text-sm text-success-emphasis shadow-2xl shadow-overlay/40"
    >
      {t.billing.welcome.replace('{plan}', planName).trim()}
      <button
        type="button"
        onClick={() => setPlan(null)}
        className="ml-3 text-xs text-success/70 hover:text-success-emphasis transition-colors"
      >
        {t.common.dismiss}
      </button>
    </div>
  );
}

export function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { settings } = useSettings();
  const { t } = useT();
  const { cloud } = useSubscription();

  return (
    <div className="flex h-screen bg-background text-fg">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Entitlement notice (cloud only — never rendered on a self-hosted install) */}
        <SubscriptionBanner />

        {/* Mobile header */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center h-14 px-4 bg-background/80 backdrop-blur-md border-b border-border/60">
          <button
            onClick={() => setMobileOpen(true)}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-fg-muted hover:text-fg-body hover:bg-surface-raised transition-colors"
            aria-label={t.nav.openMenu}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <a href="/videos" className="flex items-center gap-2 ml-3">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt="Logo" className="w-6 h-6 rounded-lg object-contain" />
            ) : (
              <div className="w-6 h-6 rounded-lg bg-accent text-accent-foreground flex items-center justify-center" aria-hidden="true">
                <svg width="10" height="10" viewBox="0 0 14 14" fill="currentColor">
                  <path d="M3 1v12l9.5-6z" />
                </svg>
              </div>
            )}
            <span className="text-sm font-semibold tracking-tight">Hovod</span>
          </a>
        </header>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-6xl mx-auto px-6 py-8">
            <Outlet />
          </div>
        </main>
      </div>

      {cloud && <WelcomeToast />}
    </div>
  );
}
