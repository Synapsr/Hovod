import { and, eq, gt, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import {
  oauthClients,
  OAUTH_CLIENT_KIND,
  OAUTH_ID_LENGTH,
  OAUTH_LIMITS,
  OAUTH_TTL,
  type OAuthClientKind,
} from '@hovod/db';
import { db } from '../db.js';
import { cleanLabel, sha256Hex } from './crypto.js';
import { CimdError, defaultCimdFetcher, fetchCimdDocument, isCimdClientId, keptMetadataValue, type CimdFetcher } from './cimd.js';
import { classifyRedirectUri, isLoopbackRedirect, matchRedirectUri, redirectDisplayHost } from './redirect.js';
import { SlidingWindowLimiter } from './limiter.js';
import { OAuthError } from './errors.js';

export const DCR_CLIENT_ID_PREFIX = 'hvd_dcr_';

export interface OAuthClient {
  /** `oauth_clients.id` */
  pk: string;
  clientId: string;
  kind: OAuthClientKind;
  name: string;
  redirectUris: string[];
}

/** How the consent screen and the connection list present a client. */
export interface ClientView {
  /** The OAuth `client_id`. */
  id: string;
  name: string;
  kind: OAuthClientKind;
  /** A metadata-document (CIMD) client whose code goes back to an https or loopback address listed in that document. */
  verified: boolean;
  /** Verified: the host serving the document. Otherwise where the user is sent back: a host, or `scheme://` for an app link. */
  domain: string;
  /** Set when the name uses a known product name the domain does not belong to (shown as "claims to be …"). */
  claimsToBe: string | null;
}

/* ─── Lookup ─────────────────────────────────────────────── */

const CLIENT_COLUMNS = {
  pk: oauthClients.id,
  clientId: oauthClients.clientId,
  kind: oauthClients.kind,
  name: oauthClients.name,
  redirectUris: oauthClients.redirectUris,
  fetchedAt: oauthClients.fetchedAt,
  cacheUntil: oauthClients.cacheUntil,
};

type ClientRow = {
  pk: string;
  clientId: string;
  kind: string;
  name: string | null;
  redirectUris: string[];
  fetchedAt: Date | null;
  cacheUntil: Date | null;
};

function toClient(row: ClientRow): OAuthClient {
  return {
    pk: row.pk,
    clientId: row.clientId,
    kind: row.kind as OAuthClientKind,
    name: row.name ?? row.clientId,
    redirectUris: row.redirectUris,
  };
}

async function findRow(clientId: string): Promise<ClientRow | null> {
  const [row] = await db.select(CLIENT_COLUMNS)
    .from(oauthClients)
    .where(eq(oauthClients.clientIdHash, sha256Hex(clientId)))
    .limit(1);
  // The hash is the index; the stored id must also match exactly.
  return row && row.clientId === clientId ? row : null;
}

/** A client already known to this server (no fetch), or null. */
export async function findClient(clientId: string): Promise<OAuthClient | null> {
  const row = await findRow(clientId);
  return row ? toClient(row) : null;
}

export async function findClientByPk(pk: string): Promise<OAuthClient | null> {
  const [row] = await db.select(CLIENT_COLUMNS).from(oauthClients).where(eq(oauthClients.id, pk)).limit(1);
  return row ? toClient(row) : null;
}

/* ─── CIMD ───────────────────────────────────────────────── */

let cimdFetcher: CimdFetcher = defaultCimdFetcher;

/** Replace the CIMD fetcher (tests: local fixtures cannot pass the public-address guard). */
export function setCimdFetcher(fetcher: CimdFetcher | null): void {
  cimdFetcher = fetcher ?? defaultCimdFetcher;
}

const cimdFetchLimiter = new SlidingWindowLimiter(OAUTH_LIMITS.CIMD_FETCHES_PER_HOST_PER_MINUTE, 60_000);

async function storeCimd(clientId: string, client: { name: string; redirectUris: string[]; metadata: Record<string, string> }, cacheSeconds: number, now: Date): Promise<void> {
  const cacheUntil = new Date(now.getTime() + cacheSeconds * 1000);
  await db.insert(oauthClients).values({
    id: nanoid(OAUTH_ID_LENGTH.CLIENT),
    clientId,
    clientIdHash: sha256Hex(clientId),
    kind: OAUTH_CLIENT_KIND.CIMD,
    name: client.name,
    redirectUris: client.redirectUris,
    metadata: client.metadata,
    fetchedAt: now,
    cacheUntil,
  }).onDuplicateKeyUpdate({
    set: {
      name: client.name,
      redirectUris: client.redirectUris,
      metadata: client.metadata,
      fetchedAt: now,
      cacheUntil,
    },
  });
}

/**
 * The client named by `clientId`, fetching (or refreshing) its metadata
 * document when it is a CIMD URL. A document that cannot be refreshed is used
 * for up to `OAUTH_TTL.CIMD_STALE_DAYS` after its last successful fetch; a
 * client never fetched is refused. Throws an {@link OAuthError} (`invalid_client`).
 */
export async function resolveClient(clientId: unknown, now = new Date()): Promise<OAuthClient> {
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw new OAuthError('invalid_client', 'client_id is required', 401);
  }
  if (isCimdClientId(clientId)) {
    const cached = await findRow(clientId);
    if (cached && cached.kind === OAUTH_CLIENT_KIND.CIMD && cached.cacheUntil && cached.cacheUntil > now) {
      return toClient(cached);
    }
    const usableStale = cached && cached.kind === OAUTH_CLIENT_KIND.CIMD && cached.fetchedAt
      && cached.fetchedAt.getTime() > now.getTime() - OAUTH_TTL.CIMD_STALE_DAYS * 86_400_000;
    // Per host name, not host and port: other ports must not multiply the budget.
    const host = new URL(clientId).hostname;
    if (!cimdFetchLimiter.hit(host)) {
      if (usableStale) return toClient(cached);
      throw new OAuthError('invalid_client', 'Too many metadata fetches for this client host — try again in a minute', 401);
    }
    try {
      const { client, cacheSeconds } = await fetchCimdDocument(clientId, cimdFetcher);
      await storeCimd(clientId, client, cacheSeconds, now);
      const stored = await findRow(clientId);
      if (!stored) throw new CimdError('client could not be stored');
      return toClient(stored);
    } catch (err) {
      if (!(err instanceof CimdError)) throw err;
      if (usableStale) return toClient(cached);
      throw new OAuthError('invalid_client', `Client metadata document refused: ${err.message}`, 401);
    }
  }
  if (clientId.startsWith(DCR_CLIENT_ID_PREFIX)) {
    const row = await findRow(clientId);
    if (row && row.kind === OAUTH_CLIENT_KIND.DCR) return toClient(row);
  }
  throw new OAuthError('invalid_client', 'Unknown client_id — register the client or use a client metadata document URL', 401);
}

