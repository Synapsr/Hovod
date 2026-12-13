/**
 * Organization accent. The API stores a hex colour per organization; its
 * default ('#4f46e5', the value every organization starts with) means "no
 * override": the dashboard then uses the Hovod charter accent. Any other value
 * is written once to `--org-accent` and every accent token is derived from it
 * in CSS (src/theme.css, "Organization accent").
 *
 * Dependency-free so the embed entry can use it.
 */

/** The stored default: an organization that never picked a colour. */
export const DEFAULT_ORG_ACCENT = '#4f46e5';

/** Hovod's own accent where it is drawn over footage (playhead, chapter marks). */
export const HOVOD_PLAYER_ACCENT = '#45efda';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** True when the organization picked its own colour. */
export function isCustomAccent(hex: string | null | undefined): hex is string {
  return !!hex && HEX_RE.test(hex) && hex.toLowerCase() !== DEFAULT_ORG_ACCENT;
}

/** Accent for the player, which sits over footage in either theme. */
export function playerAccent(hex: string | null | undefined): string {
  return isCustomAccent(hex) ? hex : HOVOD_PLAYER_ACCENT;
}

function relativeLuminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Black or white, whichever reads better on `hex` (fallback for browsers without relative colours). */
export function readableOn(hex: string): string {
  const l = relativeLuminance(hex);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#ffffff';
}

/**
 * Apply (or clear) the organization accent on `el` (the document root by
 * default). Notifies listeners so components drawing with resolved colours
 * (charts) can re-read them.
 */
export function applyAccentColor(hex: string | null | undefined, el: HTMLElement = document.documentElement) {
  if (isCustomAccent(hex)) {
    el.style.setProperty('--org-accent', hex);
    el.style.setProperty('--org-accent-on', readableOn(hex));
    el.setAttribute('data-accent', 'custom');
  } else {
    el.style.removeProperty('--org-accent');
    el.style.removeProperty('--org-accent-on');
    el.removeAttribute('data-accent');
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ACCENT_CHANGE_EVENT));
}

export const ACCENT_CHANGE_EVENT = 'hovod:accent-change';
