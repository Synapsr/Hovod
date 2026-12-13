import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { inputRequired, inputResponse, type InputRequiredResult, type ServerContext } from '@modelcontextprotocol/server';
import { env } from '../env.js';
import { LIMITS } from './config.js';
import { ToolError } from './errors.js';

/**
 * Human confirmation of high-impact actions (deleting a video, removing a
 * member, revoking a key, inviting, promoting, re-processing a ready video).
 *
 * 1. A 2026-07-28 client that declares form elicitation gets an
 *    `input_required` result: the host asks the user in its own UI, outside
 *    the model's control, and retries the call with the answer and a signed
 *    `requestState`.
 * 2. Every other client gets `confirmation_required` with a summary and a
 *    `confirmationToken` bound to the connection, the tool and the exact
 *    arguments, valid five minutes. The model must show the summary and call
 *    again with the token once the user agrees; any other argument value
 *    invalidates it.
 *
 * 2025-era requests always take the token path: answering a server-to-client
 * request would need the client's reply to reach the same replica.
 */

const KEY = createHmac('sha256', env.JWT_SECRET).update('hovod-mcp-confirmation-v1').digest();
const TOKEN_PREFIX = 'hvc1';

/** Argument name carrying the token on the second call. */
export const CONFIRMATION_ARG = 'confirmationToken';

/** JSON with object keys sorted at every level, so equal arguments always give the same text. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** What a confirmation is bound to. */
export interface ConfirmationBinding {
  tool: string;
  connectionId: string;
  orgId: string;
  /** The tool arguments; the confirmation token itself is ignored. */
  args: Record<string, unknown>;
}

type Purpose = 't' | 'e'; // token for the model / requestState of an elicitation

function mac(purpose: Purpose, binding: ConfirmationBinding, exp: number): string {
  const { [CONFIRMATION_ARG]: _ignored, ...args } = binding.args;
  const digest = createHash('sha256').update(canonicalJson(args)).digest('base64url');
  return createHmac('sha256', KEY)
    .update([TOKEN_PREFIX, purpose, binding.tool, binding.connectionId, binding.orgId, digest, String(exp)].join('\n'))
    .digest('base64url');
}

function mint(purpose: Purpose, binding: ConfirmationBinding, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + LIMITS.CONFIRM_TTL_SEC;
  return `${TOKEN_PREFIX}.${purpose}.${exp}.${mac(purpose, binding, exp)}`;
}

export type Verification = 'ok' | 'expired' | 'invalid';

function verify(purpose: Purpose, token: unknown, binding: ConfirmationBinding, now = Date.now()): Verification {
  if (typeof token !== 'string') return 'invalid';
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== TOKEN_PREFIX || parts[1] !== purpose) return 'invalid';
  const exp = Number(parts[2]);
  if (!Number.isSafeInteger(exp)) return 'invalid';
  const expected = Buffer.from(mac(purpose, binding, exp));
  const given = Buffer.from(parts[3] ?? '');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 'invalid';
  if (exp * 1000 <= now) return 'expired';
  return 'ok';
}

/** Mint a confirmation token for the second call (exported for tests). */
export function mintConfirmationToken(binding: ConfirmationBinding, now?: number): string {
  return mint('t', binding, now);
}

/** Check a confirmation token against the arguments of this call (exported for tests). */
export function verifyConfirmationToken(token: unknown, binding: ConfirmationBinding, now?: number): Verification {
  return verify('t', token, binding, now);
}

const CLIENT_CAPABILITIES_KEY = 'io.modelcontextprotocol/clientCapabilities';

/** Whether this request's client can show a form elicitation (2026-07-28 only). */
export function canElicit(era: 'legacy' | 'modern', ctx: ServerContext): boolean {
  if (era !== 'modern') return false;
  const envelope = ctx.mcpReq.envelope as Record<string, unknown> | undefined;
  const capabilities = envelope?.[CLIENT_CAPABILITIES_KEY] as { elicitation?: Record<string, unknown> } | undefined;
  const elicitation = capabilities?.elicitation;
  if (!elicitation || typeof elicitation !== 'object') return false;
  // An empty elicitation capability means form mode (spec backwards compatibility).
  return Object.keys(elicitation).length === 0 || 'form' in elicitation;
}

const confirmSchema = z.object({
  confirm: z.boolean().describe('Check to confirm'),
});

export type ConfirmationStep =
  | { kind: 'proceed' }
  | { kind: 'declined' }
  | { kind: 'ask'; result: InputRequiredResult }
  | { kind: 'token'; token: string };

function invalidConfirmation(state: Verification): ToolError {
  return new ToolError({
    status: 400,
    code: state === 'expired' ? 'confirmation_expired' : 'confirmation_invalid',
    message: state === 'expired'
      ? 'The confirmation has expired.'
      : 'The confirmation does not match these arguments (it is bound to the exact arguments it was issued for).',
    hint: 'Call the tool again without confirmationToken to get a new summary, show it to the user, and send the new token only after they agree.',
  });
}

/**
 * Decide what a confirmable call does now: go ahead (valid token, or the user
 * accepted the elicitation), stop (the user declined), ask the client to
 * elicit, or hand the model a token.
 */
export function confirmationStep(
  binding: ConfirmationBinding,
  summary: string,
  era: 'legacy' | 'modern',
  ctx: ServerContext,
): ConfirmationStep {
  const token = binding.args[CONFIRMATION_ARG];
  if (token !== undefined) {
    const state = verify('t', token, binding);
    if (state !== 'ok') throw invalidConfirmation(state);
    return { kind: 'proceed' };
  }

  if (canElicit(era, ctx)) {
    const answer = inputResponse(ctx.mcpReq.inputResponses, 'confirm');
    if (answer.kind === 'elicit') {
      const state = verify('e', ctx.mcpReq.requestState<string>(), binding);
      if (state !== 'ok') throw invalidConfirmation(state);
      return answer.action === 'accept' && answer.content?.confirm === true ? { kind: 'proceed' } : { kind: 'declined' };
    }
    return {
      kind: 'ask',
      result: inputRequired({
        inputRequests: { confirm: inputRequired.elicit({ message: summary, requestedSchema: confirmSchema }) },
        requestState: mint('e', binding),
      }),
    };
  }

  return { kind: 'token', token: mint('t', binding) };
}
