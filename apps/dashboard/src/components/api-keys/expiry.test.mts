import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, MAX_EXPIRY_DATE, expiryDate, expiryStatus, isValidCustomDate, tomorrow } from './expiry.js';

test('expiry presets use local calendar days and handle leap years', () => {
  const now = new Date(2024, 1, 29, 14, 30);
  assert.equal(expiryDate('never', '', now), undefined);
  assert.equal(expiryDate('30', '', now), new Date(2024, 2, 30, 14, 30).toISOString());
  assert.equal(expiryDate('90', '', now), new Date(2024, 4, 29, 14, 30).toISOString());
  assert.equal(expiryDate('year', '', now), new Date(2025, 1, 28, 14, 30).toISOString());
  assert.equal(tomorrow(now), '2024-03-01');
  assert.equal(expiryDate('custom', '2024-03-01', now), new Date(2024, 2, 1).toISOString());
});

test('expired keys leave the active count at the exact expiry timestamp', () => {
  const now = Date.parse('2026-03-01T00:00:00Z');
  const at = (delta: number) => new Date(now + delta).toISOString();
  assert.equal(expiryStatus(null, now), 'never');
  assert.equal(expiryStatus(at(-1), now), 'expired');
  assert.equal(expiryStatus(at(0), now), 'expired');
  assert.equal(expiryStatus(at(1), now), 'soon');
  assert.equal(expiryStatus(at(7 * DAY), now), 'soon');
  assert.equal(expiryStatus(at(7 * DAY + 1), now), 'active');
});

test('custom expiry dates stay within what the database can store', () => {
  const now = new Date(2026, 11, 14, 9, 0);
  assert.equal(isValidCustomDate('2026-12-15', now), true);
  assert.equal(isValidCustomDate(MAX_EXPIRY_DATE, now), true);
  assert.equal(isValidCustomDate('2026-12-14', now), false, 'today is not in the future');
  assert.equal(isValidCustomDate('2038-01-19', now), false, 'past the TIMESTAMP range in some time zones');
  assert.equal(isValidCustomDate('2040-01-01', now), false);
  assert.equal(isValidCustomDate('10000-01-01', now), false, 'five-digit years');
  assert.equal(isValidCustomDate('2027-02-31', now), false, 'not a real day');
  assert.equal(isValidCustomDate('', now), false);
});
