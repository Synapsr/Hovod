import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api.js';
import { clearToken, getUser, loginUrlFromHere } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { HovodLogo } from '../components/HovodLogo.js';
import { useMe } from '../components/SubscriptionGate.js';
import { Avatar, Button, Checkbox, IconCircleCheck, IconTriangleAlert, Skeleton } from '../components/ui/index.js';
import { assistants } from '../components/assistants/api.js';
import { allowedAccess, channelName, levels, type Access, type Preview } from '../components/assistants/client.js';

function invalid(error: unknown) {
  return error instanceof ApiError && [400, 404, 410].includes(error.status);
}

function Consent({ preview, request, account }: { preview: Preview; request: string; account: string }) {
  const { t } = useT();
  const o = t.oauth;
  const { client, orgs, requestedAccess } = preview;
  const clientName = client.claimsToBe ? o.claims.replace('{name}', () => client.name) : client.name;
  const [userId] = useState(() => getUser()?.sub);
  const [selected, setSelected] = useState(() => orgs.filter(org => org.id === getUser()?.org).map(org => org.id));
  const [choice, setChoice] = useState<Access>('write');
  const [pending, setPending] = useState<'allow' | 'deny'>();
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const access = allowedAccess(choice, orgs, selected, requestedAccess);

  function toggle(id: string) {
    const next = selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id];
    setSelected(next);
    setChoice(allowedAccess(choice, orgs, next, requestedAccess));
  }

  async function decide(allow: boolean) {
    if (pending || (allow && !selected.length)) return;
    if (getUser()?.sub !== userId) {
      window.location.reload();
      return;
    }
    setPending(allow ? 'allow' : 'deny');
    setError('');
    try {
      const { redirectTo } = await assistants.decide({ request, allow, orgIds: selected, activeOrgId: selected[0], access });
      if (allow) {
        setDone(true);
        try {
          const channel = new BroadcastChannel(channelName);
          channel.postMessage(channelName);
          channel.close();
        } catch { /* The other tab can still poll. */ }
      }
      window.location.replace(redirectTo);
    } catch (e) {
      setDone(false);
      setError(invalid(e) ? o.expired : o.error);
      setPending(undefined);
    }
  }

  if (error === o.expired) return <p role="alert">{error}</p>;
  if (done) return <p role="status">{o.done.replace('{client}', () => clientName)}</p>;
  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex items-center justify-center gap-3">
          <HovodLogo variant="mark" className="size-10" /><span aria-hidden className="text-xl text-fg-muted">⇄</span>
          <Avatar size="lg" shape="square" name={clientName} />
        </div>
        <h1 className="text-center text-xl font-bold tracking-tight">{o.title.replace('{client}', () => clientName)}</h1>
        {client.verified && !client.claimsToBe ?
          <p className="flex items-center justify-center gap-1 font-semibold text-success"><IconCircleCheck size={16} />{o.verified.replace('{domain}', () => client.domain)}</p> :
          <p className="flex items-start gap-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-warning">
            <IconTriangleAlert />{o.unverified.replace('{domain}', () => preview.redirectHost || client.domain)}
          </p>}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border py-3 text-fg-muted">
        <p>{o.account} <bdi className="font-semibold text-fg">{account}</bdi></p>
        <Button variant="link" disabled={!!pending} onClick={() => { clearToken(); window.location.replace(loginUrlFromHere()); }}>{o.switch}</Button>
      </div>
      <fieldset disabled={!!pending} className="min-w-0 space-y-3">
        <legend className="mb-3 font-bold">{o.orgs}</legend>
        {orgs.map(org => (
          <Checkbox key={org.id} checked={selected.includes(org.id)} onChange={() => toggle(org.id)}
            label={<><bdi>{org.name}</bdi> · {t.members[org.role]}</>}
            description={org.entitlement === 'pending' || org.entitlement === 'readonly' ? o.pending : undefined} />
        ))}
        {!selected.length && <p role="status" className="text-warning">{o.required}</p>}
      </fieldset>
      <fieldset disabled={!!pending} className="min-w-0 space-y-2">
        <legend className="mb-2 font-bold">{o.access}</legend>
        {levels.map(level => {
          const disabled = allowedAccess(level, orgs, selected, requestedAccess) !== level;
          const limited = level === 'admin' && disabled && requestedAccess === 'admin';
          return (
            <label key={level} title={limited ? o.limited : undefined}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-checked:border-accent-text has-checked:bg-accent-subtle has-disabled:cursor-default">
              <input type="radio" name="access" value={level} className="mt-0.5 size-4 shrink-0 accent-accent"
                checked={access === level} disabled={disabled} onChange={() => setChoice(level)} />
              <span>
                <span className="block font-semibold">{o[level]}</span>
                <span className="text-[13px] leading-5 text-fg-muted">{o[`${level}Hint`]}{limited && ' ' + o.limited}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="text-[13px] leading-5 text-fg-muted">{o.note.replace('{client}', () => clientName)}</p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="flex justify-end gap-3">
        <Button loading={pending === 'deny'} disabled={!!pending} onClick={() => decide(false)}>{o.deny}</Button>
        <Button variant="primary" loading={pending === 'allow'} disabled={!selected.length || !!pending}
          onClick={() => decide(true)}>{o.allow}</Button>
      </div>
    </div>
  );
}

export function OAuthConsentPage() {
  const { t } = useT();
  const [params] = useSearchParams();
  const request = params.get('request') ?? '';
  const me = useMe();
  const preview = useQuery({
    queryKey: ['oauth-consent', getUser()?.sub, request], queryFn: () => assistants.preview(request),
    enabled: !!request, retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  return (
    <main className="min-h-screen bg-background px-3 py-5 text-sm text-fg sm:py-10">
      <div className="mx-auto max-w-xl rounded-xl border border-border bg-surface p-4 shadow-sm [overflow-wrap:anywhere] sm:p-7">
        {!request || invalid(preview.error) ? <p role="alert">{t.oauth.expired}</p> :
          preview.isError || me.isError ? <div role="alert">{t.oauth.error}{' '}
            <Button onClick={() => { void preview.refetch(); void me.refetch(); }}>{t.common.retry}</Button>
          </div> :
          !preview.data || !me.data ? <Skeleton className="h-52" /> :
            <Consent key={request} request={request} preview={preview.data} account={[me.data.user.name, me.data.user.email].filter(Boolean).join(' · ')} />}
      </div>
    </main>
  );
}
