/**
 * OAuth 2.1 authorization server for AI assistants (MCP clients).
 *
 * What the MCP endpoint uses:
 * - {@link resolveOAuthAccessToken}: bearer `hvd_at_…` → {@link OAuthPrincipal} or null (answer 401);
 * - {@link wwwAuthenticate}: the `WWW-Authenticate` header of that 401;
 * - {@link recordActivity}: one row per write tool call, shown in the dashboard;
 * - {@link switchActiveOrg} / {@link grantOrganizations}: the connection's organizations;
 * - {@link bumpGrantUsage}: done by `resolveOAuthAccessToken` already.
 */
export { oauthRoutes, oauthCorsOptions } from './routes.js';
export {
  resolveOAuthAccessToken,
  isOAuthAccessToken,
  bumpGrantUsage,
  clearPrincipalCache,
  ACCESS_TOKEN_PREFIX,
  REFRESH_TOKEN_PREFIX,
  type OAuthPrincipal,
} from './tokens.js';
export { recordActivity, type ActivityEntry } from './activity.js';
export { switchActiveOrg, grantOrganizations } from './grants.js';
export { wwwAuthenticate, protectedResourceMetadata, authorizationServerMetadata } from './metadata.js';
export { MCP_RESOURCE, OAUTH_ISSUER, PROTECTED_RESOURCE_METADATA_URL } from './config.js';
export { effectiveAccess, accessAtLeast, scopesForAccess } from './levels.js';
