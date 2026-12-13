/**
 * OAuth protocol error (RFC 6749 §5.2, RFC 7591 §3.2.2). Serialised as
 * `{ error, error_description }` on the `/oauth/*` endpoints — a deliberate
 * exception to Hovod's `{ error, code }` format, because OAuth clients parse it.
 */
export class OAuthError extends Error {
  constructor(
    public readonly error: string,
    public readonly description: string,
    public readonly status = 400,
  ) {
    super(description);
    this.name = 'OAuthError';
  }

  toJSON(): { error: string; error_description: string } {
    return { error: this.error, error_description: this.description };
  }
}

export const invalidRequest = (description: string) => new OAuthError('invalid_request', description);
export const invalidGrant = (description: string) => new OAuthError('invalid_grant', description);
export const invalidTarget = (description = 'resource must be this server\'s MCP endpoint') => new OAuthError('invalid_target', description);
