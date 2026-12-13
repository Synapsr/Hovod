import type { en } from './messages/en/index.js';
import type { PluralForms } from './plural.js';

export type { Locale } from './locales.js';
export type { PluralCategory, PluralForms } from './plural.js';

/**
 * English writes a count-dependent message with its two forms
 * (`{ one: '{count} video', other: '{count} videos' }`); typed as is, that
 * literal shape would forbid the `few` or `many` other languages need. Any
 * entry with an `other` form is therefore typed as the full `PluralForms`:
 * a locale may add the categories its language uses, and an unknown
 * category is still a type error.
 */
type WithPluralForms<T> = { [K in keyof T]: T[K] extends { other: string } ? PluralForms : T[K] };

/**
 * Every interface string, typed from the English messages
 * (`messages/en/<namespace>.ts`), which are the source of truth: add a key there
 * first, then in the other locales. A key a locale lacks falls back to English.
 */
export type Translations = { [N in keyof typeof en]: WithPluralForms<(typeof en)[N]> };

export type Namespace = keyof Translations;

/** One namespace of a translated locale: any subset of the English keys, no others. */
export type Messages<N extends Namespace> = Partial<Translations[N]>;

/** What a locale module (`messages/<locale>/index.ts`) exports by default. */
export type LocaleMessages = { [N in Namespace]?: Messages<N> };
