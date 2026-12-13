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
  formatWatchTime,
} from '../src/lib/i18n/format.ts';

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
  const fmt = createFormatters('fr', () => "à l'instant");
  assert.equal(fmt.relativeTime(new Date()), "à l'instant");
  assert.equal(fmt.integer(1000).replace(/\s/g, ' '), '1 000');
});
