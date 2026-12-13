import type { AnalyticsHourly, AnalyticsTimeSeries, AnalyticsUtcHourBucket } from '../../lib/types.js';

export interface PeakHourBucket {
  /** Bucket start in minutes past midnight (0..1439) in the target time zone. */
  startMin: number;
  /** UTC hour (0..23) when representable by a single UTC hour, otherwise `null`. */
  utcHour: number | null;
  /** Short axis tick label in the viewer's locale/timezone. */
  axisLabel: string;
  /** Full 60-minute range for tooltips (e.g. `14:00 – 14:59` or `23:30 – 00:29`). */
  rangeLabel: string;
  views: number;
}

export interface PeakHoursOptions {
  /** 24 UTC hour buckets (always provided by the API). */
  data: AnalyticsHourly[];
  /**
   * Dated UTC hourly buckets (`YYYY-MM-DDTHH:00:00Z`) so every session is projected
   * with the offset active on its own date (accurate across DST transitions).
   */
  datedBuckets?: AnalyticsUtcHourBucket[];
  /** `'utc'` (default, matches UTC headings) or `'local'` (viewer's local time zone). */
  timeZone?: 'utc' | 'local';
  /** Locale for clock formatting. */
  locale: string;
  /** Explicit IANA time zone (e.g. `'Europe/Paris'`, `'Asia/Kolkata'`), defaults to runtime local zone. */
  ianaTimeZone?: string;
  /**
   * Fixed offset fallback (`UTC - local` in minutes, matching `Date.prototype.getTimezoneOffset()`),
   * used only when `timeZone === 'local'` and `datedBuckets` is unavailable.
   */
  fallbackOffsetMinutes?: number;
  /** Reference timestamp for baseline minute offset / fixed-offset fallback. */
  now?: Date;
}

