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
  load(id) {
    // Render dialog contents inline without a browser portal.
    if (id.endsWith('/components/ui/Modal.tsx')) return `
      import { createElement } from 'react';
      export const Modal = ({children}) => children;
      export const ModalBody = ({children}) => createElement('section', {'data-modal-body': true}, children);
      export const ModalFooter = () => null;
    `;
    if (id === `\0${DEPS}`) return `
      export { createElement } from 'react';
      export { createRoot } from 'react-dom/client';
      export { flushSync } from 'react-dom';
      export { renderToString } from 'react-dom/server';
      export { QueryClient, QueryClientProvider } from '@tanstack/react-query';
    `;
  },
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

test('members without a seat limit: the count alone, worded by it, never "n of m"', () => {
  const open = (locale: string, count: number, forms: PluralForms = en.members.seatsNoLimit) => {
    const value = { t: en, locale, setLocale: async () => ({ status: 'superseded', locale }), fmt: createFormatters(locale) };
    return renderToString(createElement(I18nContext.Provider, { value },
      createElement(PlanUsage, { count, limit: null, label: en.members.seats, openLabel: forms, warning: 'Limit reached', testId: 'usage' })));
  };
  const html = open('en', 12);
  assert.match(html, /data-testid="usage"[^>]*>12 seats used, including pending invitations · no seat limit</);
  assert.doesNotMatch(html, / of |progressbar|Limit reached/);
  assert.match(open('en', 1), />1 seat used · no seat limit</);
  assert.match(open('en', 1_200), />1,200 seats used/);
  assert.match(open('fr', 3, fr.members!.seatsNoLimit!), />3 places utilisées, invitations en attente comprises · sans limite de places</);
  assert.match(open('de', 2, de.members!.seatsNoLimit!), />2 Plätze belegt, einschließlich offener Einladungen · kein Platzlimit</);
  // Without an open label (API keys), nothing is shown rather than a bogus bar.
  const value = { t: en, locale: 'en', setLocale: async () => ({ status: 'superseded', locale: 'en' }), fmt: createFormatters('en') };
  assert.equal(renderToString(createElement(I18nContext.Provider, { value },
    createElement(PlanUsage, { count: 3, limit: null, label: en.apiKeys.keysUsed, warning: 'x', testId: 'usage' }))), '');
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

async function renderTeam(path: string, name: string, props: object) {
  const { QueryClient, QueryClientProvider } = await vite.ssrLoadModule(DEPS);
  const { ToastProvider } = await vite.ssrLoadModule('/src/components/ui/Toast.tsx');
  const component = (await vite.ssrLoadModule('/src/' + path + '.tsx'))[name];
  const client = new QueryClient();
  const date = new Date().toISOString();
  client.setQueryData(['api-keys', undefined], [{
    id: 'key', name: 'Test', createdAt: date, expiresAt: new Date(Date.now() + 3600000).toISOString(),
  }]);
  const value = { t: en, locale: 'en', fmt: createFormatters('en') };
  return renderToString(createElement(I18nContext.Provider, { value },
    createElement(QueryClientProvider, { client }, createElement(ToastProvider, null, createElement(component, props)))));
}

test('disabled write access is dimmed and explained', async () => {
  const html = await renderTeam('components/api-keys/CreateKeyDialog', 'CreateKeyDialog', { readOnly: true });
  assert.match(html, /has-disabled:opacity-50/);
  assert.match(html, /subscription is inactive/);
});

test('replacement confirmation has no empty body', async () => {
  const action = { type: 'resend', invite: { email: 'a@example.test' } };
  const html = await renderTeam('components/team/InviteDialog', 'InviteDialog', { action, actor: 'owner' });
  assert.match(html, /<form/);
  assert.doesNotMatch(html, /data-modal-body/);
});

test('member rows share the desktop columns', async () => {
  const members = ['owner', 'member'].map(role => ({ id: role, email: role + '@example.test', role, joinedAt: new Date().toISOString() }));
  const html = await renderTeam('components/team/MemberList', 'MemberList', { actor: 'owner', members });
  assert.equal(html.match(/lg:grid-cols-subgrid/g)?.length, 2);
});

test('the approaching expiry is announced with the date', async () => {
  const html = await renderTeam('pages/ApiKeysPage', 'ApiKeysPage', {});
  assert.match(html, /class="sr-only">Expires soon/);
});

test('only current invitation links survive replacement and cancellation', async () => {
  const { updateLinks } = await vite.ssrLoadModule('/src/pages/MembersPage.tsx');
  const a = { id: 'a', email: 'a@example.test', inviteUrl: 'first' };
  const b = { id: 'b', email: 'b@example.test', inviteUrl: 'second' };
  const c = { ...a, id: 'c', inviteUrl: 'replacement' };
  const replaced = updateLinks({ a, b }, c.email, c);
  assert.deepEqual(replaced, { b, c });
  assert.deepEqual(updateLinks(replaced, b.email), { c });
});

test('missing session data explains why key permissions are unavailable', async () => {
  const html = await renderTeam('pages/ApiKeysPage', 'ApiKeysPage', {});
  assert.match(html, /role="alert"[^>]*>Couldn’t load your API key permissions/);
});

test('unrelated renders keep the expiry timer when its deadline has not changed', async t => {
  const { useExpiryClock } = await vite.ssrLoadModule('/src/components/team/Controls.tsx');
  const { createRoot, flushSync } = await vite.ssrLoadModule(DEPS);
  const timers = t.mock.fn(() => 1);
  const events = { addEventListener() {}, removeEventListener() {} };
  const globals = globalThis as Record<string, unknown>;
  globals.window = { ...events, HTMLIFrameElement: class {}, setTimeout: timers, clearTimeout() {} };
  const app = createRoot({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: events, ...events });
  t.after(() => { app.unmount(); delete globals.window; });
  const now = Date.now();
  const items = [{ expiresAt: new Date(now + 90_000).toISOString() }];
  function Clock() {
    useExpiryClock(items);
    return null;
  }
  flushSync(() => app.render(createElement(Clock)));
  assert.equal(timers.mock.callCount(), 1);
  t.mock.method(Date, 'now', () => now + 1000);
  flushSync(() => app.render(createElement(Clock)));
  assert.equal(timers.mock.callCount(), 1);
});
