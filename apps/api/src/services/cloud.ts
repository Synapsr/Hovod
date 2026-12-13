import { randomBytes, scryptSync, createHmac, timingSafeEqual } from 'node:crypto';
import { nanoid } from 'nanoid';
import { sql } from 'drizzle-orm';
import { apiKeys, ID_LENGTH } from '@hovod/db';

/* ─── Password Hashing (scrypt) ──────────────────────────── */

const SCRYPT_KEY_LEN = 64;
const SALT_LEN = 16;

/** Hash a password with a random salt. Returns "salt:hash" (hex-encoded). */
export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_LEN);
  const hash = scryptSync(password, salt, SCRYPT_KEY_LEN);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

/** Constant-time compare that tolerates different lengths instead of throwing. */
function safeEqual(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verify a password against a "salt:hash" string.
 *
 * Returns false — never throws — for anything that is not a well-formed stored
 * hash (truncated column, non-hex characters, a hash from another algorithm).
 * A malformed row used to reach `timingSafeEqual` with mismatched buffers and
 * surface as a 500 on the login route.
 */
export function verifyPassword(password: string, stored: string): boolean {
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, hashHex] = parts as [string, string];
  if (!/^[0-9a-fA-F]+$/.test(saltHex) || !/^[0-9a-fA-F]+$/.test(hashHex)) return false;
  if (saltHex.length !== SALT_LEN * 2 || hashHex.length !== SCRYPT_KEY_LEN * 2) return false;

  try {
    const salt = Buffer.from(saltHex, 'hex');
    const storedHash = Buffer.from(hashHex, 'hex');
    const candidateHash = scryptSync(password, salt, SCRYPT_KEY_LEN);
    return safeEqual(storedHash, candidateHash);
  } catch {
    return false;
  }
}

/* ─── JWT (HS256 via node:crypto) ────────────────────────── */

export interface JwtPayload {
  /** User id. */
  sub: string;
  /** Organization the token is scoped to. */
  org: string;
  /**
   * `org_members.id` of the membership the token was issued for, so a later
   * membership of the same user in the same org (removed, then invited again)
   * does not revive it. Absent from tokens minted before the claim existed.
   */
  mid?: string;
  /** `users.token_version` at signing time — a bump invalidates the token. */
  tv: number;
  iat: number;
  exp: number;
}

/** What a caller provides to {@link signJwt}: every new token names its membership. */
export type JwtClaims = Pick<JwtPayload, 'sub' | 'org' | 'tv'> & { mid: string };

function base64url(data: string | Buffer): string {
  const buf = typeof data === 'string' ? Buffer.from(data) : data;
  return buf.toString('base64url');
}

function base64urlDecode(str: string): string {
  return Buffer.from(str, 'base64url').toString();
}

const JWT_HEADER = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

/** Access token lifetime. Short enough that a stolen token expires quickly. */
export const JWT_EXPIRY_SECONDS = 24 * 60 * 60; // 24 hours

/** Sign a JWT with HS256, valid `ttlSeconds` (a dashboard session by default). */
export function signJwt(payload: JwtClaims, secret: string, ttlSeconds: number = JWT_EXPIRY_SECONDS): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = { ...payload, iat: now, exp: now + ttlSeconds };
  const body = base64url(JSON.stringify(fullPayload));
  const data = `${JWT_HEADER}.${body}`;
  const sig = createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

/**
 * Verify and decode a JWT. Throws on invalid/expired tokens. `ignoreExpiration`
 * is only for checking again, mid-request, a token that was valid when the
 * request started: the signature and the payload are still verified.
 */
export function verifyJwt(token: string, secret: string, options: { ignoreExpiration?: boolean } = {}): JwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid token format');

  const [header, body, signature] = parts as [string, string, string];
  const expectedSig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');

  if (!safeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
    throw new Error('Invalid token signature');
  }

  let payload: JwtPayload;
  try {
    payload = JSON.parse(base64urlDecode(body)) as JwtPayload;
  } catch {
    throw new Error('Invalid token payload');
  }
  if (!payload || typeof payload.sub !== 'string' || typeof payload.org !== 'string') {
    throw new Error('Invalid token payload');
  }
  if (payload.mid !== undefined && typeof payload.mid !== 'string') {
    throw new Error('Invalid token payload');
  }
  if (typeof payload.exp !== 'number') throw new Error('Invalid token payload');
  if (!options.ignoreExpiration && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Token expired');
  }

  // Tokens minted before token_version existed are treated as version 0.
  if (typeof payload.tv !== 'number') payload.tv = 0;

  return payload;
}

/* ─── API Key Generation ─────────────────────────────────── */

const API_KEY_PREFIX = 'mk_live_';

/** Scopes an API key can carry. `null` in the DB means full access. */
export const API_KEY_SCOPES = { READ: 'read', WRITE: 'write' } as const;

/**
 * Decode a stored `api_keys.scopes` value.
 *
 * MySQL hands JSON columns back parsed, MariaDB as text (its JSON type is a
 * LONGTEXT alias), so both forms are accepted. Returns `null` only for a SQL
 * NULL — keys created before scopes existed — and `[]` for anything that is
 * not a JSON array of strings, so a damaged value never widens access.
 */
export function decodeScopes(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  let value: unknown = raw;
  if (typeof value === 'string' || Buffer.isBuffer(value)) {
    try {
      value = JSON.parse(value.toString());
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value) || !value.every((scope) => typeof scope === 'string')) return [];
  return value as string[];
}

/**
 * Select fields for a key's scopes. Only SQL NULL marks a legacy full-access
 * key, but MySQL returns a stored JSON `null` as a JS null too (and Drizzle then
 * skips the column decoder), so the query tells the two apart. Read the result
 * with `readKeyScopes`.
 */
export const apiKeyScopesFields = {
  scopes: apiKeys.scopes,
  scopesSqlNull: sql<number | string>`(${apiKeys.scopes} IS NULL)`,
};

/** A key's effective scopes: `null` only for SQL NULL, `[]` for a JSON null or anything malformed. */
export function readKeyScopes(row: { scopes: string[] | null; scopesSqlNull: number | string }): string[] | null {
  if (Number(row.scopesSqlNull) === 1) return null;
  return Array.isArray(row.scopes) ? row.scopes : [];
}

/** True when the key may perform mutating requests: legacy (NULL) keys, or an explicit `write` scope. */
export function scopesAllowWrite(scopes: unknown): boolean {
  const list = decodeScopes(scopes);
  if (list === null) return true; // legacy key → full access
  return list.includes(API_KEY_SCOPES.WRITE);
}

/** Generate a new API key. Returns the raw key (shown once) and its HMAC hash for storage. */
export function generateApiKey(secret: string): { raw: string; hash: string; prefix: string } {
  const raw = `${API_KEY_PREFIX}${nanoid(ID_LENGTH.API_KEY)}`;
  return { raw, hash: hashApiKey(raw, secret), prefix: raw.slice(0, 12) };
}

/** HMAC-SHA256 hash of an API key for storage and lookup. */
export function hashApiKey(raw: string, secret: string): string {
  return createHmac('sha256', secret).update(raw).digest('hex');
}
