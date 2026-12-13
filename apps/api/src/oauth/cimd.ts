import https from 'node:https';
import { OAUTH_LIMITS, OAUTH_TTL, BlockedUrlError, parsePublicHttpUrl, publicLookup } from '@hovod/db';
import { classifyRedirectUri, hasUserInfo } from './redirect.js';
import { cleanLabel } from './crypto.js';

/**
 * Client ID Metadata Documents: the `client_id` is an https URL that serves
 * the client's metadata as JSON. Hovod fetches it itself (public addresses
 * only, no redirects, 5 s, 16 KB) and caches it.
 */

export interface CimdFetchResult {
  status: number;
  contentType: string | null;
  cacheControl: string | null;
  body: string;
}

/** Fetches a CIMD document. Injectable so tests never depend on the network (the URL guard refuses local fixtures). */
export type CimdFetcher = (url: URL) => Promise<CimdFetchResult>;

export interface CimdClient {
  clientId: string;
  name: string;
  redirectUris: string[];
  metadata: Record<string, string>;
}

export class CimdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CimdError';
  }
}

/** True for client ids that are CIMD URLs: https, a host, a path other than `/`, no fragment or credentials. */
export function isCimdClientId(clientId: unknown): boolean {
  if (typeof clientId !== 'string' || clientId.length > OAUTH_LIMITS.REDIRECT_URI_MAX_LENGTH) return false;
  if (!clientId.startsWith('https://') || clientId.includes('#') || clientId.includes('\\') || hasUserInfo(clientId)) return false;
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return false;
  }
  return !!url.hostname && !url.username && !url.password && url.pathname !== '/' && url.pathname !== '';
}

/** Metadata kept from the document (strings only, for display). */
const KEPT_METADATA = ['client_uri', 'logo_uri', 'policy_uri', 'tos_uri', 'software_id', 'software_version'] as const;

/**
 * A client-provided metadata value worth keeping: text within the length
 * limit, and for the `*_uri` fields an https URL (never `javascript:` or
 * `data:`, which a page could one day turn into a link).
 */
export function keptMetadataValue(key: string, value: unknown): string | null {
  if (typeof value !== 'string' || value.length > OAUTH_LIMITS.REDIRECT_URI_MAX_LENGTH) return null;
  if (!key.endsWith('_uri')) return value;
  if (!/^https:\/\//i.test(value) || value.includes('\\') || hasUserInfo(value)) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

/** Check a fetched document against the client id it was fetched for. Throws {@link CimdError}. */
export function validateCimdDocument(clientId: string, document: unknown): CimdClient {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new CimdError('client metadata document is not a JSON object');
  }
  const doc = document as Record<string, unknown>;
  if (doc.client_id !== clientId) throw new CimdError('client_id in the document does not match its URL');
  if ('client_secret' in doc || 'client_secret_expires_at' in doc) {
    throw new CimdError('client metadata document must not contain a client secret');
  }
  const method = doc.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none') {
    throw new CimdError('only public clients (token_endpoint_auth_method "none") are supported');
  }
  if (doc.grant_types !== undefined) {
    if (!Array.isArray(doc.grant_types) || !doc.grant_types.includes('authorization_code')) {
      throw new CimdError('grant_types must include authorization_code');
    }
  }
  if (doc.response_types !== undefined) {
    if (!Array.isArray(doc.response_types) || doc.response_types.length === 0 || !doc.response_types.includes('code')) {
      throw new CimdError('response_types must include code');
    }
  }
  const uris = doc.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) throw new CimdError('redirect_uris must be a non-empty array');
  if (uris.length > OAUTH_LIMITS.CIMD_MAX_REDIRECT_URIS) throw new CimdError('too many redirect_uris');
  for (const uri of uris) {
    const check = classifyRedirectUri(uri);
    if (!check.ok) throw new CimdError(`invalid redirect URI: ${check.reason}`);
  }

  const metadata: Record<string, string> = {};
  for (const key of KEPT_METADATA) {
    const value = keptMetadataValue(key, doc[key]);
    if (value !== null) metadata[key] = value;
  }
  const host = new URL(clientId).hostname;
  return {
    clientId,
    name: cleanLabel(doc.client_name, OAUTH_LIMITS.CLIENT_NAME_MAX_LENGTH) ?? host,
    redirectUris: [...new Set(uris as string[])],
    metadata,
  };
}

