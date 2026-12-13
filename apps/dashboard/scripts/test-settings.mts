#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-settings.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPalette } from './palette.mjs';

// Vite's `define` in the app; the same values here, read from src/palette.css.
(globalThis as Record<string, unknown>).__HOVOD_PALETTE__ = readPalette();

const {
  resolveSettingsTab,
  normalizeHexInput,
  HEX_RE,
  logoProblem,
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  canManageOrg,
  passwordProblems,
} = await import('../src/components/settings/rules.js');
const { scopedAccentStyle } = await import('../src/components/settings/accent-preview.js');
const { deriveAccent, DEFAULT_ORG_ACCENT } = await import('../src/lib/accent.js');

test('the tab comes from ?tab=, Billing only on Hovod Cloud, Branding otherwise', () => {
  assert.equal(resolveSettingsTab(null, false), 'branding');
  assert.equal(resolveSettingsTab('organization', false), 'organization');
  assert.equal(resolveSettingsTab('account', true), 'account');
  assert.equal(resolveSettingsTab('billing', true), 'billing');
  assert.equal(resolveSettingsTab('billing', false), 'branding', 'a self-hosted install has no billing tab');
  for (const raw of ['', 'Billing', 'api-keys', 'constructor', '__proto__']) {
    assert.equal(resolveSettingsTab(raw, true), 'branding', raw);
  }
});

test('the hex field keeps partial input, adds the #, refuses anything else', () => {
  assert.equal(normalizeHexInput('#'), '#');
  assert.equal(normalizeHexInput('#2f5'), '#2f5');
  assert.equal(normalizeHexInput('2F5CFF'), '#2F5CFF');
  assert.equal(normalizeHexInput(' #db2777 '), '#db2777');
  for (const bad of ['#12345g', '#1234567', 'red', '##12', 'rgb(0,0,0)']) assert.equal(normalizeHexInput(bad), null, bad);
  assert.ok(HEX_RE.test('#0891b2'));
  assert.ok(!HEX_RE.test('#0891b'));
});

test('the logo picker takes PNG, JPEG and WebP up to 5 MiB, never SVG', () => {
  assert.deepEqual([...LOGO_TYPES], ['image/png', 'image/jpeg', 'image/webp']);
  assert.equal(LOGO_MAX_BYTES, 5_242_880, 'same limit as the API');
  assert.equal(logoProblem({ type: 'image/png', size: 1024 }), null);
  assert.equal(logoProblem({ type: 'image/webp', size: LOGO_MAX_BYTES }), null);
  assert.equal(logoProblem({ type: 'image/jpeg', size: LOGO_MAX_BYTES + 1 }), 'size');
  for (const type of ['image/svg+xml', 'image/gif', 'text/html', '']) assert.equal(logoProblem({ type, size: 10 }), 'type', type);
});

test('only owners and admins rename the organization', () => {
  assert.equal(canManageOrg('owner'), true);
  assert.equal(canManageOrg('admin'), true);
  assert.equal(canManageOrg('member'), false);
  assert.equal(canManageOrg(undefined), false);
});

test('a new password follows the API bounds and must be confirmed', () => {
  assert.deepEqual(passwordProblems('longenough', 'longenough'), {});
  assert.deepEqual(passwordProblems('short', 'short'), { next: 'short' });
  assert.deepEqual(passwordProblems('x'.repeat(129), 'x'.repeat(129)), { next: 'long' });
  assert.deepEqual(passwordProblems('x'.repeat(128), 'x'.repeat(128)), {});
  assert.deepEqual(passwordProblems('longenough', 'longenougH'), { confirm: 'mismatch' });
});

test('the preview carries its own accent tokens, so the app keeps the saved one', () => {
  for (const theme of ['dark', 'light'] as const) {
    const custom = scopedAccentStyle('#db2777', theme) as Record<string, string>;
    const set = deriveAccent('#db2777', theme);
    assert.deepEqual(custom, {
      '--hv-accent': set.accent,
      '--hv-accent-hover': set.accentHover,
      '--hv-accent-foreground': set.foreground,
      '--hv-accent-text': set.text,
    });
    // The stored default stands for the palette's own accent, even inside an org that saved a custom one.
    const fallback = scopedAccentStyle(DEFAULT_ORG_ACCENT, theme) as Record<string, string>;
    assert.equal(fallback['--hv-accent'], 'var(--hv-accent-default)');
    assert.equal(fallback['--hv-accent-text'], 'var(--hv-accent-text-default)');
  }
});
