import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Organization, PlanId } from '../../lib/types.js';
import { api } from '../../lib/api.js';
import { getCurrentOrgId, setToken } from '../../lib/auth.js';
import { confirmLeave, leavePage } from '../../lib/leave-guard.js';
import { useSettings } from '../../lib/settings-context.js';
import { useServerConfig } from '../../lib/server-config.js';
import { formatPlanPrice, resolvePlans } from '../../lib/plans.js';
import { useT } from '../../lib/i18n/index.js';
import { useSubscription } from '../SubscriptionGate.js';
import {
  Badge,
  Button,
  DropdownMenu,
  IconChevronsUpDown,
  IconPlus,
  Input,
  MenuGroup,
  MenuItem,
  MenuRadioItem,
  MenuSeparator,
  Modal,
  ModalBody,
  ModalFooter,
  Tooltip,
  cn,
  useToast,
} from '../ui/index.js';

/**
 * Plan chip, cloud only. A self-hosted install has no plan and no billing, so it
 * must not grow a badge that hints at one.
 */
function PlanChip({ plan }: { plan: PlanId | null | undefined }) {
  const { t } = useT();
  if (!plan) return null;
  return (
    <Badge tone={plan === 'business' ? 'warning' : 'accent'} className="h-4 px-1 text-[10px]">
      {plan === 'business' ? t.plans.business : t.plans.pro}
    </Badge>
  );
}

/** Last known org name, so the switcher still has something to show when /v1/orgs fails. */
const ORG_NAME_KEY = 'hovod_last_org';

function readCachedOrgName(orgId: string): string | null {
  try {
    const raw = localStorage.getItem(ORG_NAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id: string; name: string };
    return parsed.id === orgId ? parsed.name : null;
  } catch {
    return null;
  }
}

function cacheOrgName(orgId: string, name: string): void {
  try {
    localStorage.setItem(ORG_NAME_KEY, JSON.stringify({ id: orgId, name }));
  } catch { /* ignore */ }
}

function OrgTile({ name, logoUrl, small = false }: { name: string; logoUrl?: string | null; small?: boolean }) {
  const size = small ? 'h-6 w-6 text-[11px]' : 'h-[29px] w-[29px] text-[13px]';
  if (logoUrl) {
    return <img src={logoUrl} alt="" className={cn('shrink-0 rounded-sm bg-surface-raised object-contain', size)} />;
  }
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center rounded-sm bg-fg font-[750] uppercase text-background', size)}>
      {Array.from(name.trim())[0] ?? '?'}
    </span>
  );
}

