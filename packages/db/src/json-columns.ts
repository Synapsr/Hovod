/**
 * JSON columns.
 *
 * MySQL returns a JSON column already parsed, while MariaDB stores JSON as
 * LONGTEXT and returns its text. Rows written by older releases may also hold
 * an extra JSON string layer around the value. The column types in schema.ts
 * decode every JSON column with the helpers below, so a value read through
 * Drizzle is already an object, an array or `null` on both engines: read sites
 * never parse it again.
 */

/** Unwraps up to two layers of JSON text. Invalid text gives `undefined`. */
function unwrapJson(raw: unknown): unknown {
  let value = raw;
  for (let depth = 0; depth < 2 && typeof value === 'string'; depth++) {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return undefined;
    }
  }
  return value;
}

/** A driver value as a plain object, or `null` when it is malformed or not an object. */
export function decodeJsonObject(raw: unknown): Record<string, unknown> | null {
  const value = unwrapJson(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** A driver value as an array, or `null` when it is malformed or not an array. */
export function decodeJsonArray(raw: unknown): unknown[] | null {
  const value = unwrapJson(raw);
  return Array.isArray(value) ? value : null;
}

/** What the public watch and embed pages expose for one asset (`assets.public_settings`). */
export interface PublicSettings {
  allowDownload: boolean;
  showTranscript: boolean;
  showChapters: boolean;
  showComments: boolean;
}

export const DEFAULT_PUBLIC_SETTINGS: Readonly<PublicSettings> = Object.freeze({
  allowDownload: false,
  showTranscript: true,
  showChapters: true,
  showComments: true,
});

/**
 * An asset's public settings (`assets.publicSettings` as read through Drizzle)
 * with the defaults filled in. Only boolean values of the known keys are kept;
 * anything else falls back to its default.
 */
export function readPublicSettings(stored: Readonly<Record<string, unknown>> | null | undefined): PublicSettings {
  const settings = { ...DEFAULT_PUBLIC_SETTINGS };
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return settings;
  for (const key of Object.keys(DEFAULT_PUBLIC_SETTINGS) as (keyof PublicSettings)[]) {
    const value = stored[key];
    if (typeof value === 'boolean') settings[key] = value;
  }
  return settings;
}
