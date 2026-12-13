/**
 * Locale-aware formatting through Intl. Every function takes the locale
 * explicitly so it can be tested without a browser; components get bound
 * versions from `useT().fmt`.
 */

type DateInput = string | number | Date;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

/* Intl formatters are costly to build and these run in lists: keep one per options. */
const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  let value = cache.get(key) as T | undefined;
  if (!value) {
    value = make();
    cache.set(key, value);
  }
  return value;
}

const numberFormat = (locale: string, options: Intl.NumberFormatOptions = {}) =>
  cached(`n|${locale}|${JSON.stringify(options)}`, () => new Intl.NumberFormat(locale, options));

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
const CLOCK_SKEW = 10;

/** Whole calendar days from `from` to `to`, in the viewer's time zone. */
function calendarDays(from: number, to: number): number {
  const a = new Date(from);
  const b = new Date(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / (DAY * 1000));
}

/**
 * "3 hours ago", "in 6 days", "yesterday": the distance from `now` in the
 * largest whole unit. Calendar words ("tomorrow", "après-demain") are used only
 * when they name the right day; months and years, counted in fixed lengths,
 * are always numeric ("1 month ago", not "last month"). Under a minute in the
 * past it is `justNow` when given (the interface's own wording), otherwise
 * Intl's "now"; under a minute ahead it is "in 1 minute" (past a few seconds
 * of clock skew).
 */
export function formatRelativeTime(
  value: DateInput,
  locale: string,
  options: { now?: number; justNow?: string | (() => string); style?: Intl.RelativeTimeFormatStyle } = {},
): string {
  const time = toDate(value).getTime();
  if (Number.isNaN(time)) return '';
  const now = options.now ?? Date.now();
  const diff = (time - now) / 1000;
  const abs = Math.abs(diff);
  const style = options.style ?? 'long';
  const rtf = (numeric: 'auto' | 'always') =>
    cached(`r|${locale}|${style}|${numeric}`, () => new Intl.RelativeTimeFormat(locale, { numeric, style }));
  if (abs < MINUTE) {
    // A few seconds ahead is clock skew (a comment just posted); further is a real future time.
    if (diff > CLOCK_SKEW) return rtf('always').format(1, 'minute');
    const justNow = typeof options.justNow === 'function' ? options.justNow() : options.justNow;
    return justNow ?? rtf('auto').format(0, 'second');
  }
  const sign = diff < 0 ? -1 : 1;
  const [unit, size]: [Intl.RelativeTimeFormatUnit, number] =
    abs < HOUR ? ['minute', MINUTE]
      : abs < DAY ? ['hour', HOUR]
        : abs < MONTH ? ['day', DAY]
          : abs < YEAR ? ['month', MONTH]
            : ['year', YEAR];
  const amount = sign * Math.floor(abs / size);
  const calendar = unit === 'day' ? calendarDays(now, time) === amount : unit === 'minute' || unit === 'hour';
  return rtf(calendar ? 'auto' : 'always').format(amount, unit);
}

/** "12 March 2026" (or the locale's order and month names). */
export function formatDate(value: DateInput | null | undefined, locale: string, options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' }): string {
  if (value === null || value === undefined || value === '') return '';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return cached(`d|${locale}|${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(locale, options)).format(date);
}

/** Integer with the locale's grouping: 12,345 / 12 345 / 12.345. */
export function formatInteger(value: number, locale: string): string {
  return numberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

/** Counts in stat tiles: 987, 12.3K, 1.2M (compact once past a thousand). */
export function formatCompactNumber(value: number, locale: string): string {
  if (Math.abs(value) < 1000) return formatInteger(value, locale);
  return numberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

const SIZE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

/** Binary sizes with the locale's unit names and decimal mark: 1.5 MB, 1,5 Mo. */
export function formatFileSize(bytes: number, locale: string): string {
  let value = Math.max(0, bytes);
  let index = 0;
  while (value >= 1024 && index < SIZE_UNITS.length - 1) {
    value /= 1024;
    index += 1;
  }
  return numberFormat(locale, {
    style: 'unit',
    unit: SIZE_UNITS[index],
    // "512 bytes" reads better than "512 byte" (the short form is not pluralised in English).
    unitDisplay: index === 0 ? 'long' : 'short',
    maximumFractionDigits: index === 0 ? 0 : index >= 3 ? 2 : 1,
  }).format(value);
}

function unit(value: number, name: 'hour' | 'minute' | 'second', locale: string): string {
  return numberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'narrow' }).format(value);
}

/** Total watch time: 45s, 3m 20s, 2h 5m (largest two units, the locale's symbols). */
export function formatWatchTime(totalSeconds: number, locale: string): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  if (sec < MINUTE) return unit(sec, 'second', locale);
  if (sec < HOUR) return `${unit(Math.floor(sec / MINUTE), 'minute', locale)} ${unit(sec % MINUTE, 'second', locale)}`;
  return `${unit(Math.floor(sec / HOUR), 'hour', locale)} ${unit(Math.floor((sec % HOUR) / MINUTE), 'minute', locale)}`;
}

/**
 * The functions above bound to one locale (see `useT().fmt`). `justNow` is read
 * only when needed, so an untranslated wording is not reported until it shows.
 */
export function createFormatters(locale: string, justNow?: () => string) {
  return {
    relativeTime: (value: DateInput, options: { style?: Intl.RelativeTimeFormatStyle } = {}) =>
      formatRelativeTime(value, locale, { ...options, justNow }),
    date: (value: DateInput | null | undefined, options?: Intl.DateTimeFormatOptions) => formatDate(value, locale, options),
    integer: (value: number) => formatInteger(value, locale),
    compact: (value: number) => formatCompactNumber(value, locale),
    fileSize: (bytes: number) => formatFileSize(bytes, locale),
    watchTime: (seconds: number) => formatWatchTime(seconds, locale),
  };
}

export type Formatters = ReturnType<typeof createFormatters>;
