/**
 * Translation coverage per locale: keys missing (shown in English), keys left
 * identical to English, and entries that would read wrong. A plural entry
 * counts as one key, and a locale is measured against the keys it must
 * translate: the relative-time keys of `time` only where
 * `RELATIVE_TIME_LOCALES` says (`time.justNow` everywhere). Coverage is
 * informational. The run fails (exit 1) on a plural error (a form the
 * language needs is missing — the categories `Intl.PluralRules` gives to whole
 * counts 0…1000, plus `other` —, a category does not exist, or a form has no
 * `{count}`), on an unknown key, or on a locale module that exists but does
 * not load.
 *
 *   npm run i18n:report -w @hovod/dashboard            summary per locale
 *   npm run i18n:report -w @hovod/dashboard -- pl el   every key for these locales
 *   npm run i18n:report -w @hovod/dashboard -- --all   every key for every locale
 *   npm run i18n:report -w @hovod/dashboard -- --json  machine-readable
 */
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RELATIVE_TIME_KEYS } from '../src/lib/i18n/format.ts';
import { RELATIVE_TIME_LOCALES, en, missingKeys, pluralProblems, requiredKeys, sameAsEnglishKeys, unknownKeys } from '../src/lib/i18n/loader.ts';
import { requiredCategories } from '../src/lib/i18n/plural.ts';
import { LOCALES, LOCALE_INFO, DEFAULT_LOCALE, type Locale } from '../src/lib/i18n/locales.ts';
import type { LocaleMessages } from '../src/lib/i18n/types.ts';

/** Every English key. */
export const total = Object.values(en).reduce((n, ns) => n + Object.keys(ns).length, 0);

export interface Row {
  locale: Locale;
  name: string;
  /** Keys this locale must translate to be complete (`requiredKeys`). */
  required: number;
  translated: number;
  missing: string[];
  sameAsEnglish: string[];
  unknown: string[];
  plural: string[];
  /** Why `messages/<locale>/index.ts` exists but did not load. */
  loadError?: string;
}

/** A locale's messages, `null` when it has no module yet; throws when its module does not load. */
export type LoadLocale = (locale: Locale) => Promise<LocaleMessages | null>;

/** `messages/<locale>/index.ts`, `null` when the file does not exist. */
export async function loadLocaleModule(locale: Locale): Promise<LocaleMessages | null> {
  const url = new URL(`../src/lib/i18n/messages/${locale}/index.ts`, import.meta.url);
  if (!existsSync(fileURLToPath(url))) return null;
  const messages: unknown = (await import(url.href)).default;
  if (typeof messages !== 'object' || messages === null) throw new Error('no default export of the messages');
  return messages as LocaleMessages;
}

/** The report line of one locale. A locale without a module is English throughout, not an error. */
export async function reportRow(locale: Locale, load: LoadLocale = loadLocaleModule): Promise<Row> {
  let messages: LocaleMessages = {};
  let loadError: string | undefined;
  try {
    messages = (await load(locale)) ?? {};
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }
  const required = requiredKeys(locale).length;
  const missing = missingKeys(messages, locale);
  return {
    locale,
    name: LOCALE_INFO[locale].english,
    required,
    translated: required - missing.length,
    missing,
    sameAsEnglish: sameAsEnglishKeys(messages),
    unknown: unknownKeys(messages),
    plural: pluralProblems(locale, messages),
    ...(loadError === undefined ? {} : { loadError }),
  };
}

/** What fails the run: plural errors (English included), unknown keys, modules that do not load. */
export function errorCount(rows: Row[], englishPlural: string[]): number {
  return englishPlural.length + rows.reduce((n, r) => n + r.plural.length + r.unknown.length + (r.loadError === undefined ? 0 : 1), 0);
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const all = args.includes('--all');
  const only = args.filter((a) => !a.startsWith('--')) as Locale[];

  const rows: Row[] = [];
  for (const locale of LOCALES) {
    if (locale !== DEFAULT_LOCALE) rows.push(await reportRow(locale));
  }
  const englishPlural = pluralProblems(DEFAULT_LOCALE, en);
  const errors = errorCount(rows, englishPlural);

  // process.exitCode, not process.exit(): a large report piped elsewhere must be written out in full.
  if (json) {
    const relativeTime = { keys: RELATIVE_TIME_KEYS.map((k) => `time.${k}`), requiredIn: RELATIVE_TIME_LOCALES };
    console.log(JSON.stringify({ total, relativeTime, english: { plural: englishPlural }, locales: rows }, null, 2));
  } else {
    printTable(rows, englishPlural, all, only);
    if (errors) console.error(`\n${errors} error${errors === 1 ? '' : 's'}: see README.md in src/lib/i18n.`);
  }
  if (errors) process.exitCode = 1;
}

function printTable(rows: Row[], englishPlural: string[], all: boolean, only: Locale[]) {
  const pct = (r: Row) => `${Math.floor((r.translated / r.required) * 100)}%`.padStart(4);
  console.log(`Interface strings: ${total} English keys. The ${RELATIVE_TIME_KEYS.length} relative-time keys of "time" are needed only in ${RELATIVE_TIME_LOCALES.join(', ')}.\n`);
  console.log(`${'locale'.padEnd(8)}${'language'.padEnd(22)}${'translated'.padStart(15)}  ${'missing'.padStart(8)}  ${'same as en'.padStart(10)}  ${'unknown'.padStart(7)}  ${'plural errors'.padStart(13)}  plural forms`);
  for (const r of rows) {
    console.log(
      `${r.locale.padEnd(8)}${r.name.padEnd(22)}${`${r.translated}/${r.required}`.padStart(10)} ${pct(r)}  ${`${r.missing.length}`.padStart(8)}  ${`${r.sameAsEnglish.length}`.padStart(10)}  ${`${r.unknown.length}`.padStart(7)}  ${`${r.plural.length}`.padStart(13)}  ${requiredCategories(r.locale).join(', ')}${r.loadError === undefined ? '' : '  (module did not load)'}`,
    );
  }

  const failing = (r: Row) => r.plural.length > 0 || r.unknown.length > 0 || r.loadError !== undefined;
  const detailed = all ? rows : rows.filter((r) => only.includes(r.locale) || failing(r));
  if (englishPlural.length) console.log(`\n── en (English) ──\nPlural errors:\n  ${englishPlural.join('\n  ')}`);
  for (const r of detailed) {
    console.log(`\n── ${r.locale} (${r.name}) ──`);
    if (r.loadError !== undefined) console.log(`The module messages/${r.locale}/index.ts did not load:\n  ${r.loadError}`);
    if (r.plural.length) console.log(`Plural errors (forms: ${requiredCategories(r.locale).join(', ')}):\n  ${r.plural.join('\n  ')}`);
    if (r.unknown.length) console.log(`Unknown keys (not in English, never shown):\n  ${r.unknown.join('\n  ')}`);
    // Listed only for its errors: the rest on request.
    if (!all && !only.includes(r.locale)) continue;
    if (r.missing.length) console.log(`Missing (shown in English):\n  ${r.missing.join('\n  ')}`);
    if (r.sameAsEnglish.length) console.log(`Same text as English (check they are meant to be):\n  ${r.sameAsEnglish.join('\n  ')}`);
  }
  if (!detailed.length) console.log('\nList the keys of a locale with: npm run i18n:report -w @hovod/dashboard -- <locale>');
}

// Run as a command, not when a test imports the functions above.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
