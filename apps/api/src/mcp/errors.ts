import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { ApiCallError, GUARD_CODE } from './call-api.js';
import { links } from './config.js';
import type { McpPrincipal } from './principal.js';

/**
 * Failures become tool results with `isError: true` and one JSON object in the
 * text, written for the model: what happened, and what to do next.
 */
export interface ToolFailure {
  status: number;
  code?: string;
  message: string;
  hint: string;
  retryAfterSec?: number;
  url?: string;
  /** Log correlation id of an internal error. */
  ref?: string;
}

/** A failure a tool raises itself (bad combination of arguments, missing feature…). */
export class ToolError extends Error {
  constructor(readonly failure: ToolFailure) {
    super(failure.message);
    this.name = 'ToolError';
  }
}

/** Answer of a tool whose REST route this server version does not have yet. */
export function notAvailable(feature: string): ToolError {
  return new ToolError({
    status: 501,
    code: 'not_available',
    message: `${feature} is not available on this server version.`,
    hint: 'Tell the user this Hovod server must be updated for this feature; do not retry.',
  });
}

/** What the failure was about, for precise hints. */
export interface FailureContext {
  principal: McpPrincipal;
  /** The video the tool was working on, if any. */
  videoId?: string;
}

const LIMIT_MESSAGES: Record<string, string> = {
  subscription_required: 'This organization has no active subscription, so it is read-only: videos keep playing and everything can be read, but nothing can be changed.',
  storage_limit: 'The organization has reached its plan\'s storage limit.',
  encoding_limit: 'The organization has used this month\'s encoding minutes.',
  ai_limit: 'The organization has used this month\'s AI minutes (captions and chapters).',
  members_limit: 'The organization has reached its plan\'s member limit.',
  api_keys_limit: 'The organization has reached its plan\'s API key limit.',
};

function levelHint(principal: McpPrincipal): string {
  if (principal.kind === 'api_key') {
    return 'This API key cannot do that (read-only key, or an action that needs a signed-in user). Ask the user to use a key with write access, or to connect Hovod with sign-in.';
  }
  return principal.access === 'read'
    ? `This connection is View only. Ask the user to reconnect Hovod with edit access (Hovod → AI assistants: ${links.assistants}).`
    : `This connection does not have Full control. Ask the user to reconnect Hovod with Full control if they are an owner or admin (${links.assistants}).`;
}

function fromApi(err: ApiCallError, ctx: FailureContext): ToolFailure {
  const { status, code } = err;
  switch (true) {
    case status === 400:
      return { status, code, message: err.message, hint: 'An argument was refused: fix it as the message says, then try again.' };
    case status === 401:
      return {
        status,
        code,
        message: err.message,
        hint: 'This connection is no longer authorized (membership removed or signed out everywhere). Ask the user to reconnect Hovod.',
      };
    case status === 402: {
      const limitCode = code ?? 'subscription_required';
      // REST answers the bare code for a lapsed subscription and a full sentence for plan limits.
      const own = err.message && err.message !== limitCode ? err.message : null;
      return {
        status,
        code: limitCode,
        message: limitCode === 'subscription_required' || !own ? (LIMIT_MESSAGES[limitCode] ?? 'A plan limit was reached.') : own,
        hint: 'Tell the user; do not retry. Plans and billing are managed in the Hovod dashboard (an owner or admin can do it).',
        url: links.billing,
      };
    }
    case status === 403:
      if (code === GUARD_CODE.ACCESS) return { status, code, message: err.message, hint: levelHint(ctx.principal) };
      if (code === GUARD_CODE.NOT_ALLOWED) {
        return { status, code, message: err.message, hint: 'Assistants cannot do this. The user can do it in the Hovod dashboard.' };
      }
      if (ctx.principal.kind === 'api_key' && /read-only/i.test(err.message)) {
        return { status, code, message: err.message, hint: levelHint(ctx.principal) };
      }
      return {
        status,
        code,
        message: err.message,
        hint: 'This needs the owner or an admin of the organization. Tell the user; do not retry.',
      };
    case status === 404:
      return {
        status,
        code: code ?? 'not_found',
        message: err.message,
        hint: ctx.videoId
          ? `No video "${ctx.videoId}" in the active organization. Use list_videos or search to find it; video ids are 12 characters. If it belongs to another organization, use list_organizations and switch_organization.`
          : 'Nothing with that id in the active organization. List the items first to get a valid id.',
      };
    case status === 409:
      if (code === 'version_conflict') {
        return { status, code, message: err.message, hint: 'It changed since you read it: read it again (get_transcript, or get_video for chapters), re-apply the change, and save with the new version.' };
      }
      if (code === 'asset_busy' || code === 'save_in_progress') {
        return { status, code, message: err.message, hint: 'Another operation on this video is running: wait a few seconds and retry once.', retryAfterSec: 5 };
      }
      return { status, code, message: err.message, hint: 'The video is not in a state that allows this. Check its status with get_video (processing takes a few minutes) and try again later.' };
    case status === 410:
      return { status, code, message: err.message, hint: 'It no longer exists or has expired.' };
    case status === 413:
      return { status, code, message: err.message, hint: 'The content is too large for this action: send less at once.' };
    case status === 415:
      return { status, code, message: err.message, hint: 'Unsupported file type: use a JPG, PNG or WebP image.' };
    case status === 429:
      return {
        status,
        code: code ?? 'rate_limited',
        message: err.message,
        retryAfterSec: err.retryAfterSec ?? 60,
        hint: `Too many requests for this organization: wait ${err.retryAfterSec ?? 60} seconds, then retry once.`,
      };
    case status === 501:
      return { status, code, message: err.message, hint: 'Tell the user this server does not support it; do not retry.' };
    case status === 504:
      return { status, code, message: err.message, hint: 'Hovod is slow right now: check the result with a read tool before retrying once.' };
    default:
      return internal(err);
  }
}

function internal(err: unknown): ToolFailure {
  const ref = randomBytes(6).toString('hex');
  const status = err instanceof ApiCallError && err.status >= 500 ? err.status : 500;
  return {
    status,
    code: err instanceof ApiCallError ? err.code : undefined,
    message: `Hovod had an internal error (ref ${ref}).`,
    hint: 'Retry once later; if it keeps failing, tell the user and give them the ref.',
    ref,
  };
}

/** Map any error thrown while running a tool to what the model sees. */
export function toFailure(err: unknown, ctx: FailureContext): ToolFailure {
  if (err instanceof ToolError) return err.failure;
  if (err instanceof ApiCallError) return fromApi(err, ctx);
  // zod 4 validation inside the MCP layer is a bad argument, never a 500
  if (err instanceof z.ZodError) {
    const detail = err.issues.map((issue) => `${issue.path.join('.') || 'arguments'}: ${issue.message}`).join('; ');
    return { status: 400, code: 'invalid_arguments', message: detail, hint: 'Fix the arguments as described, then try again.' };
  }
  return internal(err);
}

/** True when a mapped failure is worth logging as a server error. */
export function isServerFailure(failure: ToolFailure): boolean {
  return failure.status >= 500 && failure.status !== 501 && failure.status !== 504;
}
