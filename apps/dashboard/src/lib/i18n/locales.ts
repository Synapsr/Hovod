/**
 * The interface languages, shared by the dashboard, the auth screens and the
 * public watch and embed pages. Same 25 languages as hovod.dev.
 *
 * Keep in sync with `APP_LOCALES` in packages/db/src/constants.ts (the API
 * validates the account preference against it; a dashboard test compares both).
 */
export const LOCALES = [
  'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu',
  'it', 'lt', 'lv', 'mt', 'nb', 'nl', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv',
] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export interface LocaleInfo {
  /** The language's name in that language (what a speaker looks for). */
  native: string;
  /** English name, so "German" also finds Deutsch. */
  english: string;
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  bg: { native: 'Български', english: 'Bulgarian' },
  cs: { native: 'Čeština', english: 'Czech' },
  da: { native: 'Dansk', english: 'Danish' },
  de: { native: 'Deutsch', english: 'German' },
  el: { native: 'Ελληνικά', english: 'Greek' },
  en: { native: 'English', english: 'English' },
  es: { native: 'Español', english: 'Spanish' },
  et: { native: 'Eesti', english: 'Estonian' },
  fi: { native: 'Suomi', english: 'Finnish' },
  fr: { native: 'Français', english: 'French' },
  ga: { native: 'Gaeilge', english: 'Irish' },
  hr: { native: 'Hrvatski', english: 'Croatian' },
  hu: { native: 'Magyar', english: 'Hungarian' },
  it: { native: 'Italiano', english: 'Italian' },
  lt: { native: 'Lietuvių', english: 'Lithuanian' },
  lv: { native: 'Latviešu', english: 'Latvian' },
  mt: { native: 'Malti', english: 'Maltese' },
  nb: { native: 'Norsk bokmål', english: 'Norwegian Bokmål' },
  nl: { native: 'Nederlands', english: 'Dutch' },
  pl: { native: 'Polski', english: 'Polish' },
  pt: { native: 'Português', english: 'Portuguese' },
  ro: { native: 'Română', english: 'Romanian' },
  sk: { native: 'Slovenčina', english: 'Slovak' },
  sl: { native: 'Slovenščina', english: 'Slovenian' },
  sv: { native: 'Svenska', english: 'Swedish' },
};

/** Scripts written right to left. None of the 25 today; `dir` follows this set. */
const RTL_LANGUAGES = new Set(['ar', 'fa', 'he', 'ur']);

export function textDirection(locale: string): 'ltr' | 'rtl' {
  return RTL_LANGUAGES.has(locale.split('-')[0]!.toLowerCase()) ? 'rtl' : 'ltr';
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Language tags that name one of ours under another code. */
const ALIASES: Record<string, Locale> = { no: 'nb', nn: 'nb' };

/**
 * Our locale for a BCP 47 tag (`fr-CA` → `fr`, `no` → `nb`), or null.
 */
export function matchLocale(tag: string | null | undefined): Locale | null {
  if (!tag) return null;
  const base = tag.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  if (isLocale(base)) return base;
  return ALIASES[base] ?? null;
}

/**
 * First supported language in the browser's preference list
 * (`navigator.languages`), English when none matches.
 */
export function detectLocale(preferred: readonly string[] | undefined): Locale {
  for (const tag of preferred ?? []) {
    const match = matchLocale(tag);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}

/** Locales ordered by their native name, the order a reader scans. */
export function sortedLocales(): Locale[] {
  const collator = new Intl.Collator('en', { sensitivity: 'base' });
  return [...LOCALES].sort((a, b) => collator.compare(LOCALE_INFO[a].native, LOCALE_INFO[b].native));
}

/** Lowercase, accents removed, for matching typed text against names. */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/**
 * Whether `query` finds `locale`: its code, native name, English name, or its
 * name in the interface language (`displayName`, from Intl.DisplayNames).
 */
export function localeMatches(locale: Locale, query: string, displayName?: string): boolean {
  const q = foldForSearch(query);
  if (!q) return true;
  const info = LOCALE_INFO[locale];
  return [locale, info.native, info.english, displayName ?? '']
    .some((name) => foldForSearch(name).split(/\s+/).some((word) => word.startsWith(q)) || foldForSearch(name).startsWith(q));
}
