import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../lib/i18n/index.js';
import { useServerConfig } from '../lib/server-config.js';
import { useSubscription } from '../components/SubscriptionGate.js';
import { Badge, Button, CopyField, IconCheck, Skeleton, TabPanel, Tabs } from '../components/ui/index.js';
import { QueryBlock } from '../components/team/Controls.js';
import { assistants } from '../components/assistants/api.js';
import { canAdmin, channelName } from '../components/assistants/client.js';
import { clients, address, connection, type Client } from '../components/assistants/setup.js';
import { Detection, Guide } from '../components/assistants/Guide.js';
import { Connections } from '../components/assistants/Connections.js';
import { Advanced } from '../components/assistants/Advanced.js';
import { Troubleshooting } from '../components/assistants/Troubleshooting.js';

function Connect({ url, privateStorage }: { url: URL; privateStorage?: boolean }) {
  const { t } = useT();
  const a = t.assistants;
  const { me, cloud } = useSubscription();
  const [params] = useSearchParams();
  const ids = Object.keys(clients) as Client[];
  const client = ids.find(id => id === params.get('client')) ?? 'claude';
  const [start] = useState(Date.now);
  const cache = useQueryClient();
  const admin = canAdmin(me?.org.role);
  const mine = useQuery({
    queryKey: ['assistant-grants', me?.user.id], queryFn: () => assistants.grants(), enabled: !!me,
    refetchInterval: () => Date.now() - start < 600000 ? 3000 : false, refetchIntervalInBackground: false,
  });
  const all = useQuery({
    queryKey: ['assistant-grants', me?.user.id, me?.org.id], queryFn: () => assistants.grants(true), enabled: admin,
    refetchInterval: () => Date.now() - start < 600000 ? 3000 : false, refetchIntervalInBackground: false,
  });
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = () => void cache.invalidateQueries({ queryKey: ['assistant-grants'] });
    return () => channel.close();
  }, [cache]);

  return (
    <>
      <section className="rounded-lg border border-border bg-surface px-4 py-5 sm:px-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{a.address}</h2>
            {url.protocol === 'https:' && <Badge tone="success" icon={<IconCheck size={12} />}>HTTPS</Badge>}
          </div>
          <CopyField hideLabel label={a.address} value={url.href} />
          {!cloud && <Troubleshooting url={url} privateStorage={privateStorage} />}
        </div>
        <Tabs className="mt-3 [&_[role=tablist]]:flex-wrap [&_[role=tablist]]:gap-y-0 [&_button]:min-h-11"
          label={a.choose} param="client" items={ids.map(id => ({ value: id, label: clients[id] || a.other }))}>
          {ids.map(id => <TabPanel key={id} value={id}><Guide client={id} url={url.href} /></TabPanel>)}
        </Tabs>
        {mine.isSuccess && <div className="border-t border-border pt-4">
          <Detection client={client} status={connection(mine.data, client, start)} />
        </div>}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight">{a.list}</h2>
        <QueryBlock query={mine} error={t.common.failedToLoad}>{grants => <Connections grants={grants} />}</QueryBlock>
      </section>
      {admin && me && <details className="space-y-3">
        <summary className="cursor-pointer font-semibold">{a.all.replace('{org}', () => me.org.name)}</summary>
        <QueryBlock query={all} error={t.common.failedToLoad}>{grants => <Connections grants={grants} org={me.org.name} />}</QueryBlock>
      </details>}
      {me && <Advanced key={me.org.id} url={url.href} org={me.org} client={client} />}
    </>
  );
}

export function AssistantsPage() {
  const { t } = useT();
  const { config, isLoading, isError } = useServerConfig();
  const { me, refetch } = useSubscription();
  const cache = useQueryClient();
  const url = address(config?.mcp?.url);
  return (
    <div className="max-w-4xl space-y-6 text-sm [overflow-wrap:anywhere]">
      <header>
        <h1 className="text-page-title">{t.assistants.title}</h1>
        <p className="mt-1 text-fg-muted">{t.assistants.subtitle}</p>
      </header>
      {isLoading ? <Skeleton className="h-52" /> : isError || !me ?
        <div role="alert">{t.common.failedToLoad} <Button onClick={() => { refetch(); void cache.invalidateQueries({ queryKey: ['config'] }); }}>{t.common.retry}</Button></div>
        : !url || config?.mcp?.enabled === false ? <p role="status">{t.assistants.disabled}</p>
        : <Connect url={url} privateStorage={config?.mcp?.privateStorage} />}
    </div>
  );
}
