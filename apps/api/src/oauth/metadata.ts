import { OAUTH_SCOPES } from '@hovod/db';
import {
  ADVERTISED_SCOPE,
  MCP_DOCS_URL,
  MCP_RESOURCE,
  OAUTH_ISSUER,
  OAUTH_PATHS,
  PROTECTED_RESOURCE_METADATA_URL,
  dcrEnabled,
} from './config.js';

/** RFC 9728 protected resource metadata for `/mcp`. */
export function protectedResourceMetadata() {
  return {
    resource: MCP_RESOURCE,
    authorization_servers: [OAUTH_ISSUER],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Hovod',
    resource_documentation: MCP_DOCS_URL,
  };
}

/** RFC 8414 authorization server metadata. Hovod is not an OpenID provider. */
export function authorizationServerMetadata() {
  return {
    issuer: OAUTH_ISSUER,
    authorization_endpoint: `${OAUTH_ISSUER}${OAUTH_PATHS.AUTHORIZE}`,
    token_endpoint: `${OAUTH_ISSUER}${OAUTH_PATHS.TOKEN}`,
    ...(dcrEnabled ? { registration_endpoint: `${OAUTH_ISSUER}${OAUTH_PATHS.REGISTER}` } : {}),
    revocation_endpoint: `${OAUTH_ISSUER}${OAUTH_PATHS.REVOKE}`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [...OAUTH_SCOPES],
    service_documentation: MCP_DOCS_URL,
  };
}

/**
 * `WWW-Authenticate` value for a 401 from `/mcp`: where to discover the
 * authorization server, the scope upper bound, and `error="invalid_token"`
 * when a token was sent but refused.
 */
export function wwwAuthenticate(options: { error?: 'invalid_token' | 'insufficient_scope'; description?: string } = {}): string {
  const parts = [`resource_metadata="${PROTECTED_RESOURCE_METADATA_URL}"`, `scope="${ADVERTISED_SCOPE}"`];
  if (options.error) parts.push(`error="${options.error}"`);
  if (options.description) parts.push(`error_description="${options.description.replace(/["\\]/g, '')}"`);
  return `Bearer ${parts.join(', ')}`;
}
