/**
 * What AI assistants reach: the MCP endpoint (`/mcp`), the OAuth server
 * (`/oauth/*`) with its discovery documents (`/.well-known/*`), and the
 * dashboard's consent page (`/oauth/consent`).
 *
 * One switch turns all of it off. It is on by default; the API entry point
 * applies `MCP_ENABLED` with `setAssistantsEnabled(mcpEnabled)` before any
 * route is registered. When off, the OAuth routes are not mounted, their open
 * CORS policy is not applied, and every path above answers a JSON 404 instead
 * of the dashboard. The nightly OAuth cleanup keeps running either way.
 */

let enabled = true;

export function setAssistantsEnabled(value: boolean): void {
  enabled = value;
}

export function assistantsEnabled(): boolean {
  return enabled;
}

/** The dashboard page (SPA route) where the user approves an assistant. */
export const CONSENT_PAGE_PATH = '/oauth/consent';

const pathOf = (url: string): string => {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
};

/**
 * Paths that belong to the assistant protocols, never to a dashboard page:
 * a request no route answered there gets a JSON 404, not `index.html`. The
 * consent page is not one of them.
 */
export function isAssistantProtocolPath(url: string): boolean {
  const path = pathOf(url);
  if (path === '/mcp' || path.startsWith('/mcp/') || path.startsWith('/.well-known/')) return true;
  return (path === '/oauth' || path.startsWith('/oauth/')) && path !== CONSENT_PAGE_PATH;
}

/** True for the consent page (query string ignored). */
export function isConsentPagePath(url: string): boolean {
  return pathOf(url) === CONSENT_PAGE_PATH;
}
