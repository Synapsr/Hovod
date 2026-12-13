import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** `bytes` random bytes as base64url (32 bytes → 43 characters, 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** HMAC-SHA256 hex of `value` — how codes and tokens are stored. */
export function hmacHex(key: string | Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/* ─── PKCE (RFC 7636, S256 only) ─────────────────────────── */

const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
/** base64url of a SHA-256 digest: 43 characters, no padding. */
const S256_CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

export function isValidCodeChallenge(challenge: unknown): challenge is string {
  return typeof challenge === 'string' && S256_CHALLENGE_RE.test(challenge);
}

export function pkceChallengeOf(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/** True when `verifier` is well-formed and hashes (S256) to `challenge`. */
export function verifyPkceS256(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || !VERIFIER_RE.test(verifier)) return false;
  if (!isValidCodeChallenge(challenge)) return false;
  return safeEqual(pkceChallengeOf(verifier), challenge);
}

/* ─── Signed, expiring payloads ──────────────────────────── */

export class SignedPayloadError extends Error {
  constructor(public readonly reason: 'invalid' | 'expired') {
    super(reason === 'expired' ? 'This request has expired' : 'This request is invalid');
    this.name = 'SignedPayloadError';
  }
}

/** `base64url(JSON).base64url(HMAC)`. The payload must carry `exp` (Unix seconds). */
export function signPayload(payload: { exp: number } & Record<string, unknown>, key: Buffer): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', key).update(body).digest('base64url');
  return `${body}.${signature}`;
}

/** Verify signature and expiry; throws {@link SignedPayloadError}. */
export function verifySignedPayload<T extends { exp: number }>(blob: unknown, key: Buffer, now = Date.now()): T {
  if (typeof blob !== 'string' || blob.length > 16_384) throw new SignedPayloadError('invalid');
  const parts = blob.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new SignedPayloadError('invalid');
  const [body, signature] = parts as [string, string];
  const expected = createHmac('sha256', key).update(body).digest('base64url');
  if (!safeEqual(signature, expected)) throw new SignedPayloadError('invalid');
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw new SignedPayloadError('invalid');
  }
  if (!payload || typeof payload !== 'object' || typeof (payload as { exp?: unknown }).exp !== 'number') {
    throw new SignedPayloadError('invalid');
  }
  if ((payload as { exp: number }).exp * 1000 <= now) throw new SignedPayloadError('expired');
  return payload as T;
}

/* ─── Text shown to users ────────────────────────────────── */

/** Control characters: replaced by a space in a name shown on the consent screen. */
const CONTROL_TEXT_RE = /[\u0000-\u001f\u007f-\u009f]/g;

/**
 * Invisible characters: removed, so `Clau\u00adde` reads and matches as `Claude`.
 * Soft hyphen, combining grapheme joiner, Arabic letter mark, Hangul fillers,
 * Mongolian vowel separator, zero-width and bidi controls, word joiners, BOM.
 */
const INVISIBLE_TEXT_RE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;

/** Collapse a client-provided label to one plain line of at most `max` characters. */
export function cleanLabel(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(INVISIBLE_TEXT_RE, '').replace(CONTROL_TEXT_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return Array.from(cleaned).slice(0, max).join('');
}
