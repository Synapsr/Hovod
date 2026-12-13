#!/usr/bin/env tsx
/**
 * The seat and API key usage lines of the Members and API keys pages: the
 * wording follows the plan's limit with the language's plural rules (it used
 * to test `limit === 1`, which is wrong in Lithuanian, Polish and others).
 * Rendered through Vite, as the app loads them.
 * Run with: npx tsx --test apps/dashboard/scripts/test-plan-usage.mts
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { en } from '../src/lib/i18n/messages/en/index.js';
import fr from '../src/lib/i18n/messages/fr/index.js';
import de from '../src/lib/i18n/messages/de/index.js';
import type { PluralForms } from '../src/lib/i18n/plural.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const DEPS = 'virtual:plan-usage-test-deps';
const deps: Plugin = {
  name: 'plan-usage-test-deps',
  resolveId: (id) => (id === DEPS ? `\0${DEPS}` : undefined),
  load: (id) => (id === `\0${DEPS}`
    ? ["export { createElement } from 'react';", "export { renderToString } from 'react-dom/server';"].join('\n')
    : undefined),
};

let vite: ViteDevServer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let createElement: any, renderToString: (node: unknown) => string, PlanUsage: any, I18nContext: any, createFormatters: any;

before(async () => {
  vite = await createServer({ root, logLevel: 'error', appType: 'custom', plugins: [deps], server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ createElement, renderToString } = await vite.ssrLoadModule(DEPS));
  ({ PlanUsage } = await vite.ssrLoadModule('/src/components/team/Controls.tsx'));
  ({ I18nContext } = await vite.ssrLoadModule('/src/lib/i18n/context.tsx'));
  ({ createFormatters } = await vite.ssrLoadModule('/src/lib/i18n/format.ts'));
});

after(async () => {
  await vite?.close();
});

/** The usage line PlanUsage shows for `count` of `limit`, in `locale`. */
function usage(locale: string, label: PluralForms, count: number, limit: number): string {
  const value = { t: en, locale, setLocale: async () => ({ status: 'superseded', locale }), fmt: createFormatters(locale) };
  const html = renderToString(createElement(I18nContext.Provider, { value },
    createElement(PlanUsage, { count, limit, label, warning: 'Limit reached', testId: 'usage' })));
  const text = /<span id="[^"]*-label">([^<]*)<\/span>/.exec(html)?.[1];
  assert.ok(text, html);
  return text.replace(/&#x27;/g, "'").replace(/\s/g, ' ');
}

test('members: the seat wording follows the limit, not the seats in use', () => {
  assert.equal(usage('en', en.members.seats, 1, 1), '1 of 1 seat used');
  assert.equal(usage('en', en.members.seats, 0, 1), '0 of 1 seat used');
  assert.equal(usage('en', en.members.seats, 1, 5), '1 of 5 seats used, including pending invitations');
  assert.equal(usage('en', en.members.seats, 3, 1000), '3 of 1,000 seats used, including pending invitations');
  assert.equal(usage('fr', fr.members!.seats!, 1, 1), '1 sur 1 place utilisée');
  assert.equal(usage('fr', fr.members!.seats!, 2, 3), '2 sur 3 places utilisées, invitations en attente comprises');
  assert.equal(usage('de', de.members!.seats!, 1, 1), '1 von 1 Platz belegt');
});

test('API keys: the key wording follows the limit', () => {
  assert.equal(usage('en', en.apiKeys.keysUsed, 0, 1), '0 of 1 key used');
  assert.equal(usage('en', en.apiKeys.keysUsed, 1, 10), '1 of 10 keys used');
  assert.equal(usage('fr', fr.apiKeys!.keysUsed!, 1, 2), '1 sur 2 clés utilisées');
  assert.equal(usage('de', de.apiKeys!.keysUsed!, 4, 10), '4 von 10 Schlüsseln verwendet');
});

test('a language with more forms gets the one its rules pick for the limit', () => {
  // Lithuanian uses the "one" form for 21 too; Polish has "few" and "many".
  const lt = { one: '{used} iš {count} vietos', few: '{used} iš {count} vietų (few)', other: '{used} iš {count} vietų' };
  assert.equal(usage('lt', lt, 3, 21), '3 iš 21 vietos');
  assert.equal(usage('lt', lt, 3, 22), '3 iš 22 vietų (few)');
  const pl = { one: '{used} z {count} klucza', few: '{used} z {count} kluczy (few)', many: '{used} z {count} kluczy (many)', other: '{used} z {count} klucza (other)' };
  assert.equal(usage('pl', pl, 1, 1), '1 z 1 klucza');
  assert.equal(usage('pl', pl, 1, 2), '1 z 2 kluczy (few)');
  assert.equal(usage('pl', pl, 1, 5), '1 z 5 kluczy (many)');
});
