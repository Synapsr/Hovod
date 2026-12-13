import type { en } from './messages/en/index.js';

export type { Locale } from './locales.js';

/**
 * Every interface string, typed from the English messages
 * (`messages/en/<namespace>.ts`), which are the source of truth: add a key there
 * first, then in the other locales. A key a locale lacks falls back to English.
 */
export type Translations = typeof en;

export type Namespace = keyof Translations;

/** One namespace of a translated locale: any subset of the English keys, no others. */
export type Messages<N extends Namespace> = Partial<Translations[N]>;

/** What a locale module (`messages/<locale>/index.ts`) exports by default. */
export type LocaleMessages = { [N in Namespace]?: Messages<N> };
