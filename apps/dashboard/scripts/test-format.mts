/**
 * Locale-aware formatting (Intl). Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFormatters,
  formatCompactNumber,
  formatDate,
  formatFileSize,
  formatInteger,
  formatRelativeTime,
  formatRelativeTimeFromMessages,
  formatWatchTime,
  hasRelativeTimeData,
  type TimeMessages,
} from '../src/lib/i18n/format.ts';
import { buildMessages, en } from '../src/lib/i18n/loader.ts';
import type { Locale } from '../src/lib/i18n/locales.ts';
import type { LocaleMessages } from '../src/lib/i18n/types.ts';

const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
const rel = (seconds: number, locale = 'en', justNow?: string) => formatRelativeTime(at(seconds), locale, { now: NOW, justNow });

test('relative times in the past', () => {
  assert.equal(rel(-30, 'en', 'just now'), 'just now');
  assert.equal(rel(-30), 'now');
  assert.equal(rel(-5 * 60), '5 minutes ago');
  assert.equal(rel(-2 * 3600 - 59 * 60), '2 hours ago');
  assert.equal(rel(-86_400), 'yesterday');
  assert.equal(rel(-3 * 86_400), '3 days ago');
  assert.equal(rel(-45 * 86_400), '1 month ago', 'months are 30-day steps: never "last month"');
  assert.equal(rel(-400 * 86_400), '1 year ago');
  assert.equal(rel(-2 * 3600, 'fr'), 'il y a 2 heures');
  assert.equal(rel(-2 * 3600, 'de'), 'vor 2 Stunden');
});

test('relative times in the future ("expires in 6 days")', () => {
  assert.equal(rel(6 * 86_400 + 23 * 3600), 'in 6 days');
  assert.equal(rel(86_400 + 60), 'tomorrow');
  assert.equal(rel(3 * 3600), 'in 3 hours');
  assert.equal(rel(6 * 86_400, 'fr'), 'dans 6 jours');
  assert.equal(rel(6 * 86_400, 'pl'), 'za 6 dni');
  assert.equal(rel(6 * 86_400, 'el'), 'σε 6 ημέρες');
});

test('calendar words only when they name the right day (local time)', () => {
  const monday23 = new Date(2026, 11, 7, 23, 0).getTime();
  const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
  const from = (date: Date, locale = 'en') => formatRelativeTime(date, locale, { now: monday23 });
  // 26 hours ahead is Wednesday, not "tomorrow".
  assert.equal(from(local(9, 1)), 'in 1 day');
  assert.equal(from(local(8, 23, 30)), 'tomorrow');
  assert.equal(from(local(8, 1)), 'in 2 hours');
  // 49 hours ahead is Thursday: not "après-demain" / "übermorgen".
  assert.equal(from(local(10, 0), 'fr'), 'dans 2 jours');
  assert.equal(from(local(10, 0), 'de'), 'in 2 Tagen');
  assert.equal(from(local(9, 23, 30), 'fr'), 'après-demain');
  // 47 hours back is Saturday: not "yesterday".
  assert.equal(from(local(5, 23, 30)), '1 day ago');
  assert.equal(from(local(6, 1)), 'yesterday');
  assert.equal(from(local(6, 22)), 'yesterday');
});

test('a time less than a minute ahead is "in 1 minute", never "just now"', () => {
  assert.equal(rel(30, 'en', 'just now'), 'in 1 minute');
  assert.equal(rel(45, 'fr', 'à l’instant'), 'dans 1 minute');
  assert.equal(rel(3, 'en', 'just now'), 'just now', 'a few seconds ahead is clock skew');
});

test('an invalid date gives an empty string, not "NaN"', () => {
  assert.equal(formatRelativeTime('not a date', 'en', { now: NOW }), '');
  assert.equal(formatDate('not a date', 'en'), '');
  assert.equal(formatDate(null, 'en'), '');
});

test('dates use the locale order and month names', () => {
  const d = '2026-03-12T10:00:00Z';
  assert.equal(formatDate(d, 'en'), 'March 12, 2026');
  assert.equal(formatDate(d, 'fr'), '12 mars 2026');
  assert.equal(formatDate(d, 'de'), '12. März 2026');
});

test('numbers use the locale grouping and compact forms', () => {
  assert.equal(formatInteger(12_345, 'en'), '12,345');
  assert.equal(formatInteger(12_345, 'de'), '12.345');
  assert.equal(formatInteger(12_345, 'fr').replace(/\s/g, ' '), '12 345');
  assert.equal(formatCompactNumber(987, 'en'), '987');
  assert.equal(formatCompactNumber(12_345, 'en'), '12.3K');
  assert.equal(formatCompactNumber(1_250_000, 'en'), '1.3M');
  assert.equal(formatCompactNumber(12_345, 'fr').replace(/\s/g, ' '), '12,3 k');
});

test('file sizes use binary steps and the locale unit names', () => {
  assert.equal(formatFileSize(512, 'en'), '512 bytes');
  assert.equal(formatFileSize(1536, 'en'), '1.5 kB');
  assert.equal(formatFileSize(1.5 * 1024 ** 2, 'fr').replace(/\s/g, ' '), '1,5 Mo');
  assert.equal(formatFileSize(1.25 * 1024 ** 3, 'en'), '1.25 GB');
  assert.equal(formatFileSize(-1, 'en'), '0 bytes');
});

test('watch time keeps the two largest units', () => {
  assert.equal(formatWatchTime(45, 'en'), '45s');
  assert.equal(formatWatchTime(200, 'en'), '3m 20s');
  assert.equal(formatWatchTime(2 * 3600 + 5 * 60 + 9, 'en'), '2h 5m');
  assert.equal(formatWatchTime(2 * 3600 + 5 * 60, 'fr'), '2h 5min');
});

test('bound formatters use the interface wording for "just now"', () => {
  const fmt = createFormatters('fr', () => ({ ...en.time, justNow: "à l'instant" }));
  assert.equal(fmt.relativeTime(new Date()), "à l'instant");
  assert.equal(fmt.integer(1000).replace(/\s/g, ' '), '1 000');
});

/* ─── Relative times without browser data (Chromium: Irish, Maltese) ───── */

