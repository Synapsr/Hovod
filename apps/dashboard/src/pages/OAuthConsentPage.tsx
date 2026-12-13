import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { clearToken, getUser, loginUrlFromHere } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { HovodLogo } from '../components/HovodLogo.js';
import { Avatar, Button, Checkbox, IconCircleCheck, IconTriangleAlert, Skeleton } from '../components/ui/index.js';
import { assistants } from '../components/assistants/api.js';
import {
  allowedAccess, channelName, decision, decisionProblem, initialSelection, levels, requestUnusable,
  type Access, type DecisionProblem, type Preview,
} from '../components/assistants/client.js';

/** True once the signed request has expired (checked every few seconds while the screen is open). */
function useExpired(expiresAt: string) {
  const deadline = Date.parse(expiresAt);
  const [expired, setExpired] = useState(() => Date.now() >= deadline);
  useEffect(() => {
    if (expired || Number.isNaN(deadline)) return;
    const timer = window.setInterval(() => { if (Date.now() >= deadline) setExpired(true); }, 5000);
    return () => window.clearInterval(timer);
  }, [deadline, expired]);
  return expired;
}

function Consent({ preview, request, onRefresh }: { preview: Preview; request: string; onRefresh: () => void }) {
  const { t } = useT();
  const o = t.oauth;
  const { client, organizations, requestedAccess, redirect, user } = preview;
  const clientName = client.claimsToBe ? o.claims.replace('{name}', () => client.name) : client.name;
  const [selected, setSelected] = useState(() => initialSelection(preview));
  const [choice, setChoice] = useState<Access>(() => preview.existingGrant?.access ?? preview.defaultAccess);
  const [pending, setPending] = useState<'allow' | 'deny'>();
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<DecisionProblem>();
  const expired = useExpired(preview.expiresAt);
  const access = allowedAccess(choice, organizations, selected, requestedAccess);
  const account = [user.name, user.email].filter(Boolean).join(' · ');
  const destination = redirect.kind === 'loopback' ? o.thisComputer : redirect.host;
  const verified = client.verified && !client.claimsToBe;

  function toggle(id: string) {
    const next = selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id];
    setSelected(next);
    setChoice(allowedAccess(choice, organizations, next, requestedAccess));
  }

  async function decide(allow: boolean) {
    if (pending || (allow && !selected.length)) return;
    // Another account signed in from a different tab: the preview belongs to someone else.
    if (getUser()?.sub !== user.id) {
      window.location.reload();
      return;
    }
    setPending(allow ? 'allow' : 'deny');
    setProblem(undefined);
    try {
      const { redirectTo } = await assistants.decide(decision(request, allow, preview, selected, access));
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
      setProblem(decisionProblem(e));
      setPending(undefined);
    }
  }

  if (expired || problem === 'expired') return <p role="alert">{o.expired}</p>;
  if (done) return <p role="status">{o.done.replace('{client}', () => clientName)}</p>;
  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex items-center justify-center gap-3">
          <HovodLogo variant="mark" className="size-10" /><span aria-hidden className="text-xl text-fg-muted">⇄</span>
          <Avatar size="lg" shape="square" name={clientName} />
        </div>
        <h1 className="text-center text-xl font-bold tracking-tight">{o.title.replace('{client}', () => clientName)}</h1>
        {verified ? (
          <div className="space-y-1 text-center">
            <p className="flex items-center justify-center gap-1 font-semibold text-success"><IconCircleCheck size={16} />{o.verified.replace('{domain}', () => client.domain)}</p>
            <p className="text-fg-muted">{o.returnsTo} <bdi dir="ltr" className="font-semibold text-fg">{destination}</bdi></p>
          </div>
        ) : (
          <p className="flex items-start gap-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-warning">
            <IconTriangleAlert className="mt-0.5 shrink-0" />
            <span>{(redirect.kind === 'loopback' ? o.unverifiedLocal : o.unverified).split('{domain}').flatMap((part, i) =>
              i ? [<bdi key={i} dir="ltr" className="font-semibold">{redirect.host}</bdi>, part] : [part])}</span>
          </p>
        )}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border py-3 text-fg-muted">
        <p>{o.account} <bdi className="font-semibold text-fg">{account}</bdi></p>
        <Button variant="link" disabled={!!pending} onClick={() => { clearToken(); window.location.replace(loginUrlFromHere()); }}>{o.switch}</Button>
      </div>
      <fieldset disabled={!!pending} className="min-w-0 space-y-3">
        <legend className="mb-3 font-bold">{o.orgs}</legend>
        {organizations.map(org => (
          <Checkbox key={org.id} checked={selected.includes(org.id)} onChange={() => toggle(org.id)}
            label={<><bdi>{org.name}</bdi> · {t.members[org.role]}</>}
            description={org.entitlement === 'pending' || org.entitlement === 'readonly' ? o.pending : undefined} />
        ))}
        {!selected.length && <p role="status" className="text-warning">{o.required}</p>}
      </fieldset>
      <fieldset disabled={!!pending} className="min-w-0 space-y-2">
        <legend className="mb-2 font-bold">{o.access}</legend>
        {levels.map(level => {
          const disabled = allowedAccess(level, organizations, selected, requestedAccess) !== level;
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
      <details className="text-[13px] leading-5 text-fg-muted">
        <summary className="cursor-pointer font-semibold">{o.readDetails}</summary>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          <li>{o.readVideos}</li>
          <li>{o.readSettings}</li>
          <li>{o.readMembers}</li>
          <li>{o.readAdmins}</li>
          <li>{o.readKeys}</li>
        </ul>
      </details>
      <p className="text-[13px] leading-5 text-fg-muted">{o.note.replace('{client}', () => clientName)}</p>
      {problem && (
        <div role="alert" className="space-y-2 text-danger">
          <p>{o[problem]}</p>
          {problem === 'changed' && <Button onClick={onRefresh}>{o.refresh}</Button>}
        </div>
      )}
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
  const [version, setVersion] = useState(0);
  const preview = useQuery({
    queryKey: ['oauth-consent', getUser()?.sub, request], queryFn: () => assistants.preview(request),
    enabled: !!request, retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  async function refresh() {
    await preview.refetch();
    setVersion(v => v + 1);
  }
  return (
    <main className="min-h-screen bg-background px-3 py-5 text-sm text-fg sm:py-10">
      <div className="mx-auto max-w-xl rounded-xl border border-border bg-surface p-4 shadow-sm [overflow-wrap:anywhere] sm:p-7">
        {!request || requestUnusable(preview.error) ? <p role="alert">{t.oauth.expired}</p> :
          preview.isError ? <div role="alert">{t.oauth.error}{' '}
            <Button onClick={() => void preview.refetch()}>{t.common.retry}</Button>
          </div> :
          !preview.data ? <Skeleton className="h-52" /> :
            <Consent key={`${request}:${version}`} request={request} preview={preview.data} onRefresh={() => void refresh()} />}
      </div>
    </main>
  );
}
