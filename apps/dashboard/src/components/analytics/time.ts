import type { AnalyticsHourly } from '../../lib/types.js';

export interface LocalHourBucket {
  utcHour: number;
  /** Start of the bucket in local minutes past midnight (0..1439). */
  localStartMin: number;
  /** Short axis tick label in the viewer's locale/timezone. */
  axisLabel: string;
  /** Full local time range for tooltips (e.g. `14:00 – 14:59`). */
  rangeLabel: string;
  views: number;
}

const MINUTES_PER_DAY = 24 * 60;

function formatClock(totalMinutes: number, locale: string): string {
  const m = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 0, 1, h, min)));
}

function formatAxisHour(totalMinutes: number, locale: string): string {
  const m = ((totalMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const h = Math.floor(m / 60);
  const min = m % 60;
  if (min !== 0) return formatClock(m, locale);
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 0, 1, h, 0)));
}

/**
 * Shift 24 UTC hour buckets into the viewer's local time zone (`offsetMinutes` matches
 * `Date.prototype.getTimezoneOffset()`, i.e. `UTC - local` in minutes), ordered from
 * local midnight onward. Handles both whole-hour and fractional-hour time zones.
 */
export function shiftPeakHoursToLocal(
  data: AnalyticsHourly[],
  locale: string,
  offsetMinutes: number = new Date().getTimezoneOffset(),
): LocalHourBucket[] {
  const byUtc = new Map(data.map((d) => [d.hour, d.views]));
  const buckets: LocalHourBucket[] = [];

  for (let utcHour = 0; utcHour < 24; utcHour++) {
    const localStartMin = (((utcHour * 60 - offsetMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const localEndMin = (localStartMin + 59) % MINUTES_PER_DAY;
    buckets.push({
      utcHour,
      localStartMin,
      axisLabel: formatAxisHour(localStartMin, locale),
      rangeLabel: `${formatClock(localStartMin, locale)} – ${formatClock(localEndMin, locale)}`,
      views: byUtc.get(utcHour) ?? 0,
    });
  }

  return buckets.sort((a, b) => a.localStartMin - b.localStartMin);
}

/** Format a single UTC hour (0..23) as a local clock label (e.g. `13:00` in UTC+1). */
export function utcHourToLocalLabel(
  utcHour: number,
  locale: string,
  offsetMinutes: number = new Date().getTimezoneOffset(),
): string {
  const localStartMin = (((utcHour * 60 - offsetMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return formatClock(localStartMin, locale);
}

/** Short local time zone name (e.g. `CET`, `PST`, `GMT+5:30`), or empty string if unavailable. */
export function getLocalTimeZoneLabel(locale: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat(locale, { timeZoneName: 'short' }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}
