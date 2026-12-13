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
  assert.equal(rel(-45 * 86_400), 'last month');
  assert.equal(rel(-400 * 86_400), 'last year');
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
