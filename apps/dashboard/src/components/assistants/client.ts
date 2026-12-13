import type { api } from '../../lib/api.js';
import type { Entitlement } from '../../lib/types.js';

/* Types mirror the server's consent and connection API (docs/api-reference.md, "AI assistants"). */

export const levels = ['read', 'write', 'admin'] as const;
export type Access = typeof levels[number];
export type Role = 'owner' | 'admin' | 'member';

export interface ClientView {
  id: string;
  name: string;
  kind: 'cimd' | 'dcr';
  /** Vouched for by a metadata document: its host is `domain`. */
  verified: boolean;
  /** Verified: the document's host. Otherwise where the user is sent back (`host`, `127.0.0.1:port` or `scheme://`). */
  domain: string;
  /** Set when the name borrows a known product name its domain does not own. */
  claimsToBe: string | null;
}

export type RedirectKind = 'https' | 'loopback' | 'private_use';

export interface ConsentOrganization {
  id: string;
  name: string;
  role: Role;
  entitlement: Entitlement;
  /** Highest level this role allows. */
  maxAccess: Access;
}

export interface Preview {
  client: ClientView;
  redirect: { uri: string; host: string; kind: RedirectKind };
  requestedAccess: Access;
  defaultAccess: Access;
  expiresAt: string;
  user: { id: string; name: string | null; email: string };
  currentOrgId: string;
  organizations: ConsentOrganization[];
  existingGrant: { id: string; access: Access; orgIds: string[]; activeOrgId: string; createdAt: string } | null;
}

export interface Grant {
  id: string;
  client: ClientView;
  access: Access;
  /** Organization view: null while another organization is active. */
  activeOrgId: string | null;
  /** Organization view: only the current organization. */
  organizations: { id: string; name: string; role: Role; active: boolean }[];
  /** Organization view only: whose connection it is. */
  user?: { id: string; name: string | null; email: string };
  createdAt: string;
  firstUsedAt: string | null;
  lastUsedAt: string | null;
}

export interface Activity {
  id: string;
  tool: string;
  targetId: string | null;
  targetTitle: string | null;
  outcome: 'success' | 'error' | 'declined';
  errorCode: string | null;
  organization: { id: string; name: string };
  createdAt: string;
}

/** A refusal carries only the request; allowing names the organizations, the active one and the level. */
export type Decision =
  | { request: string; allow: false }
  | { request: string; allow: true; orgIds: string[]; activeOrgId: string; access: Access };

export interface Disconnected {
  id: string;
  /** The whole connection ended. */
  revoked: boolean;
  /** Set when an admin removed only their organization. */
  removedOrgId: string | null;
}

export interface NewKey { id: string; key: string }
export const channelName = 'hovod:assistant-connected';

export function assistantClient(call: typeof api) {
  const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });
  const grants = '/v1/oauth/grants';
  const keys = (org: string) => `/v1/orgs/${encodeURIComponent(org)}/api-keys`;
  return {
    preview: (request: string) => post<Preview>('/v1/oauth/consent/preview', { request }),
    decide: (decision: Decision) => post<{ redirectTo: string }>('/v1/oauth/consent/decision', decision),
    grants: (all = false) => call<Grant[]>(grants + (all ? '?org=current' : '')),
    disconnect: (id: string) => call<Disconnected>(`${grants}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    activity: (id: string) => call<Activity[]>(`${grants}/${encodeURIComponent(id)}/activity`),
    createKey: (org: string, name: string) => post<NewKey>(keys(org), {
      name, scopes: ['read'], expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
    }),
    keys: (org: string) => call<{ id: string; lastUsedAt: string | null }[]>(keys(org)),
  };
}

export function canAdmin(role?: string) {
  return role === 'owner' || role === 'admin';
}

const rank: Record<Access, number> = { read: 0, write: 1, admin: 2 };
const lower = (a: Access, b: Access) => (rank[a] <= rank[b] ? a : b);

/**
 * The level actually offered: never above what the app asked for, and Full
 * control only when every selected organization allows it.
 */
export function allowedAccess(access: Access, orgs: ConsentOrganization[], selected: string[], requested: Access): Access {
  const capped = lower(access, requested);
  if (capped !== 'admin') return capped;
  const chosen = selected.map(id => orgs.find(org => org.id === id));
  return chosen.length > 0 && chosen.every(org => org?.maxAccess === 'admin') ? 'admin' : 'write';
}

/** Organizations preselected on the consent screen: those of a live connection with the same app, else the current one. */
export function initialSelection(preview: Preview): string[] {
  const known = new Set(preview.organizations.map(org => org.id));
  const previous = preview.existingGrant?.orgIds.filter(id => known.has(id)) ?? [];
  if (previous.length) return previous;
  return known.has(preview.currentOrgId) ? [preview.currentOrgId] : [];
}

/** The organization assistants act on first: the current one, else the connection's previous one, else the first selected. */
export function activeOrganization(preview: Preview, selected: string[]): string | undefined {
  const ordered = preview.organizations.map(org => org.id).filter(id => selected.includes(id));
  for (const id of [preview.currentOrgId, preview.existingGrant?.activeOrgId]) {
    if (id && ordered.includes(id)) return id;
  }
  return ordered[0];
}

export function decision(request: string, allow: boolean, preview: Preview, selected: string[], access: Access): Decision {
  if (!allow) return { request, allow: false };
  return { request, allow: true, orgIds: preview.organizations.map(org => org.id).filter(id => selected.includes(id)), activeOrgId: activeOrganization(preview, selected)!, access };
}

/**
 * What the Disconnect button of a connection does for this viewer:
 * - `disconnect`: their own connection in their own list, which ends everywhere;
 * - `disconnectEverywhere`: their own connection seen from an organization's list, which still ends everywhere;
 * - `remove`: a colleague's connection seen by an owner or admin, who removes only this organization.
 */
export function connectionAction(grant: Grant, viewerId: string | undefined, orgView: boolean): 'disconnect' | 'disconnectEverywhere' | 'remove' {
  const mine = !grant.user || grant.user.id === viewerId;
  if (!orgView) return 'disconnect';
  return mine ? 'disconnectEverywhere' : 'remove';
}

/** What the consent screen says after a refused decision, by the server's error code. */
export type DecisionProblem = 'expired' | 'changed' | 'limit' | 'conflict' | 'failed';

/** The server's error code carried by an `ApiError` (read structurally, so this module stays free of browser globals). */
function errorCode(error: unknown): string | null {
  const code = error instanceof Error ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : null;
}

export function decisionProblem(error: unknown): DecisionProblem {
  switch (errorCode(error)) {
    case 'oauth_request_invalid':
    case 'oauth_request_expired':
    case 'oauth_client_unknown':
      return 'expired';
    case 'oauth_org_forbidden':
    case 'oauth_access_exceeds_role':
    case 'oauth_active_org_invalid':
      return 'changed';
    case 'oauth_grant_limit':
      return 'limit';
    case 'oauth_conflict':
      return 'conflict';
    default:
      return 'failed';
  }
}

/** Preview errors that mean the request itself can't be used (start again from the assistant). */
export function requestUnusable(error: unknown) {
  return decisionProblem(error) === 'expired' || errorCode(error) === 'oauth_invalid_input';
}
