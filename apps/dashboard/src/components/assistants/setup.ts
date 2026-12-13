import type { Grant } from './client.js';

export const clients = {
  claude: 'Claude', chatgpt: 'ChatGPT', 'claude-code': 'Claude Code',
  'grok-build': 'Grok Build', vscode: 'VS Code', codex: 'Codex', other: '',
};
export type Client = keyof typeof clients;

export function detectClient(name: string): Client {
  if (/claude[ -]?code/i.test(name)) return 'claude-code';
  if (/claude/i.test(name)) return 'claude';
  if (/codex/i.test(name)) return 'codex';
  if (/chatgpt/i.test(name)) return 'chatgpt';
  if (/visual studio code|vs[ -]?code/i.test(name)) return 'vscode';
  if (/cursor|grok build/i.test(name)) return 'grok-build';
  return 'other';
}

/**
 * What the setup panel shows for the chosen assistant: its latest connection
 * (once used, the organization it acts on). Apps Hovod cannot name ("Other")
 * only count when they were connected or first used after `since`, so an
 * older connection is never taken for the one being set up.
 */
export function connection(grants: Grant[], client: Client, since?: number) {
  const recent = (g: Grant) => since === undefined || [g.createdAt, g.firstUsedAt].some(at => at !== null && Date.parse(at) >= since);
  const grant = grants.filter(g => detectClient(g.client.name) === client && (client !== 'other' || recent(g)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!grant) return;
  const org = grant.organizations.find(o => o.active) ?? grant.organizations[0];
  return { name: grant.client.name, org: grant.firstUsedAt ? org?.name : undefined, access: grant.access };
}

export function address(value?: string | null) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password &&
      url.pathname === '/mcp' && !url.search && !url.hash) return url;
  } catch { /* No usable server address. */ }
}

export function isPrivate(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[')) return /^\[(?:f[cd]|fe[89ab]|::1?\])/.test(host);
  return !host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host) ||
    /^(?:127|10|0|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(host);
}

export function installLinks(url: string) {
  const config = encodeURIComponent(JSON.stringify({ name: 'hovod', type: 'http', url }));
  const vscode = `vscode:mcp/install?${config}`;
  return {
    vscode, insiders: `vscode-insiders:mcp/install?${config}`,
    browser: `https://vscode.dev/redirect?url=${encodeURIComponent(vscode)}`,
    grok: 'cursor://anysphere.cursor-deeplink/mcp/install?name=Hovod&config=' + encodeURIComponent(btoa(JSON.stringify({ url }))),
  };
}

export function configuration(client: Client, url: string, key: string) {
  const headers = { Authorization: `Bearer ${key}` };
  switch (client) {
    case 'claude-code': return `claude mcp add --transport http --scope user hovod ${url} --header "Authorization: Bearer ${key}"`;
    case 'vscode': return JSON.stringify({ servers: { hovod: { type: 'http', url, headers } } }, null, 2);
    case 'grok-build': return JSON.stringify({ mcpServers: { hovod: { url, headers } } }, null, 2);
    case 'codex': return `[mcp_servers.hovod]\nurl = "${url}"\nbearer_token_env_var = "HOVOD_API_KEY"`;
    default: return `Authorization: Bearer ${key}`;
  }
}
