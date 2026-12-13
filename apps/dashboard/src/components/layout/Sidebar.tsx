import { useId, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink } from 'react-router-dom';
import { OrgSwitcher } from './OrgSwitcher.js';
import { logout } from '../../lib/auth.js';
import { confirmLeave } from '../../lib/leave-guard.js';
import { ME_QUERY_KEY, useSubscription } from '../SubscriptionGate.js';
import { useT, LOCALE_INFO } from '../../lib/i18n/index.js';
import { useLanguageChoice } from '../../lib/account-locale.js';
import { formatDate } from '../../lib/billing.js';
import { trialDaysLeft, trialLeftLabel } from '../../lib/trial.js';
import type { MeData } from '../../lib/types.js';
import { LanguageDialog } from '../LanguagePicker.js';
import { HovodLogo } from '../HovodLogo.js';
import { THEME_PREFERENCES, setThemePreference, useThemePreference, type ThemePreference } from '../../lib/theme.js';
import {
  Avatar,
  DropdownMenu,
  IconArrowUpRight,
  IconBookOpen,
  IconButton,
  IconChart,
  IconClock,
  IconEllipsis,
  IconKey,
  IconLogOut,
  IconMonitor,
  IconMoon,
  IconPanelLeft,
  IconSettings,
  IconSun,
  IconUsers,
  IconVideo,
  IconX,
  IconLanguages,
  MenuHeader,
  MenuItem,
  MenuRadioItem,
  MenuSeparator,
  Tooltip,
  cn,
} from '../ui/index.js';

/** Project documentation (no hosted docs site yet: the docs folder of the repository). */
export const DOCS_URL = 'https://github.com/Synapsr/Hovod/tree/main/docs';

const THEME_ICON: Record<ThemePreference, ReactNode> = {
  system: <IconMonitor size={18} />,
  light: <IconSun size={18} />,
  dark: <IconMoon size={18} />,
};

export interface SidebarProps {
  /** `rail`: the desktop column (collapsible). `drawer`: inside the mobile dialog. */
  variant: 'rail' | 'drawer';
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Closes the mobile drawer. */
  onClose?: () => void;
}

const rowBase = 'flex h-[41px] items-center rounded-md text-sm transition-colors duration-150 focus-visible:outline-offset-[-2px]!';

function rowClasses(collapsed: boolean, extra?: string) {
  return cn(rowBase, collapsed ? 'w-11 justify-center' : 'gap-3 px-[13px]', extra);
}

/** Puts a tooltip on a rail item when its label is hidden. */
function RailTip({ collapsed, label, children }: { collapsed: boolean; label: string; children: React.ReactElement }) {
  if (!collapsed) return children;
  return <Tooltip content={label} side="right" labelOnly className="flex">{children}</Tooltip>;
}

function NavItem({ to, label, icon, collapsed }: { to: string; label: string; icon: ReactNode; collapsed: boolean }) {
  return (
    <li className="mb-[3px]">
      <RailTip collapsed={collapsed} label={label}>
        <NavLink
          to={to}
          aria-label={collapsed ? label : undefined}
          className={({ isActive }) =>
            rowClasses(
              collapsed,
              isActive
                ? 'bg-accent-subtle font-[750] text-fg [&_svg]:text-accent-text'
                : 'font-semibold text-fg-muted hover:bg-surface-raised hover:text-fg',
            )
          }
        >
          {icon}
          {!collapsed && <span className="truncate">{label}</span>}
        </NavLink>
      </RailTip>
    </li>
  );
}

/**
 * "Free trial · 9 days left" under the organization while it is on its free
 * trial (Hovod Cloud only), linking to Settings › Billing. The end date is
 * spelled out for assistive technology, never conveyed by colour alone; on the
 * collapsed rail it is a clock with the same text as a tooltip.
 */
function TrialIndicator({ collapsed }: { collapsed: boolean }) {
  const { t, locale } = useT();
  const { me } = useSubscription();
  const trial = me?.org.trial;
  const daysLeft = trialDaysLeft(trial?.endsAt);
  if (!trial || daysLeft === null) return null;
  const label = trialLeftLabel(daysLeft, t, locale);
  const detail = t.billing.trialLeftTitle.replace('{date}', formatDate(trial.endsAt, locale));
  return (
    <RailTip collapsed={collapsed} label={`${label}. ${detail}`}>
      <Link
        to="/settings?tab=billing"
        data-testid="trial-indicator"
        title={collapsed ? undefined : detail}
        aria-label={collapsed ? `${label}. ${detail}` : undefined}
        className={cn(
          'flex items-center rounded-md border border-accent/25 bg-accent-subtle text-xs font-semibold text-accent-text transition-colors hover:border-accent/50',
          collapsed ? 'h-9 w-9 justify-center' : 'mt-2 gap-2 px-3 py-1.5',
        )}
      >
        <IconClock size={14} className="shrink-0" />
        {!collapsed && (
          <>
            <span className="truncate">{label}</span>
            <span className="sr-only">. {detail}</span>
          </>
        )}
      </Link>
    </RailTip>
  );
}

