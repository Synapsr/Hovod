/**
 * Organization accent. The API stores a hex colour per organization; its
 * default ('#4f46e5', the value every organization starts with) means "no
 * override": the dashboard then uses the palette's own accent. Any other value
 * is turned here into a set of accent colours per theme, each pair measuring at
 * least 4.5:1 against the palette (src/palette.css), and written to the root
 * for src/theme.css ("Organization accent").
 *
 * Dependency-free so the embed entry can use it. The palette values come from
 * src/palette.css through Vite's `define` (see vite.config.ts).
 */

export type ThemeName = 'dark' | 'light';

/** The stored default: an organization that never picked a colour. */
export const DEFAULT_ORG_ACCENT = '#4f46e5';

/** Hovod's own brand accent (default swatch in Settings, fills carrying white text). */
export const HOVOD_DEFAULT_ACCENT = __HOVOD_PALETTE__.dark.accent;

/**
 * Hovod's own accent where it is drawn over footage (playhead, chapter marks,
 * active menu items): the palette's dark accent-text colour, which stays
 * readable on the player's near-black menus and tracks.
 */
export const HOVOD_PLAYER_ACCENT = __HOVOD_PALETTE__.dark.accentText;

/** Minimum contrast for accent text and for text on an accent fill. */
export const MIN_TEXT_CONTRAST = 4.5;
/** Minimum contrast for the playhead against the unplayed track. */
export const MIN_UI_CONTRAST = 3;

/**
 * The player's own chrome, the same in both themes: the quality menu
 * (zinc-900) and the unplayed track (white at 20 % over black).
 */
export const PLAYER_MENU_BG = '#18181b';
export const PLAYER_TRACK_BG = '#333333';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** True when the organization picked its own colour. */
export function isCustomAccent(hex: string | null | undefined): hex is string {
  return !!hex && HEX_RE.test(hex) && hex.toLowerCase() !== DEFAULT_ORG_ACCENT;
}

/* ─── Colour math (sRGB ↔ OKLCH, WCAG contrast) ───────────── */

