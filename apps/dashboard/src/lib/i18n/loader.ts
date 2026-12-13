import { en } from './messages/en/index.js';
import { DEFAULT_LOCALE, type Locale } from './locales.js';
import type { LocaleMessages, Namespace, Translations } from './types.js';

/** A locale module behind a dynamic import (one chunk per locale). */
export type LocaleModuleLoader = () => Promise<{ default: LocaleMessages }>;

/** Called when a key is read that the locale does not translate. */
export type FallbackHandler = (locale: Locale, key: string) => void;

function translated(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * The full message tree for `locale`: its own strings, English for every key it
 * lacks (or leaves empty). With `onFallback`, each English fallback is a getter
 * that reports the key when it is read — the dev build uses it to warn.
 */
export function buildMessages(locale: Locale, partial: LocaleMessages | null, onFallback?: FallbackHandler): Translations {
  if (locale === DEFAULT_LOCALE) return en;
  const out = {} as Record<string, Record<string, string>>;
  for (const ns of Object.keys(en) as Namespace[]) {
    const source = en[ns] as Record<string, string>;
    const own = (partial?.[ns] ?? {}) as Record<string, unknown>;
    const target: Record<string, string> = {};
    for (const key of Object.keys(source)) {
      const value = own[key];
      if (translated(value)) {
        target[key] = value;
      } else if (onFallback) {
        const fallback = source[key]!;
        const id = `${ns}.${key}`;
        Object.defineProperty(target, key, {
          enumerable: true,
          get() {
            onFallback(locale, id);
            return fallback;
          },
        });
      } else {
        target[key] = source[key]!;
      }
    }
    out[ns] = target;
  }
  return out as unknown as Translations;
}

/** `namespace.key` of every English key the locale does not translate. */
export function missingKeys(partial: LocaleMessages): string[] {
  const missing: string[] = [];
  for (const ns of Object.keys(en) as Namespace[]) {
    const own = (partial[ns] ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(en[ns])) {
      if (!translated(own[key])) missing.push(`${ns}.${key}`);
    }
  }
  return missing;
}

/** Keys the locale translates with the exact English text (often a copy-paste left behind). */
export function sameAsEnglishKeys(partial: LocaleMessages): string[] {
  const same: string[] = [];
  for (const ns of Object.keys(en) as Namespace[]) {
    const own = (partial[ns] ?? {}) as Record<string, unknown>;
    const source = en[ns] as Record<string, string>;
    for (const key of Object.keys(source)) {
      if (translated(own[key]) && own[key] === source[key]) same.push(`${ns}.${key}`);
    }
  }
  return same;
}

/** Keys a locale defines that English does not have (renamed or removed keys). */
export function unknownKeys(partial: LocaleMessages): string[] {
  const unknown: string[] = [];
  for (const [ns, values] of Object.entries(partial)) {
    const source = (en as Record<string, Record<string, string>>)[ns];
    for (const key of Object.keys(values ?? {})) {
      if (!source || !(key in source)) unknown.push(`${ns}.${key}`);
    }
  }
  return unknown;
}

/** Locale code from a module path such as `./messages/fr/index.ts`. */
export function localeFromModulePath(path: string): string | null {
  return /\/messages\/([a-z]{2,3})\/index\.[jt]s$/.exec(path)?.[1] ?? null;
}

/**
 * Loads locales on demand and remembers them. English is bundled (it is the
 * fallback of every other locale); each other locale is one lazy chunk.
 */
export function createLocaleLoader(modules: Record<string, LocaleModuleLoader>, onFallback?: FallbackHandler) {
  const byLocale = new Map<string, LocaleModuleLoader>();
  for (const [path, load] of Object.entries(modules)) {
    const code = localeFromModulePath(path);
    if (code) byLocale.set(code, load);
  }
  const cache = new Map<Locale, Promise<Translations>>();

  return function load(locale: Locale): Promise<Translations> {
    if (locale === DEFAULT_LOCALE) return Promise.resolve(en);
    const cached = cache.get(locale);
    if (cached) return cached;
    const loadModule = byLocale.get(locale);
    // A locale without a module yet is English through and through.
    const promise = (loadModule ? loadModule().then((m) => m.default) : Promise.resolve({}))
      .then((partial) => buildMessages(locale, partial, onFallback));
    // A failed chunk (offline, a deploy replaced it) may be retried later.
    promise.catch(() => cache.delete(locale));
    cache.set(locale, promise);
    return promise;
  };
}

export { en };
