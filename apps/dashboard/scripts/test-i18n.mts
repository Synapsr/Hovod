/**
 * Message loading, English fallback, locale detection and search.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildMessages,
  createLocaleLoader,
  en,
  localeFromModulePath,
  missingKeys,
  pluralProblems,
  sameAsEnglishKeys,
  unknownKeys,
  type LocaleModuleLoader,
} from '../src/lib/i18n/loader.ts';
import { isPluralForms, requiredCategories, type PluralForms } from '../src/lib/i18n/plural.ts';
import { DEFAULT_LOCALE, LOCALES, detectLocale, localeMatches, matchLocale, sortedLocales, textDirection } from '../src/lib/i18n/locales.ts';
import type { LocaleMessages } from '../src/lib/i18n/types.ts';
import { APP_LOCALES } from '../../../packages/db/src/constants.ts';

const messagesDir = new URL('../src/lib/i18n/messages/', import.meta.url);
const loadReal = async (locale: string): Promise<LocaleMessages> =>
  (await import(new URL(`${locale}/index.ts`, messagesDir).href)).default;

test('English is returned as is, and every other locale gets the full key set', () => {
  assert.equal(buildMessages('en', null), en);
  const partial: LocaleMessages = { common: { save: 'Enregistrer' } };
  const fr = buildMessages('fr', partial);
  assert.equal(fr.common.save, 'Enregistrer');
  assert.equal(fr.common.cancel, en.common.cancel, 'a missing key falls back to English');
  assert.equal(fr.nav.videos, en.nav.videos, 'a missing namespace falls back to English');
  for (const ns of Object.keys(en) as (keyof typeof en)[]) {
    assert.deepEqual(Object.keys(fr[ns]).sort(), Object.keys(en[ns]).sort(), ns);
  }
});

test('an empty translation falls back to English too', () => {
  const t = buildMessages('pl', { common: { save: '' } });
  assert.equal(t.common.save, en.common.save);
});

test('the fallback handler reports each English fallback when it is read, never a translated key', () => {
  const seen: string[] = [];
  const t = buildMessages('el', { nav: { videos: 'Βίντεο' } }, (locale, key) => seen.push(`${locale}:${key}`));
  assert.deepEqual(seen, [], 'nothing is reported before a read');
  assert.equal(t.nav.videos, 'Βίντεο');
  assert.equal(t.nav.analytics, en.nav.analytics);
  assert.equal(t.status.ready, en.status.ready);
  assert.deepEqual(seen, ['el:nav.analytics', 'el:status.ready']);
  // Enumerable like a plain object (spreads and Object.keys keep working).
  assert.equal({ ...t.nav }.analytics, en.nav.analytics);
});

test('the loader fetches only the requested locale, once, and English never', async () => {
  const calls: string[] = [];
  const fake = (code: string, messages: LocaleMessages): LocaleModuleLoader => async () => {
    calls.push(code);
    return { default: messages };
  };
  const load = createLocaleLoader({
    './messages/fr/index.ts': fake('fr', { common: { save: 'Enregistrer' } }),
    './messages/de/index.ts': fake('de', { common: { save: 'Speichern' } }),
  });
  assert.equal(await load('en'), en);
  assert.deepEqual(calls, []);
  const fr = await load('fr');
  assert.equal(fr.common.save, 'Enregistrer');
  assert.equal(await load('fr'), fr, 'cached');
  assert.deepEqual(calls, ['fr'], 'German was never fetched');
  const pl = await load('pl');
  assert.equal(pl.common.save, en.common.save, 'a locale without a module is English');
});

test('a failed chunk rejects and is fetched again on the next attempt', async () => {
  let attempts = 0;
  const load = createLocaleLoader({
    './messages/fr/index.ts': async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk failed');
      return { default: { common: { save: 'Enregistrer' } } };
    },
  });
  await assert.rejects(load('fr'), /chunk failed/);
  assert.equal((await load('fr')).common.save, 'Enregistrer');
  assert.equal(attempts, 2);
});

test('module paths map to locale codes', () => {
  assert.equal(localeFromModulePath('./messages/fr/index.ts'), 'fr');
  assert.equal(localeFromModulePath('/src/lib/i18n/messages/nb/index.js'), 'nb');
  assert.equal(localeFromModulePath('./messages/fr/common.ts'), null);
});

test('every interface language has a module, with only known keys and the same placeholders', async () => {
  for (const locale of LOCALES) {
    assert.ok(existsSync(fileURLToPath(new URL(`${locale}/index.ts`, messagesDir))), `messages/${locale}/index.ts`);
    if (locale === DEFAULT_LOCALE) continue;
    const messages = await loadReal(locale);
    assert.deepEqual(unknownKeys(messages), [], `${locale} has keys English does not`);
    for (const [ns, values] of Object.entries(messages)) {
      for (const [key, value] of Object.entries(values ?? {})) {
        const source = (en as Record<string, Record<string, string | PluralForms>>)[ns]![key]!;
        const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
        // Every form of a plural entry has the placeholders of the English `other` form.
        const expected = placeholders(typeof source === 'string' ? source : source.other);
        const forms = isPluralForms(value) ? Object.values(value) as string[] : [value as string];
        for (const form of forms) assert.deepEqual(placeholders(form), expected, `${locale} ${ns}.${key}`);
      }
    }
  }
});

test('a plural entry is taken whole from the locale or from English, never mixed', () => {
  const polish: PluralForms = { one: '{count} film', few: '{count} filmy', many: '{count} filmów', other: '{count} filmu' };
  const t = buildMessages('pl', {
    library: { results: polish, views: '{count} wyświetleń' as unknown as PluralForms, title: { other: 'x' } as unknown as string },
  });
  assert.equal(t.library.results, polish);
  assert.equal(t.library.views, en.library.views, 'text where English has plural forms is not shown');
  assert.equal(t.library.title, en.library.title, 'plural forms where English has text are not shown');
  assert.equal(buildMessages('pl', { library: { results: { one: '{count} film', other: '' } } }).library.results, en.library.results,
    'forms without an `other` fall back to English');
  const partial: LocaleMessages = { library: { results: polish, views: { other: '' } } };
  assert.ok(!missingKeys(partial).includes('library.results'));
  assert.ok(missingKeys(partial).includes('library.views'));
  assert.deepEqual(sameAsEnglishKeys({ library: { results: { ...en.library.results } } }), ['library.results']);
});

test('the categories a language needs come from its plural rules on whole counts', () => {
  assert.deepEqual(requiredCategories('en'), ['one', 'other']);
  assert.deepEqual(requiredCategories('fr'), ['one', 'other'], 'French "many" is for millions only');
  assert.deepEqual(requiredCategories('pl'), ['one', 'few', 'many', 'other']);
  assert.deepEqual(requiredCategories('cs'), ['one', 'few', 'other']);
  assert.deepEqual(requiredCategories('sl'), ['one', 'two', 'few', 'other']);
  assert.deepEqual(requiredCategories('lt'), ['one', 'few', 'other']);
  assert.deepEqual(requiredCategories('lv'), ['zero', 'one', 'other']);
  assert.deepEqual(requiredCategories('ga'), ['one', 'two', 'few', 'many', 'other']);
  assert.deepEqual(requiredCategories('mt'), ['one', 'two', 'few', 'many', 'other']);
  assert.deepEqual(requiredCategories('ro'), ['one', 'few', 'other']);
});

test('the report rule flags missing forms, unknown categories, forms without {count} and wrong kinds', () => {
  const two = { one: '{count} film', other: '{count} filmu' };
  assert.deepEqual(pluralProblems('pl', { library: { results: two } }), ['library.results: missing few, many']);
  assert.deepEqual(pluralProblems('en', { library: { results: two } }), []);
  assert.deepEqual(pluralProblems('lv', { library: { results: two } }), ['library.results: missing zero']);
  assert.deepEqual(
    pluralProblems('en', { library: { results: { one: 'One video found', other: '{count} videos found', fewer: '{count}' } as PluralForms } }),
    ['library.results: "one" has no {count}', 'library.results: unknown category "fewer"'],
  );
  assert.deepEqual(pluralProblems('en', { library: { results: '{count} videos' as unknown as PluralForms } }),
    ['library.results: needs plural forms ({ one: …, other: … }), not a plain text']);
  assert.deepEqual(pluralProblems('en', { library: { title: { other: 'Videos' } as unknown as string } }),
    ['library.title: English is a plain text, not plural forms']);
});

test('every locale passes the plural rule, English included', async () => {
  assert.deepEqual(pluralProblems('en', en), [], 'en');
  for (const locale of LOCALES) {
    if (locale === DEFAULT_LOCALE) continue;
    assert.deepEqual(pluralProblems(locale, await loadReal(locale)), [], locale);
  }
});

test('every English text that shows a count is one plural entry, not a key pair', () => {
  for (const [ns, values] of Object.entries(en as Record<string, Record<string, unknown>>)) {
    for (const [key, value] of Object.entries(values)) {
      assert.doesNotMatch(key, /_(zero|one|two|few|many|other)$/, `${ns}.${key}: use one key with plural forms`);
      if (typeof value === 'string') assert.ok(!value.includes('{count}'), `${ns}.${key} shows a count: make it plural forms`);
      else assert.ok(isPluralForms(value), `${ns}.${key}`);
    }
  }
});

test('complete locales keep their full translations', async () => {
  for (const locale of ['fr', 'de', 'es', 'pl', 'cs', 'sk', 'sl', 'hr', 'bg', 'ro']) {
    assert.deepEqual(missingKeys(await loadReal(locale)), [], locale);
  }
  assert.ok(missingKeys({ common: { save: 'Zapisz' } }).length > 0, 'partial translations report missing keys');
  assert.ok(Array.isArray(sameAsEnglishKeys(await loadReal('fr'))));
});

test('the dashboard and the API accept the same 25 languages', () => {
  assert.equal(LOCALES.length, 25);
  assert.deepEqual([...LOCALES], [...APP_LOCALES]);
});

test('the first visit follows the browser languages, English otherwise', () => {
  assert.equal(detectLocale(['fr-CA', 'en']), 'fr');
  assert.equal(detectLocale(['ja', 'pt-BR', 'en']), 'pt');
  assert.equal(detectLocale(['no']), 'nb');
  assert.equal(detectLocale(['nn-NO']), 'nb');
  assert.equal(detectLocale(['ja', 'zh-CN']), 'en');
  assert.equal(detectLocale([]), 'en');
  assert.equal(detectLocale(undefined), 'en');
  assert.equal(matchLocale('EL'), 'el');
  assert.equal(matchLocale('el_GR'), 'el');
  assert.equal(matchLocale(''), null);
});

test('search finds a language by native, English or local name, code, without accents', () => {
  const find = (q: string, display?: (l: (typeof LOCALES)[number]) => string) =>
    LOCALES.filter((l) => localeMatches(l, q, display?.(l)));
  assert.deepEqual(find('germ'), ['de']);
  assert.deepEqual(find('deu'), ['de']);
  assert.deepEqual(find('ελλ'), ['el']);
  assert.deepEqual(find('cest'), ['cs']);
  assert.deepEqual(find('bokmal'), ['nb']);
  assert.deepEqual(find('allem', (l) => (l === 'de' ? 'allemand' : '')), ['de']);
  assert.deepEqual(find('zz'), []);
  assert.equal(find('').length, 25);
});

test('the list is ordered by native name, and every language is left to right', () => {
  const order = sortedLocales();
  assert.equal(order.length, 25);
  assert.ok(order.indexOf('de') < order.indexOf('en'));
  assert.ok(order.indexOf('en') < order.indexOf('es'));
  assert.ok(order.indexOf('fr') < order.indexOf('it'));
  for (const l of LOCALES) assert.equal(textDirection(l), 'ltr');
  assert.equal(textDirection('ar-EG'), 'rtl');
});
