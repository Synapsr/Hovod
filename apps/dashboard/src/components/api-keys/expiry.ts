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

export function expiryStatus(expiresAt: string | null, now: number) {
  if (!expiresAt) return 'never';
  const remaining = Date.parse(expiresAt) - now;
  return remaining <= 0 ? 'expired' : remaining <= 7 * DAY ? 'soon' : 'active';
}
