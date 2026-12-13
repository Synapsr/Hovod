import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../lib/i18n/index.js';
import { useSubscription } from '../components/SubscriptionGate.js';
import { TabPanel, Tabs, type TabItem } from '../components/ui/index.js';
import { AccountTab } from '../components/settings/AccountTab.js';
import { BillingTab } from '../components/settings/BillingTab.js';
import { BrandingTab } from '../components/settings/BrandingTab.js';
import { OrganizationTab } from '../components/settings/OrganizationTab.js';
import { DEFAULT_SETTINGS_TAB, resolveSettingsTab } from '../components/settings/rules.js';
import { SessionChangedBanner } from '../components/settings/notices.js';
import { SettingsSessionProvider, useBoundSession } from '../components/settings/session.js';
import { useLeaveGuard } from '../components/settings/unsaved.js';

/**
 * Settings in four tabs kept in `?tab=` (each switch is a history entry, so
 * Back and Forward step through them): Branding & Player, Organization,
 * Billing & Usage (cloud only) and Account. Unsaved changes in a tab are
 * confirmed before any tab switch, link, Back/Forward or closing the tab.
 */
export function SettingsPage() {
  const { t } = useT();
  const { cloud } = useSubscription();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = resolveSettingsTab(searchParams.get('tab'), cloud);
  const [dirty, setDirty] = useState(false);
  const { guard, dialog: leaveDialog } = useLeaveGuard(dirty);
  // Every write on the page is bound to the account and organization it was loaded for.
  const session = useBoundSession();

  const changeTab = useCallback((next: string) => {
    if (next === tab) return;
    guard(
      () => {
        setDirty(false);
        setSearchParams((prev) => {
          const p = new URLSearchParams(prev);
          if (next === DEFAULT_SETTINGS_TAB) p.delete('tab');
          else p.set('tab', next);
          return p;
        });
      },
      // Arrow keys moved focus to the refused tab: give it back to the open one.
      () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()),
    );
  }, [tab, guard, setSearchParams]);

  const items: TabItem[] = [
    { value: 'branding', label: <TabLabel full={t.settings.tabBranding} short={t.settings.tabBrandingShort} /> },
    { value: 'organization', label: t.settings.tabOrganization },
    ...(cloud ? [{ value: 'billing', label: <TabLabel full={t.settings.tabBilling} short={t.settings.tabBillingShort} /> }] : []),
    { value: 'account', label: t.settings.tabAccount },
  ];

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <header className="mb-6">
        <h1 className="text-page-title text-fg">{t.settings.title}</h1>
        <p className="mt-1 text-sm text-fg-muted">{cloud ? t.settings.subtitle : t.settings.subtitleSelfHost}</p>
      </header>

      {session.changed && <SessionChangedBanner />}

      <SettingsSessionProvider value={session}>
        <Tabs items={items} value={tab} onValueChange={changeTab} label={t.settings.sections}>
          <TabPanel value="branding" className="pt-6">
            <BrandingTab onDirtyChange={setDirty} />
          </TabPanel>
          <TabPanel value="organization" className="pt-6">
            <OrganizationTab onDirtyChange={setDirty} />
          </TabPanel>
          {cloud && (
            <TabPanel value="billing" className="pt-6">
              <BillingTab />
            </TabPanel>
          )}
          <TabPanel value="account" className="pt-6">
            <AccountTab onDirtyChange={setDirty} />
          </TabPanel>
        </Tabs>
      </SettingsSessionProvider>
      {leaveDialog}
    </div>
  );
}

/** A shorter label on phones, so all four tabs fit without scrolling the tab bar. */
function TabLabel({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{full}</span>
    </>
  );
}
