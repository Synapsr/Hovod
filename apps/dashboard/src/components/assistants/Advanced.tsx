import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import type { MeOrg } from '../../lib/types.js';
import { Button, CopyField, Select } from '../ui/index.js';
import { assistants } from './api.js';
import { canAdmin, type NewKey } from './client.js';
import { clients, configuration, type Client } from './setup.js';
import { Detection, Snippet } from './Guide.js';

const formats = ['claude-code', 'grok-build', 'vscode', 'codex', 'other'] as const;

export function Advanced({ url, org, client }: { url: string; org: MeOrg; client: Client }) {
  const { t, fmt } = useT();
  const a = t.assistants;
  const cache = useQueryClient();
  const [chosen, setFormat] = useState<Client>();
  const format = chosen ?? formats.find(f => f === client) ?? 'claude-code';
  const [secret, setSecret] = useState<NewKey>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [until, setUntil] = useState(0);
  const name = clients[format] || 'MCP';
  const query = useQuery({
    queryKey: ['api-keys', org.id], queryFn: () => assistants.keys(org.id), enabled: !!secret,
    refetchIntervalInBackground: false,
    refetchInterval: q => Date.now() >= until || q.state.data?.find(k => k.id === secret?.id)?.lastUsedAt ? false : 3000,
  });
  const used = query.data?.find(k => k.id === secret?.id)?.lastUsedAt;

  async function create() {
    setFormat(format);
    setPending(true);
    setError('');
    try {
      const result = await assistants.createKey(org.id, name + ' — ' + fmt.date(new Date(), { day: 'numeric', month: 'short' }));
      setUntil(Date.now() + 600000);
      setSecret(result);
      void cache.invalidateQueries({ queryKey: ['api-keys', org.id] });
      void cache.invalidateQueries({ queryKey: ['me'] });
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'api_keys_limit' ? t.apiKeys.serverLimit : t.apiKeys.failedCreate);
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="space-y-4 rounded-lg border border-border p-4">
      <summary className="cursor-pointer font-semibold">{a.advanced}</summary>
      {!canAdmin(org.role) ? <p>{a.member}</p> : <>
        <p className="text-fg-muted">{a.headless.replace('{org}', () => org.name)}</p>
        <Select label={a.choose} value={format} disabled={pending || !!secret} onChange={event => setFormat(event.target.value as Client)}>
          {formats.map(f => <option key={f} value={f}>{clients[f] || a.other}</option>)}
        </Select>
        {secret ? <>
          <p role="status" className="text-warning">{a.once}</p>
          {format === 'codex' && <CopyField label="HOVOD_API_KEY" value={secret.key} />}
          <Snippet label={name} value={configuration(format, url, secret.key)} />
          {query.isError ? <p role="alert">{t.common.failedToLoad} <Button onClick={() => query.refetch()}>{t.common.retry}</Button></p> :
            <Detection client={format} status={{ name, org: used ? org.name : undefined, access: 'read' }} />}
          <Button onClick={() => setSecret(undefined)}>{a.saved}</Button>
        </> : <Button loading={pending} onClick={create}>{t.apiKeys.createKey}</Button>}
        {error && <p role="alert" className="text-danger">{error}</p>}
      </>}
    </details>
  );
}
