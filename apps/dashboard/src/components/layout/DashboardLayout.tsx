import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { useSettings } from '../../lib/settings-context.js';
import { useT } from '../../lib/i18n/index.js';
import { scheduleExpiryLogout } from '../../lib/auth.js';
import { SubscriptionBanner, useSubscription } from '../SubscriptionGate.js';
import { WELCOME_FLAG_KEY } from '../../pages/BillingSuccessPage.js';
import { PLANS } from '../../lib/plans.js';
import { Sidebar } from './Sidebar.js';
import type { PlanId } from '../../lib/types.js';
import { HovodLogo } from '../HovodLogo.js';
import { IconButton, IconMenu, cn, lockBodyScroll, trapTab, useLayer, isTopLayer } from '../ui/index.js';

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

const COLLAPSED_KEY = 'hovod_sidebar_collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Mobile navigation: the sidebar in a modal drawer (focus trapped, Escape closes). */
function MobileDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  const layerId = useLayer(true, onClose);

  useEffect(lockBodyScroll, []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('nav a[aria-current="page"], nav a')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && panelRef.current && isTopLayer(layerId)) trapTab(e, panelRef.current);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [layerId]);

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div className="absolute inset-0 bg-overlay/60 backdrop-blur-sm motion-safe:animate-fadeIn" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t.nav.mainNavigation}
        className="absolute inset-y-0 left-0 w-[min(288px,86vw)] border-r border-border bg-surface shadow-lg motion-safe:animate-[hv-drawer-in_240ms_var(--ease-cue)]"
      >
        <Sidebar variant="drawer" onClose={onClose} />
      </div>
    </div>
  );
}

export function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const { settings } = useSettings();
  const { t } = useT();
  const { cloud } = useSubscription();
  const { pathname } = useLocation();

  // Arm the JWT-expiry logout for the whole dashboard session.
  useEffect(() => { scheduleExpiryLogout(); }, []);

  // The mobile drawer must not stay open on top of the page you just opened.
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  // The window scrolls, so a new page would open at the previous page's offset.
  // Start new pages at the top and move focus to the content, so screen readers
  // follow; Back and Forward (POP) keep the position the browser restores.
  const navigationType = useNavigationType();
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    if (navigationType === 'POP') return;
    window.scrollTo(0, 0);
    // After the drawer (if any) has closed and given focus back.
    const frame = requestAnimationFrame(() => {
      const main = document.getElementById('main');
      if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
    // Only a path change is a new page; navigationType is read for that change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
      } catch { /* storage blocked: lasts for this page only */ }
      return next;
    });
  }, []);

  const closeDrawer = useCallback(() => setMobileOpen(false), []);

  return (
    <div className="min-h-screen bg-background text-fg lg:flex">
      <a
        href="#main"
        className="sr-only z-[90] rounded-md bg-accent px-3 py-2 text-sm font-bold text-accent-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t.nav.skipToContent}
      </a>

      {/* Desktop rail */}
      <aside
        id="hv-sidebar"
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 border-r border-border bg-surface transition-[width] duration-[240ms] ease-[var(--ease-cue)] motion-reduce:transition-none lg:block',
          collapsed ? 'w-[72px]' : 'w-[232px]',
        )}
      >
        <Sidebar variant="rail" collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </aside>

      {mobileOpen && <MobileDrawer onClose={closeDrawer} />}

      {/* overflow-x-clip: a page wider than a phone must not widen the document (no scroll container, so sticky still works). */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <div className="sticky top-0 z-30">
          {/* Entitlement notice (cloud only — never rendered on a self-hosted install) */}
          <SubscriptionBanner />

          {/* Mobile top bar */}
          <header className="flex h-14 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur-md lg:hidden">
            <IconButton
              label={t.nav.openMenu}
              icon={<IconMenu size={20} />}
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-haspopup="dialog"
              tooltip={false}
            />
            <Link to="/videos" className="flex items-center gap-2 rounded-md text-fg" aria-label="Hovod">
              {settings.logoUrl ? (
                <>
                  <img src={settings.logoUrl} alt="" className="h-6 w-6 rounded-sm object-contain" />
                  <HovodLogo className="h-5 w-auto" title="" />
                </>
              ) : (
                <HovodLogo className="h-6 w-auto" title="" />
              )}
            </Link>
          </header>
        </div>

        {/* Bottom room for the upload tray while it is shown (set by the tray). */}
        <main id="main" tabIndex={-1} className="flex-1 pb-[var(--hv-tray-clearance,0px)] outline-none">
          <div className="px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
            <div className="mx-auto max-w-6xl">
              <Outlet />
            </div>
          </div>
        </main>
      </div>

      {cloud && <WelcomeToast />}
    </div>
  );
}
