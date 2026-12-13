/**
 * Message loading, English fallback, locale detection and search.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  RELATIVE_TIME_LOCALES,
  buildMessages,
  createLocaleLoader,
  en,
  isRequiredKey,
  localeFromModulePath,
  missingKeys,
  pluralProblems,
  requiredKeys,
  sameAsEnglishKeys,
  unknownKeys,
  type LocaleModuleLoader,
} from '../src/lib/i18n/loader.ts';
import { RELATIVE_TIME_KEYS, createFormatters } from '../src/lib/i18n/format.ts';
import { isPluralForms, plural, requiredCategories, type PluralForms } from '../src/lib/i18n/plural.ts';
import { errorCount, reportRow, total } from './i18n-report.mts';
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

test('an English fallback picks its form with English rules, the number in the locale format', async () => {
  const seen: string[] = [];
  const partial: LocaleMessages = { common: { save: 'Išsaugoti' } };
  const loaded = await createLocaleLoader({ './messages/lt/index.ts': async () => ({ default: partial }) })('lt');
  for (const [path, t] of [
    ['production', buildMessages('lt', partial)],
    ['loader', loaded],
    ['dev warning getter', buildMessages('lt', partial, (locale, key) => seen.push(`${locale}:${key}`))],
  ] as const) {
    const fmt = createFormatters('lt');
    // Lithuanian rules give 21 the "one" form; the English one/other pair must still say "videos".
    assert.equal(fmt.plural(21, t.library.results), '21 videos found', path);
    assert.equal(fmt.plural(1, t.library.results), '1 video found', path);
    assert.equal(fmt.plural(2, t.library.results), '2 videos found', path);
    assert.equal(fmt.plural(1021, t.library.results).replace(/\s/g, ' '), '1 021 videos found', `${path}: Lithuanian digits`);
  }
  assert.ok(seen.includes('lt:library.results'), 'the dev build still reports the fallback');
  // French and Portuguese give 0 the singular; Slovenian gives 101 the "one" form.
  assert.equal(plural('fr', 0, buildMessages('fr', {}).library.results), '0 videos found');
  assert.equal(plural('pt', 0, buildMessages('pt', {}).analytics.videoCount), '0 videos');
  assert.equal(plural('sl', 101, buildMessages('sl', {}, () => {}).members.subtitle), plural('en', 101, en.members.subtitle));
  assert.equal(plural('de', 1200, buildMessages('de', {}).library.results), '1.200 videos found', 'German digits');
});

test('a real translation still picks its form with its own language rules', () => {
  const lt: PluralForms = { one: 'Rastas {count} vaizdo įrašas', few: 'Rasti {count} vaizdo įrašai', other: 'Rasta {count} vaizdo įrašų' };
  for (const t of [buildMessages('lt', { library: { results: lt } }), buildMessages('lt', { library: { results: lt } }, () => {})]) {
    const fmt = createFormatters('lt');
    assert.equal(fmt.plural(21, t.library.results), 'Rastas 21 vaizdo įrašas');
    assert.equal(fmt.plural(1, t.library.results), 'Rastas 1 vaizdo įrašas');
    assert.equal(fmt.plural(3, t.library.results), 'Rasti 3 vaizdo įrašai');
    assert.equal(fmt.plural(10, t.library.results), 'Rasta 10 vaizdo įrašų');
  }
  // A French entry left with the English text is the locale's own: French rules apply (the report flags it as same as English).
  assert.equal(plural('fr', 0, buildMessages('fr', { library: { results: { ...en.library.results } } }).library.results), '0 video found');
});

test('the relative-time keys are required only where the browser cannot word them, and in the reference languages', () => {
  assert.deepEqual([...RELATIVE_TIME_LOCALES].sort(), ['de', 'en', 'es', 'fr', 'ga', 'mt']);
  assert.deepEqual([...RELATIVE_TIME_KEYS, 'justNow'].sort(), Object.keys(en.time).sort(), 'every time key but justNow');
  assert.equal(requiredKeys('pl').length, total - RELATIVE_TIME_KEYS.length);
  assert.equal(requiredKeys('ga').length, total);
  assert.equal(requiredKeys('fr').length, total);
  assert.ok(isRequiredKey('pl', 'time.justNow'));
  assert.ok(!isRequiredKey('pl', 'time.minutesAgo'));
  assert.ok(isRequiredKey('mt', 'time.minutesAgo'));

  // A complete Polish translation without the relative times (Intl words them in Polish).
  const complete: LocaleMessages = JSON.parse(JSON.stringify(en));
  for (const key of RELATIVE_TIME_KEYS) delete (complete.time as Record<string, unknown>)[key];
  assert.deepEqual(missingKeys(complete, 'pl'), []);
  assert.ok(missingKeys(complete).length === RELATIVE_TIME_KEYS.length, 'without a locale, every English key counts');
  const noJustNow: LocaleMessages = { ...complete, time: {} };
  assert.deepEqual(missingKeys(noJustNow, 'pl'), ['time.justNow']);

  // Irish and Maltese need every one of them.
  const withoutMinutes: Partial<typeof en.time> = { ...en.time };
  delete withoutMinutes.minutesAgo;
  assert.deepEqual(missingKeys({ ...en, time: withoutMinutes }, 'ga'), ['time.minutesAgo']);
  assert.deepEqual(missingKeys({ ...en, time: withoutMinutes }, 'mt'), ['time.minutesAgo']);
  assert.deepEqual(missingKeys({ ...en, time: { ...en.time, tomorrow: '' } }, 'ga'), ['time.tomorrow']);

  // Optional forms a locale supplies anyway are still checked.
  assert.deepEqual(pluralProblems('pl', { time: { minutesAgo: { one: '{count} minutę temu', other: '{count} minuty temu' } } }),
    ['time.minutesAgo: missing few, many']);
});

test('the report measures each locale against its own keys and fails on unknown keys and broken modules', async () => {
  const complete: LocaleMessages = JSON.parse(JSON.stringify(en));
  for (const key of RELATIVE_TIME_KEYS) delete (complete.time as Record<string, unknown>)[key];
  // Dutch needs only one/other, so the English text passes its plural rule.
  const nl = await reportRow('nl', async () => complete);
  assert.equal(nl.required, total - RELATIVE_TIME_KEYS.length);
  assert.equal(nl.translated, nl.required, 'complete: 100%');
  assert.deepEqual(nl.missing, []);
  assert.equal(errorCount([nl], []), 0);

  const ga = await reportRow('ga', async () => complete);
  assert.equal(ga.required, total);
  assert.deepEqual(ga.missing, RELATIVE_TIME_KEYS.map((k) => `time.${k}`));

  const absent = await reportRow('pl', async () => null);
  assert.equal(absent.translated, 0);
  assert.equal(absent.loadError, undefined);
  assert.equal(errorCount([absent], []), 0, 'a locale without a module is English, not an error');

  const broken = await reportRow('pl', async () => { throw new SyntaxError('Unexpected token'); });
  assert.equal(broken.loadError, 'Unexpected token');
  assert.equal(broken.translated, 0);
  assert.equal(errorCount([broken], []), 1);

  const unknown = await reportRow('pl', async () => ({ library: { results_one: '{count} film' } } as unknown as LocaleMessages));
  assert.deepEqual(unknown.unknown, ['library.results_one']);
  assert.equal(errorCount([unknown], []), 1);

  assert.equal(errorCount([nl], ['library.results: "one" has no {count}']), 1, 'English plural errors fail too');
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
