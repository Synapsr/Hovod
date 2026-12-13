import type { api } from '../../lib/api.js';
import type { Entitlement } from '../../lib/types.js';

export const levels = ['read', 'write', 'admin'] as const;
export type Access = typeof levels[number];
type Organization = { id: string; name: string };
export type Membership = Organization & { role: 'owner' | 'admin' | 'member'; entitlement: Entitlement };
interface ClientView {
  name: string;
  verified: boolean;
  domain: string;
  claimsToBe: string | null;
}
export interface Preview {
  client: ClientView;
  redirectHost: string;
  requestedAccess: Access;
  orgs: Membership[];
}
export interface Grant {
  id: string;
  client: ClientView;
  userId: string;
  userName: string;
  orgs: Organization[];
  activeOrgId: string;
  access: Access;
  createdAt: string;
  firstUsedAt: string | null;
  lastUsedAt: string | null;
}
interface Activity {
  tool: string;
  targetId: string | null;
  targetTitle: string | null;
  outcome: 'success' | 'error' | 'declined';
  createdAt: string;
}
interface Decision {
  request: string;
  allow: boolean;
  orgIds: string[];
  activeOrgId?: string;
  access: Access;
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
    disconnect: (id: string) => call<void>(`${grants}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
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

export function allowedAccess(access: Access, orgs: Membership[], selected: string[], requested: Access): Access {
  if (requested === 'read' || access === 'read') return 'read';
  if (access === 'admin' && requested === 'admin' && selected.length &&
    selected.every(id => canAdmin(orgs.find(org => org.id === id)?.role))) return 'admin';
  return 'write';
}
