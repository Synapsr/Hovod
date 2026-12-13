import { OAUTH_LIMITS } from '@hovod/db';

/**
 * Redirect URI rules (OAuth 2.1, RFC 8252):
 * - https URIs, or http on a loopback host (`127.0.0.1`, `localhost`, `[::1]`);
 * - private-use schemes of native apps (`cursor://…`), labelled on the consent screen;
 * - no fragment, no wildcard, no credentials, no whitespace.
 * Matching is an exact string comparison; the only flexibility is the port of
 * a loopback URI, which native apps pick at run time (RFC 8252 §7.3).
 */

export type RedirectKind = 'https' | 'loopback' | 'private_use';

export type RedirectCheck = { ok: true; kind: RedirectKind } | { ok: false; reason: string };

/** Schemes a browser would run or open locally instead of handing back to an app. */
const FORBIDDEN_SCHEMES = new Set([
  'javascript', 'data', 'file', 'vbscript', 'about', 'blob', 'filesystem', 'view-source',
  'ws', 'wss', 'ftp', 'mailto', 'tel', 'sms', 'chrome', 'chrome-extension', 'moz-extension', 'resource',
]);

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** `http://<loopback host>[:port]<rest>` split without URL normalisation (so `..` or `%2e` cannot sneak through). */
const LOOPBACK_RE = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?(\/[^#]*)?$/;

/** True when the authority (`//…` up to the path or query) carries user info, even empty (`https://@host`). */
export function hasUserInfo(uri: string): boolean {
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(uri);
  return match !== null && match[1]!.includes('@');
}

export function classifyRedirectUri(uri: unknown): RedirectCheck {
  if (typeof uri !== 'string' || uri.length === 0) return { ok: false, reason: 'redirect URI must be a non-empty string' };
  if (uri.length > OAUTH_LIMITS.REDIRECT_URI_MAX_LENGTH) return { ok: false, reason: 'redirect URI is too long' };
  if (/[\s\u0000-\u001f\u007f]/.test(uri)) return { ok: false, reason: 'redirect URI contains whitespace or control characters' };
  if (uri.includes('#')) return { ok: false, reason: 'redirect URI must not contain a fragment' };
  if (uri.includes('*')) return { ok: false, reason: 'redirect URI must not contain a wildcard' };
  // URL parsers read `\` as `/` in web URLs, so the string would not say where it really goes.
  if (uri.includes('\\')) return { ok: false, reason: 'redirect URI must not contain a backslash' };

  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return { ok: false, reason: 'redirect URI is not a valid absolute URI' };
  }
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (url.username || url.password || hasUserInfo(uri)) return { ok: false, reason: 'redirect URI must not contain credentials' };

  if (scheme === 'https') {
    if (!/^https:\/\//i.test(uri)) return { ok: false, reason: 'redirect URI is not a valid absolute URI' };
    if (!url.hostname) return { ok: false, reason: 'redirect URI has no host' };
    return { ok: true, kind: 'https' };
  }
  if (scheme === 'http') {
    const match = LOOPBACK_RE.exec(uri);
    if (!match || !LOOPBACK_HOSTS.has(url.host.replace(/:\d+$/, ''))) {
      return { ok: false, reason: 'http redirect URIs are only allowed on a loopback address (127.0.0.1, localhost or [::1])' };
    }
    const port = match[2];
    if (port !== undefined && (Number(port) < 1 || Number(port) > 65_535)) return { ok: false, reason: 'redirect URI has an invalid port' };
    return { ok: true, kind: 'loopback' };
  }
  if (!/^[a-z][a-z0-9+.-]*$/.test(scheme) || FORBIDDEN_SCHEMES.has(scheme)) {
    return { ok: false, reason: `redirect URI scheme "${scheme}" is not allowed` };
  }
  return { ok: true, kind: 'private_use' };
}

interface LoopbackParts {
  host: string;
  port: number | null;
  rest: string;
}

function loopbackParts(uri: string): LoopbackParts | null {
  const match = LOOPBACK_RE.exec(uri);
  if (!match) return null;
  const port = match[2] === undefined ? null : Number(match[2]);
  if (port !== null && (port < 1 || port > 65_535)) return null;
  return { host: match[1]!, port, rest: match[3] ?? '/' };
}

export function isLoopbackRedirect(uri: string): boolean {
  return loopbackParts(uri) !== null;
}

/**
 * The registered URI that `requested` matches, or null. Exact match, except
 * that a loopback URI may use any port when the host, path and query are
 * identical.
 */
export function matchRedirectUri(requested: unknown, registered: readonly string[]): string | null {
  if (typeof requested !== 'string' || !classifyRedirectUri(requested).ok) return null;
  for (const candidate of registered) {
    if (candidate === requested) return candidate;
  }
  const asked = loopbackParts(requested);
  if (!asked) return null;
  for (const candidate of registered) {
    const known = loopbackParts(candidate);
    if (known && known.host === asked.host && known.rest === asked.rest) return candidate;
  }
  return null;
}

/**
 * Where the consent screen says the user will be sent back: the host of an
 * http(s) URI, and only the scheme of a private-use one (`evilapp://claude.ai/cb`
 * opens whatever app registered `evilapp`, so it is shown as `evilapp://`).
 */
export function redirectDisplayHost(uri: string): string {
  try {
    const url = new URL(uri);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.host;
    return `${url.protocol}//`;
  } catch {
    return uri;
  }
}

/** Append OAuth response parameters to a redirect URI, keeping its own query. */
export function withQuery(uri: string, params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) search.append(key, value);
  }
  const query = search.toString();
  if (!query) return uri;
  return `${uri}${uri.includes('?') ? '&' : '?'}${query}`;
}
