import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { getUser } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { useSubscription } from '../components/SubscriptionGate.js';
import { CreateKeyDialog } from '../components/api-keys/CreateKeyDialog.js';
import { expiryStatus } from '../components/api-keys/expiry.js';
import { PlanUsage, QueryBlock, useExpiryClock } from '../components/team/Controls.js';
import { Badge, Button, ConfirmDialog, EmptyState, IconClock, IconInfo, IconKey, IconPlus } from '../components/ui/index.js';

interface ApiKeyData {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[] | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export function ApiKeysPage() {
  const { t, fmt } = useT();
  const k = t.apiKeys;
  const client = useQueryClient();
  const orgId = getUser()?.org;
  const { me, cloud, entitlement, refetch } = useSubscription();
  const role = me?.org.role;
  const canManage = role === 'owner' || role === 'admin';
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<ApiKeyData | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const url = `/v1/orgs/${orgId}/api-keys`;
  const queryKey = ['api-keys', orgId];
  const query = useQuery({
    queryKey, enabled: !!orgId, queryFn: () => api<ApiKeyData[]>(url),
  });
  const now = useExpiryClock(query.data);
  const active = query.data?.filter(key => expiryStatus(key.expiresAt, now) !== 'expired').length ?? 0;
  const limit = cloud ? me?.limits?.apiKeys : undefined;
  const full = limit != null && active >= limit;
  const refresh = () => client.invalidateQueries({ queryKey });

  function date(value: string) {
    return <time dateTime={value} title={fmt.date(value, { dateStyle: 'long', timeStyle: 'short' })}>{fmt.date(value, { dateStyle: 'medium' })}</time>;
  }

  function expiry(value: string | null) {
    if (!value) return t.common.never;
    switch (expiryStatus(value, now)) {
      case 'expired': return <Badge tone="danger" title={fmt.date(value)}>{k.expired}</Badge>;
      case 'soon': return <Badge tone="warning" icon={<IconClock size={12} />}><span className="sr-only">{k.expiresSoon} </span>{date(value)}</Badge>;
      default: return date(value);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-page-title">{k.title}</h1>
          <p className="mt-1 text-sm text-fg-muted">{k.subtitle}</p>
        </div>
        {canManage && <Button ref={opener} variant="primary" icon={<IconPlus />} disabled={full || !query.isSuccess}
          onClick={() => setCreating(true)}>{k.createKey}</Button>}
      </header>
      {!me && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3 text-sm text-fg-muted">
          {k.failedPermissions}<Button size="sm" onClick={refetch}>{t.common.retry}</Button>
        </div>
      )}
      {role === 'member' && (
        <p className="flex items-start gap-2 rounded-lg border border-info-border bg-info-subtle p-3 text-sm text-info">
          <IconInfo className="mt-0.5 shrink-0" size={16} />{k.readOnly}
        </p>
      )}
      <QueryBlock query={query} error={k.failedLoad}>{keys => (
        <>
          {limit != null && <PlanUsage count={active} limit={limit} label={k.keysUsed}
            warning={k.keyLimitReached} testId="api-keys-limit" />}
          {!keys.length ? (
            <EmptyState icon={<IconKey size={26} />} title={k.noKeys} description={canManage ? k.noKeysHint : undefined}
              action={canManage && !full ? <Button variant="primary" icon={<IconPlus />} onClick={() => setCreating(true)}>{k.createKey}</Button> : undefined} />
          ) : (
            <div className="xl:rounded-lg xl:border xl:border-border">
              <table className="block w-full text-start text-sm xl:table">
                <caption className="sr-only">{k.title}</caption>
                <thead className="hidden text-xs text-fg-subtle xl:table-header-group">
                  <tr className="border-b border-border [&>th]:p-3 [&>th]:text-start [&>th]:font-semibold">
                    {[k.name, k.prefix, k.scope, k.created, k.lastUsed, k.expires].map(label => <th scope="col" key={label}>{label}</th>)}
                    {canManage && <th scope="col"><span className="sr-only">{t.ui.moreActions}</span></th>}
                  </tr>
                </thead>
                <tbody className="grid gap-3 md:grid-cols-2 xl:table-row-group">
                  {keys.map(key => {
                    // NULL is a legacy full-access key; any list needs an explicit write scope.
                    const write = key.scopes == null || key.scopes.includes('write');
                    const cells = [
                      [k.prefix, <code className="font-mono text-xs">{key.keyPrefix}…</code>],
                      [k.scope, <Badge tone={write ? 'accent' : 'neutral'}>{write ? k.write : k.read}</Badge>],
                      [k.created, date(key.createdAt)],
                      [k.lastUsed, key.lastUsedAt ? date(key.lastUsedAt) : t.common.never],
                      [k.expires, expiry(key.expiresAt)],
                    ] as const;
                    return (
                      <tr key={key.id} className="block min-w-0 space-y-3 rounded-lg border border-border bg-surface p-4 xl:table-row xl:space-y-0 xl:rounded-none xl:border-0 xl:border-b xl:bg-transparent xl:last:border-0 xl:hover:bg-surface">
                        <th scope="row" className="block text-start font-semibold [overflow-wrap:anywhere] xl:table-cell xl:max-w-52 xl:p-3">{key.name}</th>
                        {cells.map(([label, content]) => (
                          <td key={label} className="flex flex-wrap items-center justify-between gap-2 text-fg-muted xl:table-cell xl:p-3">
                            <span className="text-xs text-fg-subtle xl:hidden">{label}</span>{content}
                          </td>
                        ))}
                        {canManage && <td className="block text-end xl:table-cell xl:p-2">
                          <Button variant="ghost" size="sm" className="text-danger!" aria-label={`${k.revoke} ${key.name}`}
                            onClick={() => setTarget(key)}>{k.revoke}</Button>
                        </td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}</QueryBlock>
      {creating && <CreateKeyDialog url={url} readOnly={entitlement === 'readonly'} onCreated={refresh} onClose={() => {
        setCreating(false);
        (opener.current?.disabled ? heading.current : opener.current)?.focus();
      }} />}
      {target && canManage && <ConfirmDialog title={k.revokeApiKey} confirmLabel={k.revoke}
        description={<span className="[overflow-wrap:anywhere]">{k.revokeConfirm.replace('{name}', () => target.name)} {k.revokeWarning}</span>}
        onClose={() => setTarget(null)} onConfirm={async () => {
          try {
            await api(`${url}/${target.id}`, { method: 'DELETE' });
          } catch {
            throw new Error(k.failedRevoke);
          }
          await refresh();
          setTarget(null);
          heading.current?.focus();
        }} />}
    </div>
  );
}
