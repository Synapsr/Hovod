import { en } from './messages/en/index.js';
import { RELATIVE_TIME_KEYS } from './format.js';
import { DEFAULT_LOCALE, type Locale } from './locales.js';
import { PLURAL_CATEGORIES, isPluralForms, markFormsLanguage, pluralFormProblems, type PluralForms } from './plural.js';
import type { LocaleMessages, Namespace, Translations } from './types.js';

/** A locale module behind a dynamic import (one chunk per locale). */
export type LocaleModuleLoader = () => Promise<{ default: LocaleMessages }>;

/** Called when a key is read that the locale does not translate. */
export type FallbackHandler = (locale: Locale, key: string) => void;

/** One message: text, or the plural forms of a count-dependent message. */
type Message = string | PluralForms;

type Tree = Record<string, Record<string, Message>>;

/**
 * Whether a locale's value can be shown in place of the English `source`: text
 * for text, plural forms (with an `other` form) for plural forms. Anything
 * else, empty included, falls back to English.
 */
function translated(value: unknown, source: Message): value is Message {
  if (typeof source === 'string') return typeof value === 'string' && value.length > 0;
  return isPluralForms(value) && value.other.length > 0;
}

/**
 * An English message shown in place of a missing translation. Its plural
 * forms keep English rules: English has no form for the `few` of Polish or
 * the `one` Lithuanian uses for 21, and "0 video" would read wrong in a
 * language that gives 0 the singular.
 */
function englishFallback(message: Message): Message {
  if (typeof message !== 'string') markFormsLanguage(message, DEFAULT_LOCALE);
  return message;
}

function sameMessage(a: Message, b: Message): boolean {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return PLURAL_CATEGORIES.every((c) => a[c] === b[c]);
}

/**
 * The full message tree for `locale`: its own strings, English for every key it
 * lacks (or leaves empty). With `onFallback`, each English fallback is a getter
 * that reports the key when it is read — the dev build uses it to warn.
 */
export function buildMessages(locale: Locale, partial: LocaleMessages | null, onFallback?: FallbackHandler): Translations {
  if (locale === DEFAULT_LOCALE) return en;
  const out = {} as Tree;
  for (const ns of Object.keys(en) as Namespace[]) {
    const source = (en as Tree)[ns]!;
    const own = (partial?.[ns] ?? {}) as Record<string, unknown>;
    const target: Record<string, Message> = {};
    for (const key of Object.keys(source)) {
      const value = own[key];
      if (translated(value, source[key]!)) {
        target[key] = value;
      } else if (onFallback) {
        const fallback = englishFallback(source[key]!);
        const id = `${ns}.${key}`;
        Object.defineProperty(target, key, {
          enumerable: true,
          get() {
            onFallback(locale, id);
            return fallback;
          },
        });
      } else {
        target[key] = englishFallback(source[key]!);
      }
    }
    out[ns] = target;
  }
  return out as unknown as Translations;
}

/**
 * The locales that must translate the relative-time messages of `time`
 * (`RELATIVE_TIME_KEYS`): Irish and Maltese, whose relative times Chromium
 * cannot word itself, and the complete reference languages. Elsewhere the
 * browser words them, so these keys are optional (and still checked when a
 * locale supplies them). `time.justNow` is required everywhere.
 */
export const RELATIVE_TIME_LOCALES: readonly Locale[] = ['en', 'fr', 'de', 'es', 'ga', 'mt'];

/** Whether `locale` must translate `id` (`namespace.key`) to be complete. */
export function isRequiredKey(locale: Locale, id: string): boolean {
  if (RELATIVE_TIME_LOCALES.includes(locale)) return true;
  const [ns, key] = id.split('.');
  return !(ns === 'time' && (RELATIVE_TIME_KEYS as readonly string[]).includes(key!));
}

/** `namespace.key` of every English key `locale` must translate to be complete. */
export function requiredKeys(locale: Locale): string[] {
  return Object.entries(en as Tree)
    .flatMap(([ns, values]) => Object.keys(values).map((key) => `${ns}.${key}`))
    .filter((id) => isRequiredKey(locale, id));
}

/**
 * `namespace.key` of every English key the locale does not translate. With
 * `locale`, only the keys that locale must translate (`requiredKeys`).
 */
export function missingKeys(partial: LocaleMessages, locale?: Locale): string[] {
  const missing: string[] = [];
  for (const ns of Object.keys(en) as Namespace[]) {
    const own = (partial[ns] ?? {}) as Record<string, unknown>;
    const source = (en as Tree)[ns]!;
    for (const key of Object.keys(source)) {
      const id = `${ns}.${key}`;
      if (locale && !isRequiredKey(locale, id)) continue;
      if (!translated(own[key], source[key]!)) missing.push(id);
    }
  }
  return missing;
}

/** Keys the locale translates with the exact English text (often a copy-paste left behind). */
export function sameAsEnglishKeys(partial: LocaleMessages): string[] {
  const same: string[] = [];
  for (const ns of Object.keys(en) as Namespace[]) {
    const own = (partial[ns] ?? {}) as Record<string, unknown>;
    const source = (en as Tree)[ns]!;
    for (const key of Object.keys(source)) {
      const value = own[key];
      if (translated(value, source[key]!) && sameMessage(value, source[key]!)) same.push(`${ns}.${key}`);
    }
  }
  return same;
}

/** Keys a locale defines that English does not have (renamed or removed keys). */
export function unknownKeys(partial: LocaleMessages): string[] {
  const unknown: string[] = [];
  for (const [ns, values] of Object.entries(partial)) {
    const source = (en as Tree)[ns];
    for (const key of Object.keys(values ?? {})) {
      if (!source || !(key in source)) unknown.push(`${ns}.${key}`);
    }
  }
  return unknown;
}

/**
 * Count-dependent entries of `locale` that would read wrong, as
 * `namespace.key: problem`: a form its language needs is missing, a category
 * does not exist, a form has no `{count}`, or the entry is text where English
 * has plural forms (or the reverse). Pass `en` itself to check English.
 */
export function pluralProblems(locale: Locale, partial: LocaleMessages): string[] {
  const problems: string[] = [];
  for (const [ns, values] of Object.entries(partial)) {
    const source = (en as Tree)[ns];
    if (!source) continue;
    for (const [key, value] of Object.entries(values ?? {})) {
      const english = source[key];
      if (english === undefined || value === undefined) continue;
      const id = `${ns}.${key}`;
      if (typeof english === 'string') {
        if (typeof value !== 'string') problems.push(`${id}: English is a plain text, not plural forms`);
      } else if (typeof value !== 'object' || value === null) {
        problems.push(`${id}: needs plural forms ({ one: …, other: … }), not a plain text`);
      } else {
        for (const problem of pluralFormProblems(locale, value)) problems.push(`${id}: ${problem}`);
      }
    }
  }
  return problems;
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
