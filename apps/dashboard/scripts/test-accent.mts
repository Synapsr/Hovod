#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-accent.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPalette } from './palette.mjs';

// Vite's `define` in the app; the same values here, read from src/palette.css.
const palette = readPalette();
(globalThis as Record<string, unknown>).__HOVOD_PALETTE__ = palette;

const {
  contrastRatio,
  deriveAccent,
  playerAccent,
  isCustomAccent,
  HOVOD_PLAYER_ACCENT,
  MIN_TEXT_CONTRAST,
  MIN_UI_CONTRAST,
  PLAYER_MENU_BG,
  PLAYER_TRACK_BG,
} = await import('../src/lib/accent.js');

const ACCENTS = {
  'very dark navy': '#0f172a',
  'red preset': '#dc2626',
  'bright red': '#ef152a',
  yellow: '#ffd329',
  green: '#00af58',
  'light pastel': '#fde2e4',
  'pastel blue': '#cfe8ff',
  black: '#000000',
  white: '#ffffff',
  'mid grey': '#777777',
  'pure blue': '#0000ff',
  'deep violet': '#2e1065',
};

const fmt = (n: number) => n.toFixed(2);

for (const theme of ['dark', 'light'] as const) {
  const p = palette[theme];
  const surfaces = { background: p.background, surface: p.surface, 'surface-raised': p.surfaceRaised };

  test(`${theme}: derived accent pairs reach ${MIN_TEXT_CONTRAST}:1 on the palette`, (t) => {
    for (const [name, hex] of Object.entries(ACCENTS)) {
      const set = deriveAccent(hex, theme);
      const onFill = contrastRatio(set.foreground, set.accent);
      const onHover = contrastRatio(set.foreground, set.accentHover);
      const text = Object.entries(surfaces).map(([s, bg]) => [s, contrastRatio(set.text, bg)] as const);
      t.diagnostic(
        `${name} ${hex} → fill ${set.accent} (fg ${fmt(onFill)}:1, hover ${fmt(onHover)}:1), text ${set.text} (` +
          text.map(([s, r]) => `${s} ${fmt(r)}:1`).join(', ') + ')',
      );
      assert.ok(onFill >= MIN_TEXT_CONTRAST, `${name}: foreground on fill ${fmt(onFill)}`);
      assert.ok(onHover >= MIN_TEXT_CONTRAST, `${name}: foreground on hover ${fmt(onHover)}`);
      for (const [s, r] of text) assert.ok(r >= MIN_TEXT_CONTRAST, `${name}: text on ${s} ${fmt(r)}`);
      // The focus ring is the accent text: 3:1 is implied by the 4.5:1 above.
    }
  });
}

test('player accent stays visible on the player chrome', (t) => {
  for (const [name, hex] of Object.entries(ACCENTS)) {
    const accent = playerAccent(hex);
    const menu = contrastRatio(accent, PLAYER_MENU_BG);
    const track = contrastRatio(accent, PLAYER_TRACK_BG);
    t.diagnostic(`${name} ${hex} → ${accent} (menu ${fmt(menu)}:1, track ${fmt(track)}:1)`);
    assert.ok(menu >= MIN_TEXT_CONTRAST, `${name}: active menu item ${fmt(menu)}`);
    assert.ok(track >= MIN_UI_CONTRAST, `${name}: playhead on track ${fmt(track)}`);
  }
});

test('the palette default accent is used without an override and passes too', () => {
  assert.equal(playerAccent(null), HOVOD_PLAYER_ACCENT);
  assert.equal(playerAccent('#4f46e5'), HOVOD_PLAYER_ACCENT);
  assert.equal(isCustomAccent('#4F46E5'), false);
  assert.equal(isCustomAccent('#12345'), false);
  assert.ok(contrastRatio(HOVOD_PLAYER_ACCENT, PLAYER_MENU_BG) >= MIN_TEXT_CONTRAST);
  assert.ok(contrastRatio(HOVOD_PLAYER_ACCENT, PLAYER_TRACK_BG) >= MIN_UI_CONTRAST);
});

test('derivation keeps the organization hue', () => {
  // Red stays red (r dominant), green stays green, blue stays blue.
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (const theme of ['dark', 'light'] as const) {
    const [r1, g1, b1] = channels(deriveAccent('#dc2626', theme).accent);
    assert.ok(r1 > g1 && r1 > b1, `${theme}: red keeps its hue`);
    const [r2, g2, b2] = channels(deriveAccent('#00af58', theme).accent);
    assert.ok(g2 > r2 && g2 > b2, `${theme}: green keeps its hue`);
    const [r3, g3, b3] = channels(deriveAccent('#0000ff', theme).accent);
    assert.ok(b3 > r3 && b3 > g3, `${theme}: blue keeps its hue`);
  }
});