const CLIENT_TOUCH_INTERVAL_MS = 10 * 60_000;
const lastTouch = new Map<string, number>();

/**
 * Record that a client was used (keeps an unused CIMD copy from being purged).
 * At most every 10 minutes per process: a popular app's row is shared by all its users.
 */
export function touchClient(pk: string, now = Date.now()): void {
  const previous = lastTouch.get(pk);
  if (previous !== undefined && now - previous < CLIENT_TOUCH_INTERVAL_MS) return;
  if (lastTouch.size >= 10_000) lastTouch.clear();
  lastTouch.set(pk, now);
  db.update(oauthClients).set({ lastUsedAt: new Date(now) }).where(eq(oauthClients.id, pk)).catch(() => lastTouch.delete(pk));
}

/* ─── Dynamic client registration (RFC 7591) ─────────────── */

export interface RegistrationRequest {
  name: string | null;
  redirectUris: string[];
  grantTypes: string[];
  metadata: Record<string, string>;
}

const ALLOWED_GRANT_TYPES = new Set(['authorization_code', 'refresh_token']);

/** Validate a registration body. Throws an {@link OAuthError} (`invalid_redirect_uri` / `invalid_client_metadata`). */
export function validateRegistration(body: unknown): RegistrationRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new OAuthError('invalid_client_metadata', 'Registration body must be a JSON object');
  }
  const doc = body as Record<string, unknown>;
  const uris = doc.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) {
    throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be a non-empty array');
  }
  if (uris.length > OAUTH_LIMITS.DCR_MAX_REDIRECT_URIS) {
    throw new OAuthError('invalid_redirect_uri', `At most ${OAUTH_LIMITS.DCR_MAX_REDIRECT_URIS} redirect URIs`);
  }
  for (const uri of uris) {
    const check = classifyRedirectUri(uri);
    if (!check.ok) throw new OAuthError('invalid_redirect_uri', check.reason);
  }
  if (doc.client_name !== undefined && typeof doc.client_name !== 'string') {
    throw new OAuthError('invalid_client_metadata', 'client_name must be a string');
  }
  if (typeof doc.client_name === 'string' && Array.from(doc.client_name).length > OAUTH_LIMITS.CLIENT_NAME_MAX_LENGTH) {
    throw new OAuthError('invalid_client_metadata', `client_name is limited to ${OAUTH_LIMITS.CLIENT_NAME_MAX_LENGTH} characters`);
  }
  let grantTypes = ['authorization_code', 'refresh_token'];
  if (doc.grant_types !== undefined) {
    if (!Array.isArray(doc.grant_types) || !doc.grant_types.every((g) => typeof g === 'string')) {
      throw new OAuthError('invalid_client_metadata', 'grant_types must be an array of strings');
    }
    if (!doc.grant_types.includes('authorization_code') || doc.grant_types.some((g) => !ALLOWED_GRANT_TYPES.has(g as string))) {
      throw new OAuthError('invalid_client_metadata', 'grant_types must include authorization_code and may add refresh_token');
    }
    grantTypes = [...new Set(doc.grant_types as string[])];
  }
  if (doc.response_types !== undefined) {
    if (!Array.isArray(doc.response_types) || doc.response_types.length === 0 || doc.response_types.some((r) => r !== 'code')) {
      throw new OAuthError('invalid_client_metadata', 'response_types must be ["code"]');
    }
  }
  const metadata: Record<string, string> = {};
  for (const key of ['client_uri', 'software_id', 'software_version'] as const) {
    const value = keptMetadataValue(key, doc[key]);
    if (value !== null) metadata[key] = value;
  }
  return {
    name: cleanLabel(doc.client_name, OAUTH_LIMITS.CLIENT_NAME_MAX_LENGTH),
    redirectUris: [...new Set(uris as string[])],
    grantTypes,
    metadata,
  };
}

