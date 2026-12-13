import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createLocaleLoader, en } from './loader.js';
import { createFormatters, type Formatters } from './format.js';
import { DEFAULT_LOCALE, LOCALE_INFO, detectLocale, isLocale, textDirection, type Locale } from './locales.js';
import { createLocaleRuntime, type LocaleChangeResult } from './switcher.js';
import type { LocaleMessages, Translations } from './types.js';

const STORAGE_KEY = 'hovod-locale';

/* One chunk per locale, fetched when it becomes the active one. English is
   bundled: it is the first-visit default and every other locale's fallback. */
const modules = import.meta.glob<{ default: LocaleMessages }>(['./messages/*/index.ts', '!./messages/en/index.ts']);

const warned = new Set<string>();
const loadMessages = createLocaleLoader(
  modules,
  import.meta.env.DEV
    ? (locale, key) => {
        const id = `${locale}:${key}`;
        if (warned.has(id)) return;
        warned.add(id);
        console.warn(`[i18n] "${key}" has no ${locale} translation yet; showing English.`);
      }
    : undefined,
);

function readStoredLocale(): Locale | null {
  // localStorage throws in sandboxed (opaque-origin) iframes: the embed must not crash there.
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

function storeLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
}

/** The browser's saved choice, else its preferred languages, else English. */
function initialLocale(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  return readStoredLocale() ?? detectLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

function applyToDocument(locale: Locale) {
  const root = document.documentElement;
  root.lang = locale;
  root.dir = textDirection(locale);
}

/* Start fetching the first locale while React boots, not after the first render. */
const firstLocale = initialLocale();
const firstLoad = loadMessages(firstLocale);

export interface SetLocaleOptions {
  /** Remember the choice in this browser (default true). */
  remember?: boolean;
}

export interface I18nContextValue {
  t: Translations;
  locale: Locale;
  /**
   * Switches once the locale's messages are loaded. The last choice wins, and it
   * is remembered only once shown. Never rejects: a failed load leaves the
   * current language on screen and resolves with `failed`.
   */
  setLocale: (locale: Locale, options?: SetLocaleOptions) => Promise<LocaleChangeResult>;
  /** Dates, relative times, numbers, sizes, durations and plural forms in the active locale. */
  fmt: Formatters;
}

/**
 * The app reads it through `useT()` under `I18nProvider`; a test can provide a
 * value of its own to render a component in a given language.
 */
export const I18nContext = createContext<I18nContextValue>({
  t: en,
  locale: DEFAULT_LOCALE,
  setLocale: async (locale) => ({ status: 'superseded', locale }),
  fmt: createFormatters(DEFAULT_LOCALE, () => en.time),
});

const visuallyHidden: React.CSSProperties = {
  position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
  overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ locale: Locale; t: Translations | null }>(() => ({
    locale: firstLocale,
    t: firstLocale === DEFAULT_LOCALE ? en : null,
  }));
  const [announcement, setAnnouncement] = useState('');

  /* Choices made while a chunk loads: only the last one is shown, then remembered. */
  const runtime = useMemo(() => createLocaleRuntime<Translations>({
    load: loadMessages,
    initial: firstLocale,
    render: (locale, t) => setState((s) => (s.locale === locale && s.t === t ? s : { locale, t })),
    // Announced in the new language.
    announce: (locale, t) => setAnnouncement(t.language.changed.replace('{language}', LOCALE_INFO[locale].native)),
    store: storeLocale,
  }), []);

  // First visit in another language: wait for its chunk instead of flashing English.
  useEffect(() => {
    if (state.t) return;
    let alive = true;
    firstLoad
      .then((t) => { if (alive) setState((s) => (s.t ? s : { locale: firstLocale, t })); })
      .catch((err) => {
        console.error(`[i18n] Could not load ${firstLocale}; using English.`, err);
        if (!alive) return;
        runtime.shown(DEFAULT_LOCALE);
        setState((s) => (s.t ? s : { locale: DEFAULT_LOCALE, t: en }));
      });
    return () => { alive = false; };
  }, [state.t, runtime]);

  useEffect(() => {
    applyToDocument(state.locale);
  }, [state.locale]);

  const setLocale = useCallback(async (locale: Locale, options?: SetLocaleOptions) => {
    const result = await runtime.setLocale(locale, options);
    if (result.status === 'failed') console.error(`[i18n] Could not load ${locale}; keeping ${runtime.locale}.`, result.error);
    return result;
  }, [runtime]);

  const value = useMemo<I18nContextValue | null>(() => (state.t
    ? { t: state.t, locale: state.locale, setLocale, fmt: createFormatters(state.locale, () => state.t!.time) }
    : null), [state, setLocale]);

  if (!value) return null;

  return (
    <I18nContext.Provider value={value}>
      {children}
      {/* Announces a language change to screen readers, in the new language. */}
      <div role="status" aria-live="polite" style={visuallyHidden}>{announcement}</div>
    </I18nContext.Provider>
  );
}

export function useT() {
  return useContext(I18nContext);
}
