import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, expiryDate, expiryStatus, tomorrow } from './expiry.js';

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
