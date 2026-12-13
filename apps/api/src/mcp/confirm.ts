import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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
 * Tokens and `requestState`s carry a random nonce and work once: the first
 * redemption records the nonce until expiry (Redis, shared by every replica).
 *
 * 2025-era requests always take the token path: answering a server-to-client
 * request would need the client's reply to reach the same replica.
 */

const KEY = createHmac('sha256', env.JWT_SECRET).update('hovod-mcp-confirmation-v2').digest();
const TOKEN_PREFIX = 'hvc2';

/** `exp` in its only accepted spelling: decimal seconds, no sign, no leading zero, no spaces. */
const EXP_PATTERN = /^[1-9][0-9]{0,11}$/;
/** 16 random bytes, base64url. */
const NONCE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/** HMAC-SHA256, base64url. */
const MAC_PATTERN = /^[A-Za-z0-9_-]{43}$/;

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
  /** OAuth grant id or API key id. */
  connectionId: string;
  orgId: string;
  /** The tool arguments; the confirmation token itself is ignored. */
  args: Record<string, unknown>;
}

type Purpose = 't' | 'e'; // token for the model / requestState of an elicitation

/* ─── Single use ──────────────────────────────────────────── */

/**
 * Confirmations already used, kept until they expire. Shared by every API
 * replica (Redis by default), so a token or an answered elicitation works
 * exactly once wherever the retry lands.
 */
export interface UsedConfirmations {
  /** Record `id` for `ttlSec` seconds; false when it was already recorded. */
  claim(id: string, ttlSec: number): Promise<boolean>;
}

const redisUsedConfirmations: UsedConfirmations = {
  async claim(id, ttlSec) {
    // Imported on first use: the queue module connects to Redis when loaded.
    const { transcodeQueue } = await import('../queue.js');
    const redis = await transcodeQueue.client;
    return (await redis.set(`hovod:mcp:confirm:${id}`, '1', 'EX', ttlSec, 'NX')) === 'OK';
  },
};

let usedConfirmations: UsedConfirmations = redisUsedConfirmations;

/** Replace where used confirmations are recorded (tests). */
export function setUsedConfirmations(store: UsedConfirmations): void {
  usedConfirmations = store;
}

/* ─── Tokens ──────────────────────────────────────────────── */

function mac(purpose: Purpose, binding: ConfirmationBinding, exp: string, nonce: string): string {
  const { [CONFIRMATION_ARG]: _ignored, ...args } = binding.args;
  const digest = createHash('sha256').update(canonicalJson(args)).digest('base64url');
  return createHmac('sha256', KEY)
    .update(canonicalJson([TOKEN_PREFIX, purpose, binding.tool, binding.connectionId, binding.orgId, digest, exp, nonce]))
    .digest('base64url');
}

function mint(purpose: Purpose, binding: ConfirmationBinding, now = Date.now()): string {
  const exp = String(Math.floor(now / 1000) + LIMITS.CONFIRM_TTL_SEC);
  const nonce = randomBytes(16).toString('base64url');
  return [TOKEN_PREFIX, purpose, exp, nonce, mac(purpose, binding, exp, nonce)].join('.');
}

/** `used`: valid, but already redeemed once. */
export type Verification = 'ok' | 'expired' | 'invalid' | 'used';

type Checked = { state: 'ok'; nonce: string; exp: number } | { state: 'expired' | 'invalid' };

/** Signature, binding and expiry; says nothing about earlier use. */
function check(purpose: Purpose, token: unknown, binding: ConfirmationBinding, now: number): Checked {
  if (typeof token !== 'string' || token.length > 512) return { state: 'invalid' };
  const parts = token.split('.');
  if (parts.length !== 5) return { state: 'invalid' };
  const [prefix, kind, exp, nonce, given] = parts as [string, string, string, string, string];
  if (prefix !== TOKEN_PREFIX || kind !== purpose) return { state: 'invalid' };
  if (!EXP_PATTERN.test(exp) || !NONCE_PATTERN.test(nonce) || !MAC_PATTERN.test(given)) return { state: 'invalid' };
  // Both sides are 43 base64url characters here, so the buffers have the same length.
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(mac(purpose, binding, exp, nonce)))) return { state: 'invalid' };
  const expSec = Number(exp);
  if (expSec * 1000 <= now) return { state: 'expired' };
  return { state: 'ok', nonce, exp: expSec };
}

