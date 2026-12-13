import { createHmac } from 'node:crypto';
import { OAUTH_SCOPES } from '@hovod/db';
import { env, appUrl, apiKeySecret } from '../env.js';

/**
 * Issuer, resource and endpoint URLs all derive from `APP_URL`, so the OAuth
 * server works the same in self-host and Cloud. Hovod must sit at the root of
 * its host: discovery uses the root `/.well-known/` paths.
 */
export const OAUTH_ISSUER = appUrl;

/** The protected resource (RFC 8707 `resource`, the token audience): the MCP endpoint. */
export const MCP_RESOURCE = `${appUrl}/mcp`;

export const OAUTH_PATHS = {
  AUTHORIZE: '/oauth/authorize',
  TOKEN: '/oauth/token',
  REGISTER: '/oauth/register',
  REVOKE: '/oauth/revoke',
  /** Dashboard page (SPA) where the user picks organizations and the access level. */
  CONSENT: '/oauth/consent',
  PROTECTED_RESOURCE_METADATA: '/.well-known/oauth-protected-resource',
  AUTHORIZATION_SERVER_METADATA: '/.well-known/oauth-authorization-server',
} as const;

export const PROTECTED_RESOURCE_METADATA_URL = `${appUrl}${OAUTH_PATHS.PROTECTED_RESOURCE_METADATA}/mcp`;

export const MCP_DOCS_URL = 'https://hovod.dev/docs/mcp';

/** Space-separated scopes advertised in discovery and in `WWW-Authenticate`. */
export const ADVERTISED_SCOPE = OAUTH_SCOPES.join(' ');

/** Dynamic client registration (`MCP_OAUTH_DCR`, on by default). */
export const dcrEnabled = env.MCP_OAUTH_DCR;

/** Pepper for code and token hashes: the API-key pepper (`API_KEY_SECRET`, else `JWT_SECRET`). */
export const tokenPepper = apiKeySecret;

/** Key that signs pending authorization requests, derived from `JWT_SECRET` so nothing else it signs can pass for one. */
export const requestSigningKey = createHmac('sha256', env.JWT_SECRET).update('hovod:oauth:pending-request:v1').digest();

/** `resource` as sent by a client, compared without one trailing slash. */
export function isCanonicalResource(value: string): boolean {
  return value.replace(/\/$/, '') === MCP_RESOURCE;
}
