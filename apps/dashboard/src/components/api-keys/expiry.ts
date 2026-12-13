export const DAY = 86_400_000;

export function expiryDate(preset: string, custom: string, now = new Date()) {
  if (preset === 'never') return undefined;
  if (preset === 'custom') return new Date(custom + 'T00:00:00').toISOString();
  const date = new Date(now);
  if (preset === 'year') {
    date.setFullYear(date.getFullYear() + 1);
    // Clamp a leap-day anniversary to the last day of February.
    if (date.getMonth() !== now.getMonth()) date.setDate(0);
  } else {
    date.setDate(date.getDate() + Number(preset));
  }
  return date.toISOString();
}

export function tomorrow(now: Date) {
  const date = new Date(now);
  date.setDate(date.getDate() + 1);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/**
 * Last day a custom expiry may use. Keys store it as a database TIMESTAMP,
 * which ends on 19 January 2038 (UTC); the day before is safe in every time zone.
 */
export const MAX_EXPIRY_DATE = '2038-01-18';

/** A custom expiry: a real YYYY-MM-DD date from tomorrow through MAX_EXPIRY_DATE. */
export function isValidCustomDate(custom: string, now = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(custom);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return false;
  return custom >= tomorrow(now) && custom <= MAX_EXPIRY_DATE;
}

export function expiryStatus(expiresAt: string | null, now: number) {
  if (!expiresAt) return 'never';
  const remaining = Date.parse(expiresAt) - now;
  return remaining <= 0 ? 'expired' : remaining <= 7 * DAY ? 'soon' : 'active';
}