function AppearanceMenu({ collapsed, drawer }: { collapsed: boolean; drawer: boolean }) {
  const { t } = useT();
  const { preference } = useThemePreference();
  const labels: Record<ThemePreference, string> = {
    system: t.nav.themeSystem,
    light: t.nav.themeLight,
    dark: t.nav.themeDark,
  };
  return (
    <DropdownMenu
      label={t.nav.appearance}
      side={drawer ? 'top' : 'right'}
      align="end"
      trigger={(props) => (
        <RailTip collapsed={collapsed} label={`${t.nav.appearance}: ${labels[preference]}`}>
          <button
            {...props}
            type="button"
            aria-label={collapsed ? `${t.nav.appearance}: ${labels[preference]}` : undefined}
            className={rowClasses(collapsed, 'w-full font-semibold text-fg-muted hover:bg-surface-raised hover:text-fg aria-expanded:bg-surface-raised aria-expanded:text-fg')}
          >
            {THEME_ICON[preference]}
            {!collapsed && (
              <>
                <span className="truncate">{t.nav.appearance}</span>
                <span className="ml-auto text-xs font-medium text-fg-subtle">{labels[preference]}</span>
              </>
            )}
          </button>
        </RailTip>
      )}
    >
      {THEME_PREFERENCES.map((p) => (
        <MenuRadioItem key={p} checked={preference === p} onSelect={() => setThemePreference(p)} icon={THEME_ICON[p]}>
          {labels[p]}
        </MenuRadioItem>
      ))}
    </DropdownMenu>
  );
}

function AccountMenu({ collapsed, drawer }: { collapsed: boolean; drawer: boolean }) {
  const { t, locale } = useT();
  const chooseLanguage = useLanguageChoice();
  const queryClient = useQueryClient();
  const [languageOpen, setLanguageOpen] = useState(false);
  // `SubscriptionGate` already holds `/v1/auth/me`: reuse it instead of a second request.
  const { me } = useSubscription();
  const user = me?.user ?? null;
  const name = user?.name || user?.email || t.nav.accountMenu;

  return (
    <>
    <DropdownMenu
      label={t.nav.accountMenu}
      side={collapsed ? 'right' : 'top'}
      align={collapsed ? 'end' : 'start'}
      matchTriggerWidth={!collapsed && !drawer}
      trigger={(props) => (
        <RailTip collapsed={collapsed} label={name}>
          <button
            {...props}
            type="button"
            className={cn(
              'flex items-center rounded-md text-left transition-colors duration-150 hover:bg-surface-raised aria-expanded:bg-surface-raised',
              collapsed ? 'h-11 w-11 justify-center' : 'w-full gap-3 px-1.5 py-2',
            )}
          >
            <Avatar name={name} />
            {collapsed ? (
              <span className="sr-only">{t.nav.accountMenu}: {name}</span>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-fg">{user?.name ?? t.nav.accountMenu}</span>
                  {user?.email && <span className="block truncate text-xs text-fg-subtle">{user.email}</span>}
                  <span className="sr-only">{t.nav.accountMenu}</span>
                </span>
                <IconEllipsis size={18} className="text-fg-muted" />
              </>
            )}
          </button>
        </RailTip>
      )}
    >
      {collapsed && user && (
        <>
          <MenuHeader>
            <p className="truncate text-sm font-bold text-fg">{user.name}</p>
            <p className="truncate text-xs text-fg-subtle">{user.email}</p>
          </MenuHeader>
          <MenuSeparator />
        </>
      )}
      <MenuItem
        icon={<IconLanguages size={16} />}
        hint={<span lang={locale}>{LOCALE_INFO[locale].native}</span>}
        onSelect={() => setLanguageOpen(true)}
        aria-haspopup="dialog"
      >
        {t.nav.language}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<IconLogOut size={16} />} onSelect={() => confirmLeave(logout)}>
        {t.nav.signOut}
      </MenuItem>
    </DropdownMenu>
    {languageOpen && (
      <LanguageDialog
        onClose={() => setLanguageOpen(false)}
        onChange={(next) => {
          // Saved on the account once it is on screen; writes are queued, the last choice wins.
          void chooseLanguage(next, user ? {
            userId: user.id,
            saved: user.locale ?? null,
            onSaved: (userId, saved) => {
              queryClient.setQueryData<MeData>(ME_QUERY_KEY, (prev) => (
                prev && prev.user.id === userId ? { ...prev, user: { ...prev.user, locale: saved } } : prev));
            },
          } : undefined);
        }}
      />
    )}
    </>
  );
}

