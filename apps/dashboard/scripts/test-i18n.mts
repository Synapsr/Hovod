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
  sameAsEnglishKeys,
  unknownKeys,
  type LocaleModuleLoader,
} from '../src/lib/i18n/loader.ts';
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
        const source = (en as Record<string, Record<string, string>>)[ns]![key]!;
        const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
        assert.deepEqual(placeholders(value as string), placeholders(source), `${locale} ${ns}.${key}`);
      }
    }
  }
});

test('French, German and Spanish keep their full translations', async () => {
  for (const locale of ['fr', 'de', 'es']) {
    assert.deepEqual(missingKeys(await loadReal(locale)), [], locale);
  }
  assert.ok(missingKeys(await loadReal('pl')).length > 0, 'Polish is partial for now');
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