type Rgb = [number, number, number];
interface Lch { l: number; c: number; h: number }

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function hexToLinear(hex: string): Rgb {
  return [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;
}

function linearToHex(rgb: Rgb): string {
  return `#${rgb
    .map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(v))) * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

function linearToOklch([r, g, b]: Rgb): Lch {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function oklchToLinear({ l: L, c, h }: Lch): Rgb {
  const A = c * Math.cos(h);
  const B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** sRGB hex for an OKLCH colour, lowering chroma (never lightness or hue) until it fits. */
function oklchToHex(lch: Lch): string {
  let rgb = oklchToLinear(lch);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = lch.c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ ...lch, c: mid }))) lo = mid;
      else hi = mid;
    }
    rgb = oklchToLinear({ ...lch, c: lo });
  }
  return linearToHex(rgb);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on `hex`. */
export function readableOn(hex: string): string {
  return contrastRatio(hex, '#000000') >= contrastRatio(hex, '#ffffff') ? '#000000' : '#ffffff';
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Move the lightness of `lch` by `step` until `ok` accepts the colour (or the
 * lightness runs out), and return that colour with its lightness.
 */
function settle(lch: Lch, step: number, ok: (hex: string) => boolean): { hex: string; l: number } {
  let l = lch.l;
  let hex = oklchToHex(lch);
  while (!ok(hex) && l > 0 && l < 1) {
    l = clamp(l + step, 0, 1);
    hex = oklchToHex({ ...lch, l });
  }
  return { hex, l };
}

/* ─── Derived accents ─────────────────────────────────────── */

export interface AccentSet {
  /** Solid fill (buttons, progress, selection). */
  accent: string;
  accentHover: string;
  /** Text on the fill. */
  foreground: string;
  /** Accent text, links and the focus ring on the theme's surfaces. */
  text: string;
}

function surfacesOf(theme: ThemeName): string[] {
  const p = __HOVOD_PALETTE__[theme];
  return [p.background, p.surface, p.surfaceRaised];
}

const readsOn = (hex: string, backgrounds: string[], min = MIN_TEXT_CONTRAST) =>
  backgrounds.every((bg) => contrastRatio(hex, bg) >= min);

/**
 * The accent colours for `theme`, derived from the organization colour: same
 * hue, chroma capped, lightness bounded per theme and then pushed further
 * until the fill carries its foreground and the text reads on every surface.
 *   dark  → a bright fill with a deep tinted foreground; the text is the fill
 *   light → a deep fill with a near-white foreground and a deep text
 */
export function deriveAccent(hex: string, theme: ThemeName): AccentSet {
  const base = linearToOklch(hexToLinear(hex));
  const surfaces = surfacesOf(theme);

  if (theme === 'dark') {
    const foreground = oklchToHex({ l: 0.22, c: Math.min(base.c, 0.05), h: base.h });
    const fill = settle({ l: clamp(base.l, 0.72, 0.9), c: Math.min(base.c, 0.2), h: base.h }, 0.01, (c) =>
      readsOn(c, [foreground, ...surfaces]),
    );
    const accentHover = oklchToHex({ l: Math.max(fill.l, clamp(fill.l + 0.06, 0.78, 0.95)), c: Math.min(base.c, 0.2), h: base.h });
    return { accent: fill.hex, accentHover, foreground, text: fill.hex };
  }

  const foreground = oklchToHex({ l: 0.985, c: Math.min(base.c, 0.02), h: base.h });
  const fill = settle({ l: clamp(base.l, 0.38, 0.5), c: Math.min(base.c, 0.16), h: base.h }, -0.01, (c) =>
    readsOn(c, [foreground]),
  );
  const accentHover = oklchToHex({ l: Math.min(fill.l, clamp(fill.l - 0.06, 0.3, 0.44)), c: Math.min(base.c, 0.16), h: base.h });
  const text = settle({ l: clamp(base.l, 0.36, 0.46), c: Math.min(base.c, 0.14), h: base.h }, -0.01, (c) =>
    readsOn(c, surfaces),
  ).hex;
  return { accent: fill.hex, accentHover, foreground, text };
}

/**
 * Accent for the player, drawn over its own dark chrome in either theme: the
 * dark-theme fill, brightened further if needed so the playhead stands out
 * from the track and the active menu item reads on the menu.
 */
export function playerAccent(hex: string | null | undefined): string {
  if (!isCustomAccent(hex)) return HOVOD_PLAYER_ACCENT;
  const { accent } = deriveAccent(hex, 'dark');
  const base = linearToOklch(hexToLinear(accent));
  return settle(base, 0.01, (c) =>
    contrastRatio(c, PLAYER_MENU_BG) >= MIN_TEXT_CONTRAST && contrastRatio(c, PLAYER_TRACK_BG) >= MIN_UI_CONTRAST,
  ).hex;
}

const ACCENT_PROPS = ['accent', 'accent-hover', 'accent-foreground', 'accent-text'] as const;

/**
 * Apply (or clear) the organization accent on `el` (the document root by
 * default). Notifies listeners so components drawing with resolved colours
 * (charts) can re-read them.
 */
export function applyAccentColor(hex: string | null | undefined, el: HTMLElement = document.documentElement) {
  for (const theme of ['dark', 'light'] as const) {
    if (isCustomAccent(hex)) {
      const set = deriveAccent(hex, theme);
      const values = [set.accent, set.accentHover, set.foreground, set.text];
      ACCENT_PROPS.forEach((prop, i) => el.style.setProperty(`--org-${theme}-${prop}`, values[i]));
    } else {
      ACCENT_PROPS.forEach((prop) => el.style.removeProperty(`--org-${theme}-${prop}`));
    }
  }
  if (isCustomAccent(hex)) el.setAttribute('data-accent', 'custom');
  else el.removeAttribute('data-accent');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ACCENT_CHANGE_EVENT));
}

export const ACCENT_CHANGE_EVENT = 'hovod:accent-change';