export interface PeakHoursResult {
  buckets: PeakHourBucket[];
  /** Formatted clock start of the peak bucket, or `null` when there are no views. */
  peakLabel: string | null;
  /** Start minute (0..1439) of the peak bucket, or `null` when there are no views. */
  peakStartMin: number | null;
  /** `true` when local mode fell back to a single fixed offset because dated buckets were absent. */
  usesFixedOffset: boolean;
  /** `true` when nonempty dated buckets spanned more than one UTC offset (e.g. across DST). */
  spansDstChange: boolean;
  /**
   * Short time zone / offset label(s) actually used to convert the shown hours
   * (e.g. `['UTC']`, `['GMT+2']`, `['GMT+1', 'GMT+2']`, `['EST', 'EDT']`, `['GMT+5:30']`),
   * ordered from smaller to larger UTC offset (standard time before daylight-saving time).
   */
  timeZoneOffsets: string[];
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

function makeMinuteExtractor(ianaTimeZone?: string): (date: Date) => number {
  if (!ianaTimeZone) {
    return (date: Date) => date.getHours() * 60 + date.getMinutes();
  }
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: ianaTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return (date: Date) => {
    const parts = fmt.formatToParts(date);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    return h * 60 + m;
  };
}

/** Compute `UTC - local` offset in minutes for a specific instant and IANA zone (same sign as `getTimezoneOffset`). */
function getOffsetMinutesForInstant(date: Date, ianaTimeZone?: string): number {
  if (!ianaTimeZone) return date.getTimezoneOffset();
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: ianaTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const localAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
  const instantMin = Math.floor(date.getTime() / 60_000) * 60_000;
  return Math.round((instantMin - localAsUtc) / 60_000);
}

function formatOffsetMinutes(offsetMinutes: number): string {
  const total = -offsetMinutes;
  if (total === 0) return 'UTC';
  const sign = total > 0 ? '+' : '-';
  const abs = Math.abs(total);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return minutes === 0
    ? `GMT${sign}${hours}`
    : `GMT${sign}${hours}:${String(minutes).padStart(2, '0')}`;
}

function getShortOffsetLabel(locale: string, date: Date, ianaTimeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZoneName: 'shortOffset',
      ...(ianaTimeZone ? { timeZone: ianaTimeZone } : {}),
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

function resolveOffsetLabels(
  seenOffsets: Map<number, Date>,
  locale: string,
  ianaTimeZone?: string,
): string[] {
  // Sort by UTC+offset ascending (standard time before daylight-saving time), e.g. GMT+1 before GMT+2, EST before EDT.
  const ordered = Array.from(seenOffsets.entries()).sort((a, b) => b[0] - a[0]);
  const shortLabels = ordered.map(([offsetMin, sampleDate]) =>
    getLocalTimeZoneLabel(locale, sampleDate, ianaTimeZone) || formatOffsetMinutes(offsetMin),
  );
  if (new Set(shortLabels).size === shortLabels.length) {
    return shortLabels;
  }
  return ordered.map(([offsetMin, sampleDate]) =>
    getShortOffsetLabel(locale, sampleDate, ianaTimeZone) || formatOffsetMinutes(offsetMin),
  );
}

function finalizeBuckets(
  buckets: PeakHourBucket[],
  locale: string,
  usesFixedOffset: boolean,
  spansDstChange: boolean,
  timeZoneOffsets: string[],
): PeakHoursResult {
  let peak: PeakHourBucket | null = null;
  for (const b of buckets) {
    if (b.views > 0 && (!peak || b.views > peak.views)) peak = b;
  }
  return {
    buckets,
    peakLabel: peak ? formatClock(peak.startMin, locale) : null,
    peakStartMin: peak ? peak.startMin : null,
    usesFixedOffset,
    spansDstChange,
    timeZoneOffsets,
  };
}

/**
 * Shared peak-hours computation used by both the organization Analytics page and the
 * video Analytics tab.
 *
 * - In `'utc'` mode (default), renders the 24 UTC hour buckets directly so UTC headings and
 *   badges match the bars regardless of the viewer's browser time zone.
 * - In `'local'` mode with `datedBuckets`, projects every UTC hour bucket using the offset
 *   active on that specific date (DST-accurate), preserves fractional-offset ranges (e.g.
 *   `05:30 – 06:29`, `23:30 – 00:29`), records the exact offset(s) used to convert the
 *   contributing views, and computes the peak from the grouped local buckets.
 * - In `'local'` mode without `datedBuckets` (older API fallback), falls back to a fixed
 *   offset and sets `usesFixedOffset: true` so the UI can label that limitation.
 */
export function computePeakHours({
  data,
  datedBuckets,
  timeZone = 'utc',
  locale,
  ianaTimeZone,
  fallbackOffsetMinutes,
  now = new Date(),
}: PeakHoursOptions): PeakHoursResult {
  if (timeZone === 'utc') {
    const byUtc = new Map(data.map((d) => [d.hour, d.views]));
    const buckets: PeakHourBucket[] = [];
    for (let h = 0; h < 24; h++) {
      const startMin = h * 60;
      const endMin = (startMin + 59) % MINUTES_PER_DAY;
      buckets.push({
        startMin,
        utcHour: h,
        axisLabel: formatAxisHour(startMin, locale),
        rangeLabel: `${formatClock(startMin, locale)} – ${formatClock(endMin, locale)}`,
        views: byUtc.get(h) ?? 0,
      });
    }
    return finalizeBuckets(buckets, locale, false, false, ['UTC']);
  }

  if (datedBuckets !== undefined) {
    const toLocalMinutes = makeMinuteExtractor(ianaTimeZone);

    const activeCounts = new Map<number, number>();
    const seenOffsets = new Map<number, Date>();
    for (const item of datedBuckets) {
      if (item.views <= 0) continue;
      const dt = new Date(item.bucket);
      if (Number.isNaN(dt.getTime())) continue;
      const startMin = toLocalMinutes(dt);
      activeCounts.set(startMin, (activeCounts.get(startMin) ?? 0) + item.views);
      const offsetMin = getOffsetMinutesForInstant(dt, ianaTimeZone);
      if (!seenOffsets.has(offsetMin)) {
        seenOffsets.set(offsetMin, dt);
      }
    }

    const refInstant = seenOffsets.size === 1
      ? Array.from(seenOffsets.values())[0]!
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
    const baseMinute = toLocalMinutes(refInstant) % 60;

    const counts = new Map<number, number>();
    for (let h = 0; h < 24; h++) {
      counts.set(h * 60 + baseMinute, 0);
    }
    for (const [startMin, views] of activeCounts) {
      counts.set(startMin, (counts.get(startMin) ?? 0) + views);
    }

    const timeZoneOffsets = seenOffsets.size > 0
      ? resolveOffsetLabels(seenOffsets, locale, ianaTimeZone)
      : [
          getLocalTimeZoneLabel(locale, now, ianaTimeZone)
            || formatOffsetMinutes(getOffsetMinutesForInstant(now, ianaTimeZone)),
        ];

    const buckets: PeakHourBucket[] = Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([startMin, views]) => {
        const endMin = (startMin + 59) % MINUTES_PER_DAY;
        return {
          startMin,
          utcHour: null,
          axisLabel: formatAxisHour(startMin, locale),
          rangeLabel: `${formatClock(startMin, locale)} – ${formatClock(endMin, locale)}`,
          views,
        };
      });

    return finalizeBuckets(buckets, locale, false, seenOffsets.size > 1, timeZoneOffsets);
  }

  // Fixed-offset fallback for older servers that do not return `peakHourBuckets`.
  const offsetMinutes = fallbackOffsetMinutes ?? getOffsetMinutesForInstant(now, ianaTimeZone);
  const fixedOffsetLabel = fallbackOffsetMinutes !== undefined
    ? formatOffsetMinutes(fallbackOffsetMinutes)
    : getLocalTimeZoneLabel(locale, now, ianaTimeZone) || formatOffsetMinutes(offsetMinutes);
  const byUtc = new Map(data.map((d) => [d.hour, d.views]));
  const buckets: PeakHourBucket[] = [];
  for (let utcHour = 0; utcHour < 24; utcHour++) {
    const startMin = (((utcHour * 60 - offsetMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const endMin = (startMin + 59) % MINUTES_PER_DAY;
    buckets.push({
      startMin,
      utcHour,
      axisLabel: formatAxisHour(startMin, locale),
      rangeLabel: `${formatClock(startMin, locale)} – ${formatClock(endMin, locale)}`,
      views: byUtc.get(utcHour) ?? 0,
    });
  }
  buckets.sort((a, b) => a.startMin - b.startMin);
  return finalizeBuckets(buckets, locale, true, false, [fixedOffsetLabel]);
}

/**
 * Format the time-zone label for a peak-hours heading and chart tooltips from the
 * offset(s) actually used to convert the displayed hours:
 * - Single offset: that short zone/offset label (e.g. `'GMT+2'`, `'EDT'`, `'GMT+5:30'`, `'UTC'`).
 * - Multiple offsets (e.g. spanning a DST transition): `'{localTimeLabel} ({offset1}/{offset2})'`,
 *   for example `'local time (GMT+1/GMT+2)'`.
 */
export function formatPeakHoursTimeZoneLabel(
  result: Pick<PeakHoursResult, 'timeZoneOffsets' | 'spansDstChange'>,
  localTimeLabel: string,
): string {
  const offsets = result.timeZoneOffsets.filter(Boolean);
  if (offsets.length === 0) return localTimeLabel;
  if (offsets.length === 1 && !result.spansDstChange) return offsets[0]!;
  if (offsets.length >= 2) return `${localTimeLabel} (${offsets.join('/')})`;
  return localTimeLabel;
}

/** Format a peak-hour tooltip heading without double-wrapping parenthesized zone labels. */
export function formatPeakHourTooltipLabel(rangeLabel: string, timeZoneLabel: string): string {
  if (!timeZoneLabel) return rangeLabel;
  return timeZoneLabel.includes('(')
    ? `${rangeLabel} · ${timeZoneLabel}`
    : `${rangeLabel} (${timeZoneLabel})`;
}

/**
 * Pick the best dated UTC hourly buckets from an analytics response: uses `peakHourBuckets`
 * when the API provides it, or derives dated buckets from an hourly `timeSeries` (`7d`) on
 * older servers. Returns `undefined` when only undifferentiated 24-hour totals exist.
 */
export function resolveDatedPeakHourBuckets(
  peakHourBuckets: AnalyticsUtcHourBucket[] | undefined,
  timeSeries: AnalyticsTimeSeries[] | undefined,
  granularity: 'hour' | 'day' | undefined,
): AnalyticsUtcHourBucket[] | undefined {
  if (peakHourBuckets !== undefined) return peakHourBuckets;
  if (granularity === 'hour' && timeSeries) {
    return timeSeries
      .filter((p) => p.views > 0 && p.date.includes('T'))
      .map((p) => ({ bucket: p.date, views: p.views }));
  }
  return undefined;
}

/** Short local time zone name (e.g. `CET`, `PST`, `GMT+5:30`), or empty string if unavailable. */
export function getLocalTimeZoneLabel(locale: string, date: Date = new Date(), ianaTimeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZoneName: 'short',
      ...(ianaTimeZone ? { timeZone: ianaTimeZone } : {}),
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

/** Peak hours as every analytics view shows them: in the viewer's local time. */
export interface LocalPeakHours {
  /** Dated UTC buckets the hours were projected from, when the data has them. */
  datedBuckets: AnalyticsUtcHourBucket[] | undefined;
  peak: PeakHoursResult;
  /** Heading and tooltip label: the zone / offset(s) actually used. */
  timeZoneLabel: string;
}

/**
 * The organization Analytics page and a video's Analytics tab share this: the
 * API's dated UTC buckets (or a 7-day hourly series) are projected with the
 * offset of their own date, a fixed current offset is used otherwise
 * (`peak.usesFixedOffset`), and the label names the offset(s) actually used.
 */
export function localPeakHours(
  source: {
    peakHours: AnalyticsHourly[];
    peakHourBuckets?: AnalyticsUtcHourBucket[];
    timeSeries?: AnalyticsTimeSeries[];
    granularity?: 'hour' | 'day';
  },
  locale: string,
  localTimeLabel: string,
  opts: Pick<PeakHoursOptions, 'ianaTimeZone' | 'now'> = {},
): LocalPeakHours {
  const datedBuckets = resolveDatedPeakHourBuckets(source.peakHourBuckets, source.timeSeries, source.granularity);
  const peak = computePeakHours({ data: source.peakHours, datedBuckets, timeZone: 'local', locale, ...opts });
  return { datedBuckets, peak, timeZoneLabel: formatPeakHoursTimeZoneLabel(peak, localTimeLabel) };
}
