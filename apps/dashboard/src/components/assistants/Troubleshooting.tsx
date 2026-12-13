import { useQuery } from '@tanstack/react-query';
import { API_BASE } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { isPrivate } from './setup.js';
import { Snippet } from './Guide.js';

export function Troubleshooting({ url, privateStorage }: { url: URL; privateStorage?: boolean }) {
  const { t: { assistants: a } } = useT();
  const local = url.protocol !== 'https:' || isPrivate(url.hostname);
  const mismatch = url.origin !== window.location.origin;
  const metadata = useQuery({
    queryKey: ['mcp-metadata', url.href], retry: false,
    queryFn: async ({ signal }) => {
      const res = await fetch(API_BASE + '/.well-known/oauth-protected-resource/mcp', { signal, credentials: 'omit' });
      if (!res.ok) return false;
      const body = await res.json();
      return body.resource === url.href && body.authorization_servers?.includes(url.origin) === true;
    },
  });
  const broken = metadata.isError || metadata.data === false;
  if (!local && !mismatch && !privateStorage && !broken) return null;
  return (
    <aside className="space-y-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-[13px] leading-5">
      {local && <p>{a.private.replace('{url}', url.href)}{' '}
        <a className="underline" href="https://caddyserver.com/docs/automatic-https" rel="noreferrer" target="_blank">Caddy HTTPS</a> ·{' '}
        <a className="underline" href="https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/" rel="noreferrer" target="_blank">Cloudflare Tunnel</a>
      </p>}
      {mismatch && <p>{a.mismatch.replace('{appUrl}', url.origin).replace('{origin}', location.origin)}</p>}
      {privateStorage && <p>{a.storage}</p>}
      {broken && <p>{a.metadata}</p>}
      <details className="space-y-2">
        <summary className="cursor-pointer font-semibold">{a.help}</summary>
        {broken && <>
          <Snippet label="Caddy" value="reverse_proxy /.well-known/* localhost:3000" />
          <Snippet label="nginx" value="location /.well-known/ { proxy_pass http://localhost:3000; }" />
        </>}
        <p>{a.faq}</p>
      </details>
    </aside>
  );
}