function unavailable(): ToolError {
  return new ToolError({
    status: 503,
    code: 'confirmation_unavailable',
    message: 'Hovod cannot check confirmations right now: nothing was changed.',
    hint: 'Retry once in a minute; if it keeps failing, tell the user.',
  });
}

/** Check a token and use it up: only the first redemption of a valid token answers `ok`. */
async function redeem(purpose: Purpose, token: unknown, binding: ConfirmationBinding, now = Date.now()): Promise<Verification> {
  const checked = check(purpose, token, binding, now);
  if (checked.state !== 'ok') return checked.state;
  const ttlSec = Math.max(1, checked.exp - Math.floor(now / 1000) + 1);
  let first: boolean;
  try {
    first = await usedConfirmations.claim(`${purpose}:${checked.nonce}`, ttlSec);
  } catch {
    throw unavailable(); // never proceed without knowing the token was not used before
  }
  return first ? 'ok' : 'used';
}

/** Mint a confirmation token for the second call (exported for tests). */
export function mintConfirmationToken(binding: ConfirmationBinding, now?: number): string {
  return mint('t', binding, now);
}

/** Check a confirmation token against the arguments of this call, without using it up (exported for tests). */
export function verifyConfirmationToken(token: unknown, binding: ConfirmationBinding, now = Date.now()): Verification {
  return check('t', token, binding, now).state;
}

/** Check a confirmation token and use it up (exported for tests). */
export function redeemConfirmationToken(token: unknown, binding: ConfirmationBinding, now?: number): Promise<Verification> {
  return redeem('t', token, binding, now);
}

/** Mint the `requestState` of an elicitation (exported for tests). */
export function mintRequestState(binding: ConfirmationBinding, now?: number): string {
  return mint('e', binding, now);
}

/** Check the `requestState` of an answered elicitation and use it up (exported for tests). */
export function redeemRequestState(state: unknown, binding: ConfirmationBinding, now?: number): Promise<Verification> {
  return redeem('e', state, binding, now);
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

function invalidConfirmation(state: Exclude<Verification, 'ok'>): ToolError {
  const MESSAGES = {
    expired: ['confirmation_expired', 'The confirmation has expired.'],
    used: ['confirmation_used', 'This confirmation was already used: each confirmation works once.'],
    invalid: ['confirmation_invalid', 'The confirmation does not match these arguments (it is bound to the exact arguments it was issued for).'],
  } as const;
  const [code, message] = MESSAGES[state];
  return new ToolError({
    status: 400,
    code,
    message,
    hint: 'Call the tool again without confirmationToken to get a new summary, show it to the user, and send the new token only after they agree.',
  });
}

/**
 * Decide what a confirmable call does now: go ahead (valid token, or the user
 * accepted the elicitation), stop (the user declined), ask the client to
 * elicit, or hand the model a token. Tokens and answered elicitations are
 * used up here, so a replay never acts a second time and a declined
 * confirmation can never come back as accepted.
 */
export async function confirmationStep(
  binding: ConfirmationBinding,
  summary: string,
  era: 'legacy' | 'modern',
  ctx: ServerContext,
): Promise<ConfirmationStep> {
  const token = binding.args[CONFIRMATION_ARG];
  if (token !== undefined) {
    const state = await redeem('t', token, binding);
    if (state !== 'ok') throw invalidConfirmation(state);
    return { kind: 'proceed' };
  }

  if (canElicit(era, ctx)) {
    const answer = inputResponse(ctx.mcpReq.inputResponses, 'confirm');
    if (answer.kind === 'elicit') {
      // Any answer (accept, decline, cancel) uses up the request.
      const state = await redeem('e', ctx.mcpReq.requestState<string>(), binding);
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
