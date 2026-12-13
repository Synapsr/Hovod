import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconArrowUpRight, IconCircleCheck, IconClock, IconCopy, buttonClasses, copyText } from '../ui/index.js';
import type { Access } from './client.js';
import { clients, installLinks, type Client } from './setup.js';

export function Snippet({ label, value }: { label: string; value: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState<boolean>();
  useEffect(() => {
    if (copied === undefined) return;
    const timer = window.setTimeout(() => setCopied(undefined), copied ? 2000 : 5000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="min-w-0 rounded-md border border-border bg-background px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-fg-muted">{label}</span>
        <Button size="sm" variant="ghost" aria-label={t.ui.copyValue.replace('{label}', label)}
          icon={<IconCopy size={14} />} onClick={async () => setCopied(await copyText(value))}>
          {copied ? t.common.copied : t.common.copy}
        </Button>
      </div>
      <pre dir="ltr" className="my-1 whitespace-pre-wrap font-mono text-xs leading-5 [overflow-wrap:anywhere]">{value}</pre>
      <span role="status" className={copied === false ? 'text-xs text-danger' : 'sr-only'}>
        {copied === false ? t.ui.copyFailed : copied ? t.ui.copiedToClipboard : ''}
      </span>
    </div>
  );
}

function Launch({ links }: { links: [string, string][] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {links.map(([label, href], i) => (
        <a key={href} href={href} target={href.startsWith('https:') ? '_blank' : undefined} rel="noreferrer"
          className={buttonClasses({ variant: i ? 'secondary' : 'primary', className: 'max-w-full whitespace-normal! text-center' })}>
          {label}<IconArrowUpRight size={16} />
        </a>
      ))}
    </div>
  );
}

export function Guide({ client, url }: { client: Client; url: string }) {
  const { t: { assistants: a }, fmt } = useT();
  const links = installLinks(url);
  const guides: Record<Client, { steps: ReactNode[]; note?: string; links?: [string, string][] }> = {
    claude: {
      steps: [a.claude1, a.claude2, a.claude3], note: a.claudeNote,
      links: [[a.claudeOpen, 'https://claude.ai/customize/connectors']],
    },
    chatgpt: {
      steps: [a.chat1, a.chat2, a.chat3], note: a.chatNote,
      links: [[a.chatOpen, 'https://chatgpt.com/plugins']],
    },
    'claude-code': {
      steps: [<Snippet label={a.terminal} value={`claude mcp add --transport http --scope user hovod ${url}`} />, a.code, a.allow],
    },
    'grok-build': { steps: [a.grok1, a.grok2, a.allow], links: [[a.grok, links.grok]] },
    vscode: {
      steps: [a.vs1, a.vs2, a.allow], links: [[a.vs, links.vscode], [a.insiders, links.insiders], [a.browser, links.browser]],
    },
    codex: {
      steps: [<Snippet label={a.terminal} value={`codex mcp add hovod --url ${url}`} />,
        <Snippet label={a.login} value="codex mcp login hovod" />, a.allow],
    },
    other: {
      steps: [a.generic, <div className="space-y-2">
        <Snippet label="Gemini CLI" value={`gemini mcp add hovod ${url} --transport http`} />
        <Snippet label="Devin Desktop · ~/.config/devin/mcp_config.json"
          value={JSON.stringify({ mcpServers: { hovod: { url, transport: 'http' } } }, null, 2)} />
      </div>, a.mistral],
    },
  };
  const guide = guides[client];
  return (
    <div className="space-y-4 py-5">
      <ol className="space-y-3">
        {guide.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-3">
            <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-subtle text-xs font-bold text-accent-text">{fmt.integer(i + 1)}</span>
            <div className="min-w-0 flex-1 leading-6">{step}</div>
          </li>
        ))}
      </ol>
      {guide.note && <p className="max-w-3xl text-[13px] leading-5 text-fg-muted">{guide.note}</p>}
      {guide.links && <Launch links={guide.links} />}
    </div>
  );
}

export function Detection({ client, status }: {
  client: Client; status?: { name: string; org?: string; access: Access };
}) {
  const { t: { assistants: a }, fmt } = useT();
  const prompts = [a.prompt1, a.prompt2, a.prompt3.replace('{url}', 'https://example.com/video.mp4')];
  const message = status
    ? (status.org ? a.connected.replace('{org}', () => status.org!) : a.authorized).replace('{client}', () => status.name)
    : client === 'other' ? a.waitingOther : a.waiting.replace('{client}', clients[client]);
  return (
    <div className="space-y-3">
      <p role="status" className="flex items-center gap-2 font-semibold text-fg-muted">
        {status ? <IconCircleCheck className="text-success" /> : <IconClock size={16} />}{message}
      </p>
      {status?.org && (
        <div className="space-y-2">
          {prompts.slice(0, status.access === 'read' ? 1 : 3).map((prompt, i) =>
            <Snippet key={prompt} label={a.try + ' · ' + fmt.integer(i + 1)} value={prompt} />)}
        </div>
      )}
    </div>
  );
}