const dcrIpLimiter = new SlidingWindowLimiter(OAUTH_LIMITS.DCR_PER_IP_PER_HOUR, 3_600_000);

export class RegistrationLimitError extends OAuthError {
  constructor(public readonly retryAfterSec: number) {
    super('temporarily_unavailable', 'Too many client registrations — try again later', 429);
  }
}

/** Per-IP (10 per hour, this replica) and global (500 per day) registration budget. Throws {@link RegistrationLimitError}. */
export async function checkRegistrationBudget(ip: string, limiter = dcrIpLimiter, now = new Date()): Promise<void> {
  if (!limiter.hit(`dcr:${ip}`)) {
    throw new RegistrationLimitError(Math.max(1, Math.ceil(limiter.retryAfterMs(`dcr:${ip}`) / 1000)));
  }
  const [row] = await db.select({ count: sql<number>`COUNT(*)` })
    .from(oauthClients)
    .where(and(eq(oauthClients.kind, OAUTH_CLIENT_KIND.DCR), gt(oauthClients.createdAt, new Date(now.getTime() - 86_400_000))));
  if (Number(row?.count ?? 0) >= OAUTH_LIMITS.DCR_PER_DAY) throw new RegistrationLimitError(3_600);
}

/** Store a dynamic registration and return the RFC 7591 response. */
export async function registerClient(request: RegistrationRequest, now = new Date()) {
  const clientId = `${DCR_CLIENT_ID_PREFIX}${nanoid(OAUTH_ID_LENGTH.DCR_CLIENT_ID)}`;
  const name = request.name ?? redirectDisplayHost(request.redirectUris[0]!);
  await db.insert(oauthClients).values({
    id: nanoid(OAUTH_ID_LENGTH.CLIENT),
    clientId,
    clientIdHash: sha256Hex(clientId),
    kind: OAUTH_CLIENT_KIND.DCR,
    name,
    redirectUris: request.redirectUris,
    metadata: request.metadata,
    createdAt: now,
  });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: name,
    redirect_uris: request.redirectUris,
    grant_types: request.grantTypes,
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  };
}

