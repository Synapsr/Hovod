/**
 * Translation coverage per locale: keys missing (shown in English) and keys
 * left identical to English. Informational: always exits 0.
 *
 *   npm run i18n:report -w @hovod/dashboard            summary per locale
 *   npm run i18n:report -w @hovod/dashboard -- pl el   every key for these locales
 *   npm run i18n:report -w @hovod/dashboard -- --all   every key for every locale
 *   npm run i18n:report -w @hovod/dashboard -- --json  machine-readable
 */
import { en, missingKeys, sameAsEnglishKeys, unknownKeys } from '../src/lib/i18n/loader.ts';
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
  });
}

if (json) {
  console.log(JSON.stringify({ total, locales: rows }, null, 2));
  process.exit(0);
}

const pct = (n: number) => `${Math.floor((n / total) * 100)}%`.padStart(4);
console.log(`Interface strings: ${total} English keys\n`);
console.log('locale  language              translated   missing  same as en  unknown');
for (const r of rows) {
  console.log(
    `${r.locale.padEnd(8)}${r.name.padEnd(22)}${`${r.translated}`.padStart(5)} ${pct(r.translated)}  ${`${r.missing.length}`.padStart(8)}  ${`${r.sameAsEnglish.length}`.padStart(10)}  ${`${r.unknown.length}`.padStart(7)}`,
  );
}

const detailed = all ? rows : rows.filter((r) => only.includes(r.locale));
for (const r of detailed) {
  console.log(`\n── ${r.locale} (${r.name}) ──`);
  if (r.unknown.length) console.log(`Unknown keys (not in English, never shown):\n  ${r.unknown.join('\n  ')}`);
  if (r.missing.length) console.log(`Missing (shown in English):\n  ${r.missing.join('\n  ')}`);
  if (r.sameAsEnglish.length) console.log(`Same text as English (check they are meant to be):\n  ${r.sameAsEnglish.join('\n  ')}`);
}
if (!detailed.length) console.log('\nList the keys of a locale with: npm run i18n:report -w @hovod/dashboard -- <locale>');