const timeMessages = async (locale: Locale): Promise<TimeMessages> => {
  if (locale === 'en') return en.time;
  const partial: LocaleMessages = (await import(`../src/lib/i18n/messages/${locale}/index.ts`)).default;
  return buildMessages(locale, partial).time;
};

/** Offsets covering every unit and threshold, both ways (not ±2 calendar days, which Intl may name). */
const OFFSETS = [
  -30, 30, -60, -5 * 60, -59 * 60, -3600, -2 * 3600 - 59 * 60, -23 * 3600, -86_400, -3 * 86_400, -29 * 86_400,
  -45 * 86_400, -364 * 86_400, -365 * 86_400, -800 * 86_400,
  90, 3 * 3600, 86_400 + 60, 6 * 86_400 + 23 * 3600, 45 * 86_400, 400 * 86_400, 800 * 86_400,
];

test('the time messages give the same wording as Intl, unit for unit (en, fr, de, es)', async () => {
  for (const locale of ['en', 'fr', 'de', 'es'] as const) {
    const messages = await timeMessages(locale);
    for (const offset of OFFSETS) {
      assert.equal(
        formatRelativeTimeFromMessages(at(offset), locale, messages, { now: NOW, justNow: messages.justNow }),
        formatRelativeTime(at(offset), locale, { now: NOW, justNow: messages.justNow }),
        `${locale} ${offset}s`,
      );
    }
  }
});

test('the time messages pick the plural form of the language', () => {
  const days = { one: '{count} one', two: '{count} two', few: '{count} few', many: '{count} many', other: '{count} other' };
  const ga = { ...en.time, daysAgo: days, inDays: days };
  assert.equal(formatRelativeTimeFromMessages(at(-3 * 86_400), 'ga', ga, { now: NOW }), '3 few');
  assert.equal(formatRelativeTimeFromMessages(at(-7 * 86_400), 'ga', ga, { now: NOW }), '7 many');
  assert.equal(formatRelativeTimeFromMessages(at(11 * 86_400), 'ga', ga, { now: NOW }), '11 other');
  assert.equal(formatRelativeTimeFromMessages(at(-86_400), 'ga', ga, { now: NOW }), en.time.yesterday);
  assert.equal(formatRelativeTimeFromMessages(at(-30), 'ga', ga, { now: NOW }), en.time.justNow);
});

test('where the browser has no relative-time data, the bound formatters use the time messages', () => {
  const real = Intl.RelativeTimeFormat.supportedLocalesOf;
  // What Chromium answers for Maltese: no data, Intl would fall back to English.
  Intl.RelativeTimeFormat.supportedLocalesOf = (locales, options) =>
    real.call(Intl.RelativeTimeFormat, locales, options).filter((l: string) => !l.startsWith('mt'));
  try {
    assert.equal(hasRelativeTimeData('mt'), false);
    assert.equal(hasRelativeTimeData('fr'), true);
    const mt: TimeMessages = { ...en.time, minutesAgo: { one: '{count} (one)', few: '{count} (few)', other: '{count} (other)' } };
    assert.equal(formatRelativeTime(at(-3 * 60), 'mt', { now: NOW, messages: mt }), '3 (few)');
    assert.equal(formatRelativeTime(at(-3 * 60), 'mt', { now: NOW }), new Intl.RelativeTimeFormat('mt').format(-3, 'minute'),
      'without messages: Intl (English in Chromium)');
    const fmt = createFormatters('mt', () => mt);
    assert.equal(fmt.relativeTime(new Date(Date.now() - 3 * 60_000)), '3 (few)');
    assert.equal(fmt.relativeTime(new Date()), en.time.justNow);
  } finally {
    Intl.RelativeTimeFormat.supportedLocalesOf = real;
  }
});

test('the bound formatters pick plural forms in their locale', () => {
  const forms = { one: '{count} vue', other: '{count} vues' };
  assert.equal(createFormatters('fr').plural(0, forms), '0 vue');
  assert.equal(createFormatters('fr').plural(2, forms), '2 vues');
  assert.equal(createFormatters('en').plural(1200, { one: '{count} view', other: '{count} views' }, '1.2K'), '1.2K views');
});
