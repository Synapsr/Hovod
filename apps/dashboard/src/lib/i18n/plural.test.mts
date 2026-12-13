import assert from 'node:assert/strict';
import test from 'node:test';
import { plural, pluralFormProblems, type PluralForms } from './plural.js';
import type { Messages } from './types.js';

/** Forms that name their own category, to see which one a count picks. */
const tagged: PluralForms = {
  zero: '{count} zero',
  one: '{count} one',
  two: '{count} two',
  few: '{count} few',
  many: '{count} many',
  other: '{count} other',
};
const pick = (locale: string, ...counts: number[]) => counts.map((n) => plural(locale, n, tagged));

test('Polish: one, few for 2–4 (and 22–24), many otherwise', () => {
  assert.deepEqual(pick('pl', 1, 2, 5, 22, 25), ['1 one', '2 few', '5 many', '22 few', '25 many']);
  const film = { one: '{count} film', few: '{count} filmy', many: '{count} filmów', other: '{count} filmu' };
  assert.deepEqual([1, 2, 5, 22, 25].map((n) => plural('pl', n, film)), ['1 film', '2 filmy', '5 filmów', '22 filmy', '25 filmów']);
});

test('Czech and Slovenian, including the dual', () => {
  assert.deepEqual(pick('cs', 1, 2, 5), ['1 one', '2 few', '5 other']);
  assert.deepEqual(pick('sl', 1, 2, 3, 5, 101, 102), ['1 one', '2 two', '3 few', '5 other', '101 one', '102 two']);
});

test('Lithuanian and Latvian: 21 takes the "one" form, Latvian has a zero form', () => {
  assert.deepEqual(pick('lt', 1, 2, 10, 21), ['1 one', '2 few', '10 other', '21 one']);
  assert.deepEqual(pick('lv', 0, 1, 10, 21), ['0 zero', '1 one', '10 zero', '21 one']);
});

test('Irish, Maltese and Romanian', () => {
  assert.deepEqual(pick('ga', 1, 2, 3, 7, 11), ['1 one', '2 two', '3 few', '7 many', '11 other']);
  assert.deepEqual(pick('mt', 0, 1, 2, 3, 11, 20), ['0 few', '1 one', '2 two', '3 few', '11 many', '20 other']);
  assert.deepEqual(pick('ro', 0, 1, 2, 19, 20, 101), ['0 few', '1 one', '2 few', '19 few', '20 other', '101 few']);
});

test('French uses the singular for 0 and 1, English only for 1', () => {
  assert.deepEqual(pick('fr', 0, 1, 2), ['0 one', '1 one', '2 other']);
  assert.deepEqual(pick('en', 0, 1, 2), ['0 other', '1 one', '2 other']);
});

test('a missing or empty form falls back to "other"', () => {
  const twoForms = { one: '{count} film', other: '{count} filmu' };
  assert.equal(plural('pl', 5, twoForms), '5 filmu');
  assert.equal(plural('pl', 1, { ...twoForms, one: '' }), '1 filmu');
  assert.equal(plural('ga', 2, { other: '{count} físeán' }), '2 físeán');
});

test('{count} is the locale-formatted count, or the given text; other placeholders are kept', () => {
  assert.equal(plural('en', 1200, { one: '{count} view', other: '{count} views' }), '1,200 views');
  assert.equal(plural('fr', 1200, { one: '{count} vue', other: '{count} vues' }).replace(/\s/g, ' '), '1 200 vues');
  assert.equal(plural('en', 1200, { one: '{count} view', other: '{count} views' }, '1.2K'), '1.2K views');
  assert.equal(plural('en', 3, { one: '{used} of {count} seat', other: '{used} of {count} seats' }), '{used} of 3 seats');
  assert.equal(plural('en', 2, { one: '{count}/{count}', other: '{count} and {count}' }), '2 and 2');
});

test('form problems: missing categories, unknown ones, no {count}', () => {
  assert.deepEqual(pluralFormProblems('pl', { one: '{count} film', other: '{count} filmu' }), ['missing few, many']);
  assert.deepEqual(pluralFormProblems('en', { one: 'One video', other: '{count} videos' }), ['"one" has no {count}']);
  assert.deepEqual(pluralFormProblems('en', { one: '{count} video', other: '{count} videos', plural: '{count}' }), ['unknown category "plural"']);
  assert.deepEqual(pluralFormProblems('en', { one: '', other: '{count} videos' }), ['"one" is empty']);
  assert.deepEqual(pluralFormProblems('sl', { one: '{count} a', two: '{count} b', few: '{count} c', other: '{count} d' }), []);
});

test('a locale may add the forms its language needs, but no unknown category', () => {
  const polish: Messages<'library'> = {
    results: { one: '{count} film', few: '{count} filmy', many: '{count} filmów', other: '{count} filmu' },
  };
  // @ts-expect-error: "fewer" is not a plural category.
  const unknown: Messages<'library'> = { results: { one: '{count} film', fewer: '{count} filmy', other: '{count} filmu' } };
  // @ts-expect-error: "other" is required, it is the fallback of every form.
  const noOther: Messages<'library'> = { results: { one: '{count} film' } };
  // @ts-expect-error: a count-dependent message holds plural forms, not text.
  const text: Messages<'library'> = { results: '{count} filmów' };
  assert.ok(polish && unknown && noOther && text);
});