/* ─── Presentation ───────────────────────────────────────── */

/** Product names an unverified app may not borrow, with the domains that do own them. */
const KNOWN_BRANDS: { pattern: RegExp; label: string; domains: string[] }[] = [
  { pattern: /claude|anthropic/i, label: 'Claude', domains: ['claude.ai', 'claude.com', 'anthropic.com'] },
  { pattern: /chatgpt|openai|codex/i, label: 'ChatGPT', domains: ['chatgpt.com', 'openai.com'] },
  { pattern: /cursor|grok/i, label: 'Grok Build', domains: ['cursor.com', 'cursor.sh', 'grok.com', 'x.ai'] },
  { pattern: /copilot|vs ?code|visual studio/i, label: 'VS Code', domains: ['vscode.dev', 'github.com', 'visualstudio.com', 'microsoft.com'] },
  { pattern: /hovod/i, label: 'Hovod', domains: ['hovod.dev'] },
];

function domainBelongsTo(host: string, domains: string[]): boolean {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

const isHttpsRedirect = (uri: string) => {
  const check = classifyRedirectUri(uri);
  return check.ok && check.kind === 'https';
};

/**
 * A metadata document vouches for its domain when the code goes back to an
 * https address it lists, or to a loopback address it lists (any port): a CLI
 * on this computer, such as Claude Code or Codex. A private-use scheme
 * (`cursor://…`) can be claimed by any installed app, so it never does.
 */
function documentVouches(client: Pick<OAuthClient, 'kind' | 'redirectUris'>, uri: string): boolean {
  if (client.kind !== OAUTH_CLIENT_KIND.CIMD) return false;
  const check = classifyRedirectUri(uri);
  if (!check.ok) return false;
  if (check.kind === 'https') return client.redirectUris.includes(uri);
  if (check.kind === 'loopback') return matchRedirectUri(uri, client.redirectUris) !== null;
  return false;
}

/**
 * How a client is presented. `redirectUri` is the one used by the current
 * request; without one (connection lists) the app's https redirect stands for
 * it, then a loopback one for a metadata-document client.
 *
 * The domain of a metadata document is shown as verified when the code goes
 * back to an https or loopback address that document lists (the consent
 * screen describes a loopback redirect as "this computer"). A private-use
 * redirect, and any redirect of an unverified app, shows where the code goes
 * instead (`evilapp://`, `127.0.0.1:33418`).
 */
export function clientView(client: Pick<OAuthClient, 'clientId' | 'kind' | 'name' | 'redirectUris'>, redirectUri?: string): ClientView {
  const shownUri = redirectUri
    ?? client.redirectUris.find(isHttpsRedirect)
    ?? (client.kind === OAUTH_CLIENT_KIND.CIMD ? client.redirectUris.find(isLoopbackRedirect) : undefined)
    ?? client.redirectUris.find((uri) => !isLoopbackRedirect(uri))
    ?? client.redirectUris[0]
    ?? '';
  const verified = documentVouches(client, shownUri);
  const domain = verified ? new URL(client.clientId).hostname : redirectDisplayHost(shownUri);
  const brand = KNOWN_BRANDS.find((entry) => entry.pattern.test(client.name));
  const claimsToBe = brand && (!verified || !domainBelongsTo(domain, brand.domains)) ? client.name : null;
  return { id: client.clientId, name: client.name, kind: client.kind, verified, domain, claimsToBe };
}
