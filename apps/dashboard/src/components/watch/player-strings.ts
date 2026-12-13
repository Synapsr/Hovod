import { createContext, useContext } from 'react';
import player from '../../lib/i18n/messages/en/player.js';

/**
 * The player's interface strings. They come through their own context instead
 * of the app-wide i18n one, so the embed bundle carries only this namespace
 * (see embed-i18n.ts) and never the dashboard's message tree. The watch page
 * provides `t.player`; without a provider the player speaks English.
 */
export type PlayerStrings = typeof player;

export const PlayerStringsContext = createContext<PlayerStrings>(player);

export function usePlayerStrings(): PlayerStrings {
  return useContext(PlayerStringsContext);
}

/** Replaces `{name}` placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
