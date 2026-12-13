import type { CSSProperties } from 'react';
import { deriveAccent, isCustomAccent, playerAccent, type ThemeName } from '../../lib/accent.js';

/**
 * Accent tokens for one element only, so a colour can be tried inside the page
 * without touching the rest of the app (the root keeps the saved accent until
 * Save). Put it on an element that also carries `data-theme`, so the derived
 * tokens (subtle, strong, focus ring) are computed again from these values.
 */
export function scopedAccentStyle(hex: string, theme: ThemeName): CSSProperties {
  if (!isCustomAccent(hex)) {
    return {
      '--hv-accent': 'var(--hv-accent-default)',
      '--hv-accent-hover': 'var(--hv-accent-hover-default)',
      '--hv-accent-foreground': 'var(--hv-accent-foreground-default)',
      '--hv-accent-text': 'var(--hv-accent-text-default)',
    } as CSSProperties;
  }
  const set = deriveAccent(hex, theme);
  return {
    '--hv-accent': set.accent,
    '--hv-accent-hover': set.accentHover,
    '--hv-accent-foreground': set.foreground,
    '--hv-accent-text': set.text,
  } as CSSProperties;
}

/** The playhead colour the player will draw for this accent. */
export { playerAccent };