export function OrgSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const [switching, setSwitching] = useState(false);
  const [creating, setCreating] = useState(false);

  const currentOrgId = getCurrentOrgId();
  const { settings, loaded: settingsReady } = useSettings();
  const { t } = useT();
  const { toast } = useToast();
  const { cloud, me } = useSubscription();

  const { data: orgs, isError, refetch, isFetching } = useQuery({
    queryKey: ['orgs'],
    queryFn: () => api<Organization[]>('/v1/orgs'),
    enabled: !!currentOrgId,
  });

  const loadedOrg = orgs?.find((o) => o.id === currentOrgId);

  useEffect(() => {
    if (loadedOrg) cacheOrgName(loadedOrg.id, loadedOrg.name);
  }, [loadedOrg]);

  if (!currentOrgId) return null;

  /* The org list can fail; the switcher must not disappear with it.
     Fall back to the last known name plus the plan carried by /v1/auth/me. */
  const currentOrg: Pick<Organization, 'id' | 'name' | 'plan' | 'logoUrl'> = loadedOrg ?? {
    id: currentOrgId,
    name: readCachedOrgName(currentOrgId) ?? t.orgs.organizations,
    plan: me?.org.plan ?? null,
  };
  const currentPlan = currentOrg.plan ?? me?.org.plan ?? null;
  // The settings follow a logo change at once; the list of organizations does not.
  const currentLogo = settingsReady ? settings.logoUrl : loadedOrg?.logoUrl;

  const handleSwitch = async (orgId: string) => {
    if (orgId === currentOrgId || switching) return;
    setSwitching(true);
    try {
      const { token } = await api<{ token: string }>('/v1/auth/switch-org', {
        method: 'POST',
        body: JSON.stringify({ orgId }),
      });
      setToken(token);
      leavePage('/videos');
    } catch (err) {
      setSwitching(false);
      toast({ tone: 'danger', title: err instanceof Error && err.message ? err.message : t.common.somethingWentWrong });
    }
  };

  return (
    <>
      <DropdownMenu
        label={t.orgs.switchOrg}
        side={collapsed ? 'right' : 'bottom'}
        align="start"
        matchTriggerWidth={!collapsed}
        trigger={(props) => {
          const button = (
            <button
              {...props}
              type="button"
              aria-label={collapsed ? `${t.orgs.switchOrg}: ${currentOrg.name}` : undefined}
              disabled={switching}
              className={cn(
                'flex items-center rounded-md border border-border bg-background text-left transition-colors duration-150 hover:border-border-hover hover:bg-surface-raised/50 disabled:opacity-60',
                collapsed ? 'h-11 w-11 justify-center' : 'w-full gap-2.5 px-2.5 py-[9px]',
              )}
            >
              <OrgTile name={currentOrg.name} logoUrl={currentLogo} />
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-fg">{currentOrg.name}</span>
                    {cloud && <PlanChip plan={currentPlan} />}
                  </span>
                  <IconChevronsUpDown size={16} className="text-fg-subtle" />
                </>
              )}
            </button>
          );
          return collapsed ? <Tooltip content={currentOrg.name} side="right" labelOnly>{button}</Tooltip> : button;
        }}
      >
        <MenuGroup label={t.orgs.organizations}>
          {isError ? (
            <>
              <p role="alert" className="px-2.5 py-1.5 text-xs text-fg-muted">{t.orgs.failedLoadOrgs}</p>
              <MenuItem keepOpen disabled={isFetching} onSelect={() => { void refetch(); }}>
                {isFetching ? t.common.loading : t.common.retry}
              </MenuItem>
            </>
          ) : (
            (orgs ?? [currentOrg]).map((org) => (
              <MenuRadioItem
                key={org.id}
                checked={org.id === currentOrgId}
                // Unsaved edits on the page are confirmed before the new session is stored.
                onSelect={() => { if (org.id !== currentOrgId) confirmLeave(() => { void handleSwitch(org.id); }); }}
                icon={<OrgTile name={org.name} logoUrl={org.id === currentOrgId ? currentLogo : org.logoUrl} small />}
                hint={cloud ? <PlanChip plan={org.plan} /> : undefined}
                className="[&>span:first-child]:w-6 [&>span:first-child]:opacity-100"
              >
                {org.name}
              </MenuRadioItem>
            ))
          )}
        </MenuGroup>
        <MenuSeparator />
        <MenuItem icon={<IconPlus size={16} />} onSelect={() => setCreating(true)} className="[&>span:first-child]:w-6">
          {t.orgs.createOrg}
        </MenuItem>
      </DropdownMenu>

      {creating && <CreateOrgModal onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateOrgModal({ onClose }: { onClose: () => void }) {
  const { t, locale } = useT();
  const { cloud } = useSubscription();
  const { config } = useServerConfig();
  const planChoices = useMemo(() => resolvePlans(config?.plans), [config]);
  const [name, setName] = useState('');
  // Cloud bills each organization on its own subscription, so creating one is a
  // purchase: the plan has to be picked here rather than discovered as a 400.
  const [plan, setPlan] = useState<PlanId>('pro');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || pending) return;
    setPending(true);
    setError('');
    try {
      const { token, checkoutUrl } = await api<{ token: string; checkoutUrl?: string }>('/v1/orgs', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, ...(cloud ? { plan } : {}) }),
      });
      setToken(token);
      // In cloud mode the org exists but is unpaid: dropping the user on /videos
      // would show them a paywall instead of the checkout they just asked for.
      leavePage(checkoutUrl ?? '/videos');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.orgs.failedCreateOrg);
      setPending(false);
    }
  };

  return (
    <Modal title={t.orgs.createOrg} onClose={onClose} dismissible={!pending} size="sm">
      {/* Unsaved edits on the page are confirmed before the new organization's session is stored. */}
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && !pending) confirmLeave(() => { void submit(); }); }}>
        <ModalBody className="space-y-4">
          <Input
            label={t.orgs.orgName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={pending}
            error={error || undefined}
            autoComplete="organization"
          />
          {cloud && (
            <div>
              <div role="radiogroup" aria-label={t.plans.choosePlan} className="grid grid-cols-2 gap-2">
                {planChoices.map((choice) => {
                  const selected = plan === choice.id;
                  return (
                    <label
                      key={choice.id}
                      data-plan={choice.id}
                      data-selected={selected ? 'true' : 'false'}
                      className={cn(
                        'flex cursor-pointer flex-col items-start gap-0.5 rounded-md border px-3 py-2 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring',
                        selected ? 'border-accent bg-accent-subtle' : 'border-border-strong hover:border-border-emphasis',
                        pending && 'cursor-not-allowed opacity-50',
                      )}
                    >
                      <input
                        type="radio"
                        name="new-org-plan"
                        value={choice.id}
                        checked={selected}
                        disabled={pending}
                        onChange={() => setPlan(choice.id)}
                        className="sr-only"
                      />
                      <span className={cn('text-sm font-semibold', selected ? 'text-fg' : 'text-fg-muted')}>
                        {choice.id === 'business' ? t.plans.business : t.plans.pro}
                      </span>
                      <span className="font-mono text-xs text-fg-subtle">
                        {formatPlanPrice(choice, locale)}{t.plans.perMonth}
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-fg-subtle">{t.orgs.ownSubscription}</p>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending}>{t.common.cancel}</Button>
          <Button type="submit" variant="primary" loading={pending} disabled={!name.trim()}>
            {cloud ? t.orgs.continueToPayment : t.common.create}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