/** Cache lifetime from `Cache-Control`, clamped to 5 min – 24 h (`no-store`/`no-cache` → the minimum). */
export function cacheSecondsFrom(cacheControl: string | null): number {
  const min = OAUTH_TTL.CIMD_CACHE_MIN_SECONDS;
  const max = OAUTH_TTL.CIMD_CACHE_MAX_SECONDS;
  if (!cacheControl) return min;
  const value = cacheControl.toLowerCase();
  if (/\b(no-store|no-cache)\b/.test(value)) return min;
  const match = /\bmax-age\s*=\s*"?(\d+)"?/.exec(value);
  if (!match) return min;
  return Math.min(max, Math.max(min, Number(match[1])));
}

/** Fetch and validate a CIMD document. Throws {@link CimdError}. */
export async function fetchCimdDocument(
  clientId: string,
  fetcher: CimdFetcher,
): Promise<{ client: CimdClient; cacheSeconds: number }> {
  if (!isCimdClientId(clientId)) throw new CimdError('client_id is not an https URL with a path');
  let result: CimdFetchResult;
  try {
    result = await fetcher(new URL(clientId));
  } catch (err) {
    if (err instanceof CimdError) throw err;
    if (err instanceof BlockedUrlError) throw new CimdError('client metadata URL is not a public address');
    throw new CimdError('client metadata document could not be fetched');
  }
  if (result.status !== 200) throw new CimdError(`client metadata document answered HTTP ${result.status}`);
  const type = (result.contentType ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json' && !type.endsWith('+json')) {
    throw new CimdError('client metadata document is not JSON');
  }
  if (Buffer.byteLength(result.body) > OAUTH_LIMITS.CIMD_MAX_BYTES) throw new CimdError('client metadata document is too large');
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    throw new CimdError('client metadata document is not valid JSON');
  }
  return { client: validateCimdDocument(clientId, parsed), cacheSeconds: cacheSecondsFrom(result.cacheControl) };
}

/**
 * Default fetcher: https only, public addresses checked on the very socket
 * that connects (DNS rebinding), redirects never followed, 5 s, 16 KB.
 */
export const defaultCimdFetcher: CimdFetcher = (url) => new Promise((resolve, reject) => {
  try {
    parsePublicHttpUrl(url, { requireHttps: true });
  } catch (err) {
    reject(err);
    return;
  }
  const request = https.request(url, {
    method: 'GET',
    headers: { Accept: 'application/json', 'User-Agent': 'Hovod-OAuth/1' },
    lookup: publicLookup,
    agent: false,
    rejectUnauthorized: true,
    signal: AbortSignal.timeout(OAUTH_LIMITS.CIMD_TIMEOUT_MS),
  }, (response) => {
    const status = response.statusCode ?? 0;
    const header = (name: string) => {
      const value = response.headers[name];
      return Array.isArray(value) ? value.join(', ') : value ?? null;
    };
    if (status !== 200) {
      response.destroy();
      resolve({ status, contentType: header('content-type'), cacheControl: header('cache-control'), body: '' });
      return;
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    response.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > OAUTH_LIMITS.CIMD_MAX_BYTES) {
        response.destroy();
        request.destroy();
        reject(new CimdError('client metadata document is too large'));
        return;
      }
      chunks.push(chunk);
    });
    response.on('error', reject);
    response.on('end', () => resolve({
      status,
      contentType: header('content-type'),
      cacheControl: header('cache-control'),
      body: Buffer.concat(chunks).toString('utf8'),
    }));
  });
  request.on('error', reject);
  request.end();
});