/** Navigation column: logo, organization, pages, documentation, appearance, account. */
export function Sidebar({ variant, collapsed: collapsedProp = false, onToggleCollapsed, onClose }: SidebarProps) {
  const { t } = useT();
  const drawer = variant === 'drawer';
  const collapsed = !drawer && collapsedProp;
  const workspaceId = useId();

  return (
    <div className={cn('flex h-full flex-col', collapsed ? 'px-[14px]' : 'px-3.5')}>
      {/* Brand: Hovod's own mark, never the organization accent */}
      <div className={cn('flex shrink-0', collapsed ? 'flex-col items-center gap-2 pb-5 pt-6' : 'h-[88px] items-center justify-between pl-2.5')}>
        <Link to="/videos" className="flex items-center rounded-md text-fg" aria-label="Hovod">
          {collapsed ? <HovodLogo variant="mark" className="h-8 w-8" title="" /> : <HovodLogo className="h-8 w-[109px]" title="" />}
        </Link>
        {drawer ? (
          <IconButton label={t.nav.closeMenu} icon={<IconX size={18} />} onClick={onClose} tooltip={false} />
        ) : (
          <IconButton
            label={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
            icon={<IconPanelLeft size={18} />}
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="hv-sidebar"
            tooltipSide="right"
            className="text-fg-subtle"
          />
        )}
      </div>

      <div className={cn('shrink-0', collapsed ? 'mb-5 flex flex-col items-center gap-2' : 'mb-6')}>
        <OrgSwitcher collapsed={collapsed} />
        <TrialIndicator collapsed={collapsed} />
      </div>

      <nav aria-label={t.nav.mainNavigation} className={cn('min-h-0 flex-1 overflow-y-auto', collapsed && 'flex flex-col items-center')}>
        <ul>
          <NavItem to="/videos" label={t.nav.videos} icon={<IconVideo size={19} />} collapsed={collapsed} />
          <NavItem to="/analytics" label={t.nav.analytics} icon={<IconChart size={19} />} collapsed={collapsed} />
        </ul>
        {collapsed ? (
          <div role="separator" className="mx-auto my-4 h-px w-6 bg-border" />
        ) : (
          <h2 id={workspaceId} className="mx-[13px] mb-2.5 mt-[29px] font-mono text-[11px] font-semibold uppercase tracking-[0.085em] text-fg-subtle">
            {t.nav.workspace}
          </h2>
        )}
        <ul aria-labelledby={collapsed ? undefined : workspaceId} aria-label={collapsed ? t.nav.workspace : undefined}>
          <NavItem to="/assistants" label={t.assistants.nav} collapsed={collapsed} icon={
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
              <path d="m10 3 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-6-2.5 6-2.5zM19 1v7m-3.5-3.5h7" />
            </svg>
          } />
          <NavItem to="/api-keys" label={t.nav.apiKeys} icon={<IconKey size={19} />} collapsed={collapsed} />
          <NavItem to="/members" label={t.nav.members} icon={<IconUsers size={19} />} collapsed={collapsed} />
          <NavItem to="/settings" label={t.nav.settings} icon={<IconSettings size={19} />} collapsed={collapsed} />
        </ul>
      </nav>

      <div className={cn('shrink-0 pt-3', collapsed && 'flex flex-col items-center')}>
        <RailTip collapsed={collapsed} label={t.nav.documentation}>
          <a
            href={DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={collapsed ? `${t.nav.documentation} ${t.ui.opensInNewTab}` : undefined}
            className={rowClasses(collapsed, 'mb-[3px] font-semibold text-fg-muted hover:bg-surface-raised hover:text-fg')}
          >
            <IconBookOpen size={18} />
            {!collapsed && (
              <>
                <span className="truncate">{t.nav.documentation}</span>
                <IconArrowUpRight size={15} className="ml-auto text-fg-subtle" />
                <span className="sr-only">{t.ui.opensInNewTab}</span>
              </>
            )}
          </a>
        </RailTip>
        <AppearanceMenu collapsed={collapsed} drawer={drawer} />
      </div>

      <div className={cn('mt-[11px] shrink-0 border-t border-border pb-5 pt-4', collapsed && 'flex justify-center')}>
        <AccountMenu collapsed={collapsed} drawer={drawer} />
      </div>
    </div>
  );
}
