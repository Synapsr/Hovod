import { readFileSync } from 'node:fs';
import { appUrl, mcpAllowedOrigins } from '../env.js';

/** Path of the MCP endpoint, at the root of the host (not under `/v1`). */
export const MCP_PATH = '/mcp';

/** The address users paste into their assistant. */
export const MCP_URL = `${appUrl}${MCP_PATH}`;

/** RFC 9728 protected-resource metadata of `/mcp`, named in every 401. */
export const PROTECTED_RESOURCE_METADATA_URL = `${appUrl}/.well-known/oauth-protected-resource${MCP_PATH}`;

/** Upper bound of the scopes a client may ask for; the user picks the actual level at consent. */
export const ADVERTISED_SCOPE = 'read write admin offline_access';

/** API version, reported as the MCP server version. */
export const SERVER_VERSION: string = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: unknown };
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

/** The Hovod mark in its tile (the dashboard favicon), shown by clients next to the server name. */
export const SERVER_ICON = {
  src: `data:image/svg+xml;base64,${Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
    + '<rect fill="#2f5cff" width="32" height="32" rx="6"/>'
    + '<path fill="#ffffff" d="M8 6h7l-1.9 8h7L22 6h7l-4.8 20h-7l1.8-8h-7l-1.8 8h-7Z"/></svg>',
  ).toString('base64')}`,
  mimeType: 'image/svg+xml',
  sizes: ['any'],
};

/** Dashboard and public pages a tool result can point to. */
export const links = {
  billing: `${appUrl}/settings?tab=billing`,
  apiKeys: `${appUrl}/api-keys`,
  assistants: `${appUrl}/assistants`,
  upload: `${appUrl}/videos/new`,
  members: `${appUrl}/members`,
  video: (id: string) => `${appUrl}/videos/${encodeURIComponent(id)}`,
  watch: (playbackId: string) => `${appUrl}/watch/${encodeURIComponent(playbackId)}`,
  embed: (playbackId: string) => `${appUrl}/embed/${encodeURIComponent(playbackId)}`,
};

/** Sizes and budgets shared by the tools. */
export const LIMITS = {
  /** Default and maximum page size of list tools. */
  PAGE_DEFAULT: 20,
  PAGE_MAX: 50,
  /** Transcript and document pages stay under this many characters (some clients warn above ~10k tokens). */
  TEXT_PAGE_CHARS: 30_000,
  /** One in-process REST call is abandoned after this long (clients commonly give a tool 60 s). */
  INJECT_TIMEOUT_MS: 25_000,
  /** Lifetime of the internal session a tool call uses for REST. */
  INTERNAL_JWT_TTL_SEC: 60,
  /** A confirmation token or a pending confirmation is valid this long. */
  CONFIRM_TTL_SEC: 300,
  /** Recording a redeemed confirmation must answer within this long, or the action does not run. */
  CONFIRM_CLAIM_TIMEOUT_MS: 5_000,
  /** Images fetched from a URL (thumbnail, logo). */
  IMAGE_MAX_BYTES: 10 * 1024 * 1024,
  IMAGE_TIMEOUT_MS: 10_000,
  /** Rejected credentials per IP per minute before `/mcp` answers 429 instead of 401. */
  AUTH_FAILURES_PER_MIN: 10,
  /** Requests without any credential (sign-in discovery) per IP per minute on `/mcp`. */
  DISCOVERY_PROBES_PER_MIN: 300,
  /** Requests per connection (OAuth grant or API key) per minute on `/mcp`. */
  REQUESTS_PER_CONNECTION_PER_MIN: 240,
  /** Largest JSON-RPC body accepted on `/mcp`. */
  BODY_MAX_BYTES: 1_048_576,
} as const;

const APP_ORIGIN = new URL(appUrl).origin;

/**
 * Whether a browser origin may call `/mcp` (spec: servers MUST validate
 * `Origin`). `APP_URL`'s own origin always may; `MCP_ALLOWED_ORIGINS` adds
 * others, and `*` turns the check off.
 */
export function originAllowed(origin: string): boolean {
  if (mcpAllowedOrigins === '*') return true;
  let normalized: string;
  try {
    normalized = new URL(origin).origin;
  } catch {
    return false;
  }
  if (normalized === 'null') return false;
  if (normalized === APP_ORIGIN) return true;
  return mcpAllowedOrigins.some((allowed) => {
    try {
      return new URL(allowed).origin === normalized;
    } catch {
      return false;
    }
  });
}
