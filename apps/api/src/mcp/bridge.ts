/**
 * The seam between the MCP endpoint and the OAuth authorization server.
 *
 * The authorization server (`apps/api/src/oauth`) issues `hvd_at_` access
 * tokens, owns the connections ("grants") and the per-connection activity log.
 * The MCP layer only needs four things from it, described by {@link OAuthBridge};
 * the server plugs them in once at boot with {@link setOAuthBridge}:
 *
 * ```ts
 * setOAuthBridge({
 *   resolveAccessToken: resolveOAuthAccessToken,
 *   recordActivity,
 *   organizations: grantOrganizations,
 *   switchActiveOrg,
 * });
 * ```
 *
 * Until a bridge is set, `/mcp` accepts API keys only and answers 401 to any
 * other bearer token.
 */

/** Access levels of a connection, lowest first: View only · View and edit · Full control. */
export const ACCESS = {
  READ: 'read',
  WRITE: 'write',
  ADMIN: 'admin',
} as const;

export type AccessLevel = (typeof ACCESS)[keyof typeof ACCESS];

const RANK: Record<AccessLevel, number> = { read: 0, write: 1, admin: 2 };

/** True when `access` includes everything `needed` allows. */
export function accessAtLeast(access: AccessLevel, needed: AccessLevel): boolean {
  return RANK[access] >= RANK[needed];
}

/** Outcome of an assistant's write action, as the activity log stores it. */
export const ACTIVITY_OUTCOME = {
  SUCCESS: 'success',
  ERROR: 'error',
  /** The user refused the confirmation. */
  DECLINED: 'declined',
} as const;

export type ActivityOutcome = (typeof ACTIVITY_OUTCOME)[keyof typeof ACTIVITY_OUTCOME];

/** Prefix of OAuth access tokens; anything else that is not an API key is refused. */
export const OAUTH_ACCESS_TOKEN_PREFIX = 'hvd_at_';

/**
 * What an access token resolves to: a live connection whose user is still a
 * member of the active organization. The authorization server's own principal
 * type carries more and satisfies this shape.
 */
export interface OAuthConnection {
  /** The connection (`oauth_grants.id`). */
  grantId: string;
  userId: string;
  /** `users.token_version`, for the internal session each tool call uses. */
  tokenVersion: number;
  /** Membership (`org_members.id`) in the active organization. */
  memberId: string;
  /** Current role in the active organization. */
  role: string;
  /** min(level granted at consent, current role). */
  effectiveAccess: AccessLevel;
  activeOrg: { id: string; name: string };
  client: { id: string; name: string };
}

/** One write action of an assistant, shown under its connection in the dashboard. */
export interface OAuthActivity {
  grantId: string;
  orgId: string;
  tool: string;
  targetId?: string | null;
  targetTitle?: string | null;
  outcome: ActivityOutcome;
  errorCode?: string | null;
}

/** The organizations a connection may act on. */
export interface OAuthGrantOrganizations {
  activeOrgId: string;
  organizations: Array<{ id: string; name: string; role: string; active: boolean }>;
}

export interface OAuthBridge {
  /** A live access token's connection, or null (the request then gets a 401). */
  resolveAccessToken(raw: string): Promise<OAuthConnection | null>;
  /** Record a write action. Must never throw. */
  recordActivity(entry: OAuthActivity): Promise<void>;
  /** The connection's usable organizations, or null when it is gone. */
  organizations(grantId: string): Promise<OAuthGrantOrganizations | null>;
  /** Make another of the connection's organizations the active one; null when not allowed. */
  switchActiveOrg(grantId: string, orgId: string): Promise<{ id: string; name: string } | null>;
}

let bridge: OAuthBridge | null = null;

/** Plug in the authorization server (once, at boot). `null` unplugs it. */
export function setOAuthBridge(next: OAuthBridge | null): void {
  bridge = next;
}

/** The authorization server, when one is plugged in. */
export function oauthBridge(): OAuthBridge | null {
  return bridge;
}
