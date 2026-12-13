import { useEffect, useSyncExternalStore } from 'react';

/**
 * Appearance of the dashboard: a per-browser preference (System / Light / Dark,
 * dark on first visit) applied as `data-theme` on <html>. The same key and logic
 * run before the first paint in src/theme-init.js; keep both in sync.
 *
 * Public pages (watch) follow the organization's theme instead: they force a
 * theme with `useForcedTheme` while mounted.
 */

export type ThemePreference = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];

const STORAGE_KEY = 'hovod_theme';
const DEFAULT_PREFERENCE: ThemePreference = 'dark';
/** Browser UI colour per theme: the palette's page background (src/palette.css). */
const THEME_COLOR: Record<Theme, string> = {
  dark: __HOVOD_PALETTE__.dark.background,
  light: __HOVOD_PALETTE__.light.background,
};

const listeners = new Set<() => void>();
let preference: ThemePreference = readPreference();
let forced: Theme | null = null;
let systemQuery: MediaQueryList | null = null;

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'system' || saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage blocked: keep the default */
  }
  return DEFAULT_PREFERENCE;
}

function systemTheme(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function resolve(pref: ThemePreference): Theme {
  return pref === 'system' ? systemTheme() : pref;
}

/** The theme currently shown on <html>. */
export function currentTheme(): Theme {
  return forced ?? resolve(preference);
}

function apply() {
  const theme = currentTheme();
  const root = document.documentElement;
  if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
  listeners.forEach((l) => l());
}

function onSystemChange() {
  if (preference === 'system') apply();
}

/** Start following the OS setting (for the System preference). Call once at boot. */
export function initTheme() {
  if (systemQuery || typeof window === 'undefined' || !window.matchMedia) {
    apply();
    return;
  }
  systemQuery = window.matchMedia('(prefers-color-scheme: light)');
  systemQuery.addEventListener('change', onSystemChange);
  // Another tab changed the preference.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      preference = readPreference();
      apply();
    }
  });
  apply();
}

export function setThemePreference(pref: ThemePreference) {
  preference = pref;
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved preference and the theme it resolves to; re-renders on change. */
export function useThemePreference(): { preference: ThemePreference; theme: Theme } {
  const pref = useSyncExternalStore(subscribe, () => preference);
  const theme = useSyncExternalStore(subscribe, currentTheme);
  return { preference: pref, theme };
}

/** The theme currently applied to <html>; re-renders on change. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}

/**
 * Force a theme on <html> while the calling component is mounted (public pages
 * follow the organization's setting). `null` leaves the preference in charge.
 */
export function useForcedTheme(theme: Theme | null) {
  useEffect(() => {
    if (!theme) return;
    forced = theme;
    apply();
    return () => {
      forced = null;
      apply();
    };
  }, [theme]);
}
