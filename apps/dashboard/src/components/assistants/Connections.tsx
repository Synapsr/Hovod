import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../lib/i18n/index.js';
import { getUser } from '../../lib/auth.js';
import { QueryBlock } from '../team/Controls.js';
import { Avatar, Button, ConfirmDialog, IconCircleCheck } from '../ui/index.js';
import { assistants } from './api.js';
import type { Grant } from './client.js';

function Activity({ id }: { id: string }) {
  const { t, fmt } = useT();
  const query = useQuery({
    queryKey: ['assistant-activity', getUser()?.sub, getUser()?.org, id],
    queryFn: () => assistants.activity(id),
  });
  return (
    <QueryBlock query={query} error={t.common.failedToLoad}>{items => (
      !items.length ? <p>{t.assistants.none}</p> :
        <ul className="divide-y divide-border">
          {items.map((item, index) => (
            <li key={index} className="flex flex-wrap items-center gap-2 py-2">
              <code className="text-xs">{item.tool}</code>
              <bdi>{item.targetTitle || item.targetId}</bdi>
              <span>{item.outcome === 'error' ? t.assistants.failure : t.assistants[item.outcome]}</span>
              <time className="ms-auto" dateTime={item.createdAt}>{fmt.date(item.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</time>
            </li>
          ))}
        </ul>
    )}</QueryBlock>
  );
}

function Connection({ grant, org }: { grant: Grant; org?: string }) {
  const { t, fmt } = useT();
  const a = t.assistants;
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const client = useQueryClient();
  const remove = org !== undefined && grant.userId !== getUser()?.sub;
  const action = remove ? a.remove : a.disconnect;

  async function disconnect() {
    await assistants.disconnect(grant.id);
    setConfirm(false);
    await client.invalidateQueries({ queryKey: ['assistant-grants'] });
  }

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar shape="square" name={grant.client.name} />
        <div className="min-w-0 flex-1 basis-44">
          <div className="flex flex-wrap items-center gap-2">
            <bdi className="font-bold">{grant.client.name}</bdi>
            {grant.client.verified && !grant.client.claimsToBe
              ? <span className="flex items-center gap-1 text-xs text-success"><IconCircleCheck size={14} />{grant.client.domain}</span>
              : <span className="text-xs text-warning">{a.unverified} · <bdi>{grant.client.domain}</bdi></span>}
          </div>
          <p className="mt-1 text-fg-muted">{org && <><bdi>{grant.userName}</bdi> · </>}{t.oauth[grant.access]} · {grant.orgs.map(o => o.name).join(', ')}</p>
        </div>
        <div className="space-y-1 text-xs text-fg-muted">
          <p>{a.since} · {fmt.date(grant.createdAt, { dateStyle: 'medium' })}</p>
          <p>{t.apiKeys.lastUsed} · {grant.lastUsedAt ? <time title={fmt.date(grant.lastUsedAt, { dateStyle: 'medium', timeStyle: 'short' })}>{fmt.relativeTime(grant.lastUsedAt)}</time> : t.common.never}</p>
        </div>
        <Button size="sm" onClick={() => setConfirm(true)}>{action}</Button>
      </div>
      <details className="mt-3 space-y-2 text-[13px] text-fg-muted" onToggle={e => setExpanded(e.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold">{a.activity}</summary>
        {expanded && <Activity id={grant.id} />}
      </details>
      {confirm && <ConfirmDialog title={(remove ? a.removeConfirm : a.confirm).replace('{client}', () => grant.client.name)}
        description={remove ? a.removeLoss.replace('{org}', () => org) : a.loss}
        confirmLabel={action} onClose={() => setConfirm(false)} onConfirm={disconnect} />}
    </li>
  );
}

export function Connections({ grants, org }: { grants: Grant[]; org?: string }) {
  const { t } = useT();
  if (!grants.length) return <p className="rounded-lg border border-dashed border-border p-5 text-center text-fg-muted">{t.assistants.empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
      {grants.map(grant => <Connection key={grant.id} grant={grant} org={org} />)}
    </ul>
  );
}
