/**
 * Locale-aware formatting through Intl. Every function takes the locale
 * explicitly so it can be tested without a browser; components get bound
 * versions from `useT().fmt`.
 */
import { plural, type PluralForms } from './plural.js';
import type { Translations } from './types.js';

type DateInput = string | number | Date;

/** The `time` messages: "just now", and relative times where the browser has no wording. */
export type TimeMessages = Translations['time'];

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

type RelativeUnit = 'minute' | 'hour' | 'day' | 'month' | 'year';

/** The `time` keys of each unit, in the past and ahead. */
const UNIT_MESSAGES = {
  minute: ['minutesAgo', 'inMinutes'],
  hour: ['hoursAgo', 'inHours'],
  day: ['daysAgo', 'inDays'],
  month: ['monthsAgo', 'inMonths'],
  year: ['yearsAgo', 'inYears'],
} as const satisfies Record<RelativeUnit, readonly [keyof TimeMessages, keyof TimeMessages]>;

/**
 * The `time` keys only the relative-time fallback reads: every one but
 * `justNow`, which all locales show. Only the locales of
 * `RELATIVE_TIME_LOCALES` (loader) must translate them.
 */
export const RELATIVE_TIME_KEYS: readonly (keyof TimeMessages)[] = [...Object.values(UNIT_MESSAGES).flat(), 'yesterday', 'tomorrow'];

/** One relative time to put into words: `amount` units from now (negative in the past). */
type Distance =
  | { kind: 'justNow' }
  | { kind: 'unit'; unit: RelativeUnit; amount: number; calendar: boolean };

/**
 * The distance from `now` in the largest whole unit. `calendar` says whether a
 * word may replace the number: for days only when it names the right day
 * ("tomorrow", "après-demain"), always for minutes and hours, never for
 * months and years, counted in fixed lengths ("1 month ago", not "last
 * month"). Under a minute in the past is "just now"; under a minute ahead is
 * "in 1 minute" (past a few seconds of clock skew).
 */
function distance(time: number, now: number): Distance {
  const diff = (time - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < MINUTE) {
    // A few seconds ahead is clock skew (a comment just posted); further is a real future time.
    return diff > CLOCK_SKEW ? { kind: 'unit', unit: 'minute', amount: 1, calendar: false } : { kind: 'justNow' };
  }
  const sign = diff < 0 ? -1 : 1;
  const [unit, size]: [RelativeUnit, number] =
    abs < HOUR ? ['minute', MINUTE]
      : abs < DAY ? ['hour', HOUR]
        : abs < MONTH ? ['day', DAY]
          : abs < YEAR ? ['month', MONTH]
            : ['year', YEAR];
  const amount = sign * Math.floor(abs / size);
  const calendar = unit === 'day' ? calendarDays(now, time) === amount : unit === 'minute' || unit === 'hour';
  return { kind: 'unit', unit, amount, calendar };
}

function resolve<T>(value: T | (() => T) | undefined): T | undefined {
  return typeof value === 'function' ? (value as () => T)() : value;
}

const relativeTimeData = new Map<string, boolean>();

/**
 * Whether the browser can word relative times in `locale` itself. Chromium
 * ships no relative-time data for Irish and Maltese: there,
 * `formatRelativeTime` builds them from the `time` messages instead of
 * showing English.
 */
export function hasRelativeTimeData(locale: string): boolean {
  let has = relativeTimeData.get(locale);
  if (has === undefined) {
    has = Intl.RelativeTimeFormat.supportedLocalesOf([locale]).length > 0;
    relativeTimeData.set(locale, has);
  }
  return has;
}

interface RelativeTimeOptions {
  now?: number;
  /** The interface's own "just now" (instead of Intl's "now"). */
  justNow?: string | (() => string);
  style?: Intl.RelativeTimeFormatStyle;
  /** The `time` messages, used where the browser has no relative-time data for the locale. */
  messages?: TimeMessages | (() => TimeMessages);
}

/**
 * "3 hours ago", "in 6 days", "yesterday", in the locale's words: Intl's where
 * the browser has them, else the `time` messages (`messages`), with the same
 * units and thresholds. Under a minute in the past it is `justNow` when
 * given, otherwise Intl's "now".
 */
export function formatRelativeTime(value: DateInput, locale: string, options: RelativeTimeOptions = {}): string {
  const time = toDate(value).getTime();
  if (Number.isNaN(time)) return '';
  const messages = options.messages && !hasRelativeTimeData(locale) ? resolve(options.messages) : undefined;
  if (messages) return formatRelativeTimeFromMessages(value, locale, messages, options);
  const d = distance(time, options.now ?? Date.now());
  const style = options.style ?? 'long';
  const rtf = (numeric: 'auto' | 'always') =>
    cached(`r|${locale}|${style}|${numeric}`, () => new Intl.RelativeTimeFormat(locale, { numeric, style }));
  if (d.kind === 'justNow') return resolve(options.justNow) ?? rtf('auto').format(0, 'second');
  return rtf(d.calendar ? 'auto' : 'always').format(d.amount, d.unit);
}

/**
 * The same relative time built from the `time` messages: a plural form per
 * unit ("{count} minutes ago", "in {count} days"), "yesterday" and
 * "tomorrow" where Intl would use them, and `justNow` (else
 * `messages.justNow`) under a minute.
 */
export function formatRelativeTimeFromMessages(
  value: DateInput,
  locale: string,
  messages: TimeMessages,
  options: Pick<RelativeTimeOptions, 'now' | 'justNow'> = {},
): string {
  const time = toDate(value).getTime();
  if (Number.isNaN(time)) return '';
  const d = distance(time, options.now ?? Date.now());
  if (d.kind === 'justNow') return resolve(options.justNow) ?? messages.justNow;
  if (d.unit === 'day' && d.calendar && d.amount === -1) return messages.yesterday;
  if (d.unit === 'day' && d.calendar && d.amount === 1) return messages.tomorrow;
  const [past, ahead] = UNIT_MESSAGES[d.unit];
  return plural(locale, Math.abs(d.amount), d.amount < 0 ? messages[past] : messages[ahead]);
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
 * The functions above bound to one locale (see `useT().fmt`). The `time`
 * messages are read only when needed, so an untranslated wording is not
 * reported until it shows.
 */
export function createFormatters(locale: string, time?: () => TimeMessages) {
  return {
    relativeTime: (value: DateInput, options: { style?: Intl.RelativeTimeFormatStyle } = {}) =>
      formatRelativeTime(value, locale, { ...options, justNow: time && (() => time().justNow), messages: time }),
    /** The form of a count-dependent message for `count`, `{count}` filled (see `plural`). */
    plural: (count: number, forms: PluralForms, formatted?: string) => plural(locale, count, forms, formatted),
    date: (value: DateInput | null | undefined, options?: Intl.DateTimeFormatOptions) => formatDate(value, locale, options),
    integer: (value: number) => formatInteger(value, locale),
    compact: (value: number) => formatCompactNumber(value, locale),
    fileSize: (bytes: number) => formatFileSize(bytes, locale),
    watchTime: (seconds: number) => formatWatchTime(seconds, locale),
  };
}

export type Formatters = ReturnType<typeof createFormatters>;
