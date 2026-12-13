/**
 * Translation coverage per locale: keys missing (shown in English), keys left
 * identical to English, and plural entries that would read wrong. A plural
 * entry counts as one key. Coverage is informational; plural errors fail the
 * run (exit 1): a form the language needs is missing (the categories
 * `Intl.PluralRules` gives to whole counts 0…1000, plus `other`), a category
 * does not exist, or a form has no `{count}`.
 *
 *   npm run i18n:report -w @hovod/dashboard            summary per locale
 *   npm run i18n:report -w @hovod/dashboard -- pl el   every key for these locales
 *   npm run i18n:report -w @hovod/dashboard -- --all   every key for every locale
 *   npm run i18n:report -w @hovod/dashboard -- --json  machine-readable
 */
import { en, missingKeys, pluralProblems, sameAsEnglishKeys, unknownKeys } from '../src/lib/i18n/loader.ts';
import { requiredCategories } from '../src/lib/i18n/plural.ts';
import { LOCALES, LOCALE_INFO, DEFAULT_LOCALE, type Locale } from '../src/lib/i18n/locales.ts';
import type { LocaleMessages } from '../src/lib/i18n/types.ts';

const args = process.argv.slice(2);
const json = args.includes('--json');
const all = args.includes('--all');
const only = args.filter((a) => !a.startsWith('--')) as Locale[];

const total = Object.values(en).reduce((n, ns) => n + Object.keys(ns).length, 0);

interface Row {
  locale: Locale;
  name: string;
  translated: number;
  missing: string[];
  sameAsEnglish: string[];
  unknown: string[];
  plural: string[];
}

const rows: Row[] = [];
for (const locale of LOCALES) {
  if (locale === DEFAULT_LOCALE) continue;
  let messages: LocaleMessages = {};
  try {
    messages = (await import(new URL(`../src/lib/i18n/messages/${locale}/index.ts`, import.meta.url).href)).default;
  } catch {
    // No module yet: everything is missing.
  }
  const missing = missingKeys(messages);
  rows.push({
    locale,
    name: LOCALE_INFO[locale].english,
    translated: total - missing.length,
    missing,
    sameAsEnglish: sameAsEnglishKeys(messages),
    unknown: unknownKeys(messages),
    plural: pluralProblems(locale, messages),
  });
}

const englishPlural = pluralProblems(DEFAULT_LOCALE, en);
const pluralErrors = englishPlural.length + rows.reduce((n, r) => n + r.plural.length, 0);

// process.exitCode, not process.exit(): a large report piped elsewhere must be written out in full.
if (json) {
  console.log(JSON.stringify({ total, english: { plural: englishPlural }, locales: rows }, null, 2));
} else {
  printTable();
  if (pluralErrors) console.error(`\n${pluralErrors} plural error${pluralErrors === 1 ? '' : 's'}: see README.md in src/lib/i18n for the plural format.`);
}
if (pluralErrors) process.exitCode = 1;

function printTable() {
  const pct = (n: number) => `${Math.floor((n / total) * 100)}%`.padStart(4);
  console.log(`Interface strings: ${total} English keys\n`);
  console.log('locale  language              translated   missing  same as en  unknown  plural errors  plural forms');
  for (const r of rows) {
    console.log(
      `${r.locale.padEnd(8)}${r.name.padEnd(22)}${`${r.translated}`.padStart(5)} ${pct(r.translated)}  ${`${r.missing.length}`.padStart(8)}  ${`${r.sameAsEnglish.length}`.padStart(10)}  ${`${r.unknown.length}`.padStart(7)}  ${`${r.plural.length}`.padStart(13)}  ${requiredCategories(r.locale).join(', ')}`,
    );
  }

  const detailed = all ? rows : rows.filter((r) => only.includes(r.locale) || r.plural.length > 0);
  if (englishPlural.length) console.log(`\n── en (English) ──\nPlural errors:\n  ${englishPlural.join('\n  ')}`);
  for (const r of detailed) {
    console.log(`\n── ${r.locale} (${r.name}) ──`);
    if (r.plural.length) console.log(`Plural errors (forms: ${requiredCategories(r.locale).join(', ')}):\n  ${r.plural.join('\n  ')}`);
    // Listed only for its plural errors: the rest on request.
    if (!all && !only.includes(r.locale)) continue;
    if (r.unknown.length) console.log(`Unknown keys (not in English, never shown):\n  ${r.unknown.join('\n  ')}`);
    if (r.missing.length) console.log(`Missing (shown in English):\n  ${r.missing.join('\n  ')}`);
    if (r.sameAsEnglish.length) console.log(`Same text as English (check they are meant to be):\n  ${r.sameAsEnglish.join('\n  ')}`);
  }
  if (!detailed.length) console.log('\nList the keys of a locale with: npm run i18n:report -w @hovod/dashboard -- <locale>');
}
