import { OAUTH_ACCESS, OAUTH_SCOPES, ORG_ROLE, type OAuthAccess, type OAuthScope } from '@hovod/db';

const RANK: Record<OAuthAccess, number> = { read: 0, write: 1, admin: 2 };
const BY_RANK: OAuthAccess[] = [OAUTH_ACCESS.READ, OAUTH_ACCESS.WRITE, OAUTH_ACCESS.ADMIN];

export function isAccess(value: unknown): value is OAuthAccess {
  return typeof value === 'string' && value in RANK;
}

export function minAccess(a: OAuthAccess, b: OAuthAccess): OAuthAccess {
  return BY_RANK[Math.min(RANK[a], RANK[b])]!;
}

export function accessAtLeast(access: OAuthAccess, needed: OAuthAccess): boolean {
  return RANK[access] >= RANK[needed];
}

/** Highest level a role may hold: Full control needs owner or admin; members can view and edit. */
export function roleMaxAccess(role: string): OAuthAccess {
  if (role === ORG_ROLE.OWNER || role === ORG_ROLE.ADMIN) return OAUTH_ACCESS.ADMIN;
  if (role === ORG_ROLE.MEMBER) return OAUTH_ACCESS.WRITE;
  return OAUTH_ACCESS.READ;
}

/** min(granted level, current role): a user demoted after connecting loses the extra rights at once. */
export function effectiveAccess(granted: OAuthAccess, role: string): OAuthAccess {
  return minAccess(granted, roleMaxAccess(role));
}

/** The level scopes a level carries. */
export function scopesForAccess(access: OAuthAccess): OAuthScope[] {
  return BY_RANK.slice(0, RANK[access] + 1);
}

export type ScopeParse = { ok: true; scopes: OAuthScope[] } | { ok: false; unknown: string[] };

/** Space-separated `scope` parameter; absent or empty means no particular request. */
export function parseScope(raw: unknown): ScopeParse {
  if (raw === undefined || raw === null || raw === '') return { ok: true, scopes: [] };
  if (typeof raw !== 'string') return { ok: false, unknown: ['(not a string)'] };
  const parts = raw.split(' ').filter(Boolean);
  const unknown = parts.filter((part) => !(OAUTH_SCOPES as readonly string[]).includes(part));
  if (unknown.length > 0) return { ok: false, unknown };
  return { ok: true, scopes: [...new Set(parts)] as OAuthScope[] };
}

/**
 * Upper bound a client asked for: the highest level scope it requested, or
 * Full control when it named none (the user still picks the level).
 */
export function requestedAccess(scopes: readonly string[]): OAuthAccess {
  if (scopes.includes(OAUTH_ACCESS.ADMIN)) return OAUTH_ACCESS.ADMIN;
  if (scopes.includes(OAUTH_ACCESS.WRITE)) return OAUTH_ACCESS.WRITE;
  if (scopes.includes(OAUTH_ACCESS.READ)) return OAUTH_ACCESS.READ;
  return OAUTH_ACCESS.ADMIN;
}
