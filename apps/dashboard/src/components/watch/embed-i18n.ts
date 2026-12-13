import enPlayer from '../../lib/i18n/messages/en/player.js';
import enEmbed from '../../lib/i18n/messages/en/embed.js';
import { DEFAULT_LOCALE, detectLocale, isLocale, textDirection, type Locale } from '../../lib/i18n/locales.js';
import type { PlayerStrings } from './player-strings.js';

/**
 * Strings for the standalone embed. The dashboard loads a locale's whole
 * message tree; a third-party page only needs the player's, so this loads
 * `messages/<locale>/player.ts` and `embed.ts` alone (two small chunks per
 * language). Same choice of language as the app: the visitor's saved choice on
 * this origin, else the browser's languages, else English.
 */
export type EmbedStrings = typeof enEmbed;

export interface EmbedMessages {
  locale: Locale;
  player: PlayerStrings;
  embed: EmbedStrings;
}

type Partial<T> = { [K in keyof T]?: string };

const playerModules = import.meta.glob<{ default: Partial<PlayerStrings> }>([
  '../../lib/i18n/messages/*/player.ts',
  '!../../lib/i18n/messages/en/player.ts',
]);
const embedModules = import.meta.glob<{ default: Partial<EmbedStrings> }>([
  '../../lib/i18n/messages/*/embed.ts',
  '!../../lib/i18n/messages/en/embed.ts',
]);

const STORAGE_KEY = 'hovod-locale';

export function embedLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // localStorage throws in sandboxed (opaque-origin) iframes
  }
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  return detectLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

function merge<T extends Record<string, string>>(base: T, own: Partial<T> | undefined): T {
  const out = { ...base };
  for (const key of Object.keys(base) as (keyof T)[]) {
    const value = own?.[key];
    if (typeof value === 'string' && value.length > 0) out[key] = value as T[keyof T];
  }
  return out;
}

const english: EmbedMessages = { locale: DEFAULT_LOCALE, player: enPlayer, embed: enEmbed };

/** English right away; any other language once its two chunks arrive (English if they fail). */
export async function loadEmbedMessages(locale: Locale): Promise<EmbedMessages> {
  if (locale === DEFAULT_LOCALE) return english;
  const load = (modules: Record<string, () => Promise<{ default: Record<string, string | undefined> }>>, name: string) => {
    const loader = modules[`../../lib/i18n/messages/${locale}/${name}.ts`];
    return loader ? loader().then((m) => m.default) : Promise.resolve(undefined);
  };
  try {
    const [player, embed] = await Promise.all([load(playerModules, 'player'), load(embedModules, 'embed')]);
    return {
      locale,
      player: merge(enPlayer, player as Partial<PlayerStrings> | undefined),
      embed: merge(enEmbed, embed as Partial<EmbedStrings> | undefined),
    };
  } catch {
    return english;
  }
}

export function applyDocumentLocale(locale: Locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = textDirection(locale);
}

export { english as englishEmbedMessages };
