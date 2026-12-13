import type { FastifyRequest } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { apiKeys, organizations, orgMembers, ORG_ROLE } from '@hovod/db';
import { db } from '../db.js';
import { apiKeySecret } from '../env.js';
import { hashApiKey, scopesAllowWrite } from '../services/cloud.js';
import { ACCESS, OAUTH_ACCESS_TOKEN_PREFIX, oauthBridge, type AccessLevel, type OAuthConnection } from './bridge.js';
import { clean } from './untrusted.js';

/**
 * Who an MCP request acts for, resolved once per request. Every tool reaches
 * Hovod through `callApi()` with this principal, so REST re-checks the
 * credential, the membership, the role and the subscription on each call.
 */
export interface McpPrincipal {
  kind: 'oauth' | 'api_key';
  /** The connection: OAuth grant id or API key id (rate limits, logs, confirmations). */
  connectionId: string;
  /** What the connection may do right now (never above the user's role). */
  access: AccessLevel;
  /** The organization every tool acts on (its name without hidden characters: members write it). */
  org: { id: string; name: string };
  /** The user behind an OAuth connection; null for API keys. */
  user: { id: string; tokenVersion: number; memberId: string; role: string } | null;
  /** The caller's own key, forwarded to REST; null for OAuth connections. */
  apiKey: {
    raw: string;
    /** Role of the member who created the key, null when the creator is unknown (legacy org-wide key). */
    creatorRole: string | null;
  } | null;
  /** Name of the assistant (OAuth client) or of the key, for logs. */
  clientName: string;
}

/** The bearer credential of an MCP request: `Authorization: Bearer …` or `X-Api-Key`. */
export function mcpCredential(request: FastifyRequest): string | undefined {
  const auth = request.headers.authorization;
  if (typeof auth === 'string' && /^bearer /i.test(auth)) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const key = request.headers['x-api-key'];
  return typeof key === 'string' && key.length > 0 ? key : undefined;
}

/** Owners and admins (or a key with no recorded creator, an org-wide credential) may moderate and manage. */
export function isManager(principal: McpPrincipal): boolean {
  const role = principal.apiKey ? principal.apiKey.creatorRole : principal.user?.role;
  if (principal.apiKey && role === null) return true;
  return role === ORG_ROLE.OWNER || role === ORG_ROLE.ADMIN;
}

function fromOAuth(connection: OAuthConnection): McpPrincipal {
  return {
    kind: 'oauth',
    connectionId: connection.grantId,
    access: connection.effectiveAccess,
    org: { id: connection.activeOrg.id, name: clean(connection.activeOrg.name) },
    user: {
      id: connection.userId,
      tokenVersion: connection.tokenVersion,
      memberId: connection.memberId,
      role: connection.role,
    },
    apiKey: null,
    clientName: connection.client.name,
  };
}

/**
 * An API key as an MCP principal: org-level, read or read+write by its scopes.
 * Same acceptance rules as the REST auth hook (expiry, creator still a member);
 * REST checks the key again on every call.
 */
async function fromApiKey(raw: string): Promise<McpPrincipal | null> {
  const [row] = await db
    .select({
      keyId: apiKeys.id,
      keyName: apiKeys.name,
      orgId: apiKeys.orgId,
      orgName: organizations.name,
      expiresAt: apiKeys.expiresAt,
      // As text on both MySQL and MariaDB, so only a SQL NULL reads as a legacy key.
      scopes: sql<string | null>`CAST(${apiKeys.scopes} AS CHAR)`,
      createdBy: apiKeys.createdBy,
      creatorMemberId: orgMembers.id,
      creatorRole: orgMembers.role,
    })
    .from(apiKeys)
    .innerJoin(organizations, eq(organizations.id, apiKeys.orgId))
    .leftJoin(orgMembers, and(eq(orgMembers.orgId, apiKeys.orgId), eq(orgMembers.userId, apiKeys.createdBy)))
    .where(eq(apiKeys.keyHash, hashApiKey(raw, apiKeySecret)))
    .limit(1);

  if (!row) return null;
  if (row.createdBy !== null && row.creatorMemberId === null) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;

  db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.keyId)).catch(() => {});

  return {
    kind: 'api_key',
    connectionId: row.keyId,
    access: scopesAllowWrite(row.scopes) ? ACCESS.WRITE : ACCESS.READ,
    org: { id: row.orgId, name: clean(row.orgName) },
    user: null,
    apiKey: { raw, creatorRole: row.createdBy === null ? null : row.creatorRole },
    clientName: `API key ${row.keyName}`,
  };
}

/**
 * Resolve the bearer credential of an MCP request. API keys (`mk_…`) are
 * Hovod's own credential; OAuth access tokens (`hvd_at_…`) go to the
 * authorization server. Dashboard session tokens are not accepted here.
 */
export async function resolvePrincipal(token: string): Promise<McpPrincipal | null> {
  if (token.startsWith('mk_')) return fromApiKey(token);
  if (token.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
    const bridge = oauthBridge();
    if (!bridge) return null;
    const connection = await bridge.resolveAccessToken(token);
    return connection ? fromOAuth(connection) : null;
  }
  return null;
}
