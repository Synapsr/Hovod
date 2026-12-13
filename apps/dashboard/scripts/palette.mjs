/**
 * Read the colours the build needs from src/palette.css (the single place the
 * palette lives). Used by vite.config.ts and by the accent tests.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PALETTE_FILE = fileURLToPath(new URL('../src/palette.css', import.meta.url));

const NEEDED = {
  background: '--hv-background',
  surface: '--hv-surface',
  surfaceRaised: '--hv-surface-raised',
  accent: '--hv-accent-default',
  accentText: '--hv-accent-text-default',
  logoTile: '--hv-logo-tile',
  logoMark: '--hv-logo-mark',
};

function themeBlock(css, theme) {
  const match = new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`palette.css: missing the [data-theme="${theme}"] block`);
  return match[1];
}

/** `{ dark, light }`, each `{ background, surface, surfaceRaised, accent, accentText, logoTile, logoMark }` as #rrggbb. */
export function readPalette(file = PALETTE_FILE) {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const palette = {};
  for (const theme of ['dark', 'light']) {
    const block = themeBlock(css, theme);
    palette[theme] = {};
    for (const [key, prop] of Object.entries(NEEDED)) {
      const value = new RegExp(`${prop}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(block)?.[1];
      if (!value) throw new Error(`palette.css: ${prop} in the ${theme} block must be a #rrggbb colour`);
      palette[theme][key] = value.toLowerCase();
    }
  }
  return palette;
}
