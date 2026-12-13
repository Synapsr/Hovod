/**
 * Language switching: last choice wins, nothing is remembered or saved for a
 * language that never appeared, account writes are serialized.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocaleLoader, en, type LocaleModuleLoader } from '../src/lib/i18n/loader.ts';
import type { Locale } from '../src/lib/i18n/locales.ts';
import {
  chooseLocale,
  createAccountLocaleQueue,
  createLocaleRuntime,
  type AccountLocaleSaveResult,
} from '../src/lib/i18n/switcher.ts';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** A provider stand-in: what is on screen, in browser storage and announced. */
function harness(initial: Locale, load: (locale: Locale) => Promise<string>) {
  const seen = { rendered: [] as Locale[], stored: [] as Locale[], announced: [] as Locale[] };
  const runtime = createLocaleRuntime<string>({
    load,
    initial,
    render: (locale) => seen.rendered.push(locale),
    announce: (locale) => seen.announced.push(locale),
    store: (locale) => seen.stored.push(locale),
  });
  return { runtime, seen };
}

/** An account whose writes are applied in arrival order, with controllable timing. */
function fakeAccount() {
  const server = { locale: null as Locale | null, sent: [] as Locale[] };
  const gates: { locale: Locale; applied: ReturnType<typeof deferred>; response: ReturnType<typeof deferred> }[] = [];
  let hold = false;
  const save = async (locale: Locale) => {
    server.sent.push(locale);
    if (!hold) {
      server.locale = locale;
      return;
    }
    const gate = { locale, applied: deferred(), response: deferred() };
    gates.push(gate);
    await gate.applied.promise;
    server.locale = locale;
    await gate.response.promise;
  };
  return { server, save, gates, holdWrites: (on: boolean) => { hold = on; } };
}

test('A → B → A with B still loading ends on A: B is never shown, remembered or announced', async () => {
  const fr = deferred<string>();
  const { runtime, seen } = harness('pl', (locale) => (locale === 'fr' ? fr.promise : Promise.resolve(locale)));

  const toFrench = runtime.setLocale('fr');
  const backToPolish = await runtime.setLocale('pl');
  assert.deepEqual(backToPolish, { status: 'shown', locale: 'pl' });
  fr.resolve('fr');
  assert.deepEqual(await toFrench, { status: 'superseded', locale: 'fr' });

  assert.equal(runtime.locale, 'pl');
  assert.deepEqual(seen.rendered, ['pl']);
  assert.deepEqual(seen.stored, ['pl'], 'the explicit choice is remembered, French never');
  assert.deepEqual(seen.announced, [], 'Polish never left the screen: nothing to announce');
});

test('A → B → C with B and C loading: whichever finishes last, C is shown', async () => {
  const loads = new Map<Locale, ReturnType<typeof deferred<string>>>([['fr', deferred()], ['de', deferred()]]);
  const { runtime, seen } = harness('en', (locale) => loads.get(locale)!.promise);
  const b = runtime.setLocale('fr');
  const c = runtime.setLocale('de');
  loads.get('de')!.resolve('de');
  assert.equal((await c).status, 'shown');
  loads.get('fr')!.resolve('fr');
  assert.equal((await b).status, 'superseded');
  assert.deepEqual(seen.rendered, ['de']);
  assert.deepEqual(seen.stored, ['de']);
  assert.deepEqual(seen.announced, ['de']);
});

test('a rejected chunk keeps the current language: nothing stored, saved or announced, and a retry works', async () => {
  // The real loader, with a chunk that fails once (a deploy replaced it, or the network dropped).
  let attempts = 0;
  const loader = createLocaleLoader({
    './messages/fr/index.ts': (async () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Failed to fetch dynamically imported module');
      return { default: { common: { save: 'Enregistrer' } } };
    }) as LocaleModuleLoader,
  });
  const { runtime, seen } = harness('en', async (locale) => (await loader(locale)).common.save);
  const account = fakeAccount();
  const queue = createAccountLocaleQueue();
  const failures: { locale: Locale; retry: () => void }[] = [];
  const savedOnAccount: Locale[] = [];
  const deps = {
    setLocale: (locale: Locale) => runtime.setLocale(locale),
    onFailed: (locale: Locale, retry: () => void) => failures.push({ locale, retry }),
    queue,
    save: account.save,
  };
  const target = { userId: 'u1', saved: null, onSaved: (_: string, locale: Locale) => savedOnAccount.push(locale) };

  const result = await chooseLocale('fr', deps, target);
  await flush();
  assert.equal(result.status, 'failed');
  assert.equal(runtime.locale, 'en');
  assert.deepEqual(seen, { rendered: [], stored: [], announced: [] });
  assert.deepEqual(account.server.sent, [], 'no account write for a language that never appeared');
  assert.equal(failures.length, 1);
  assert.equal(failures[0]!.locale, 'fr');

  failures[0]!.retry();
  await flush();
  assert.equal(runtime.locale, 'fr');
  assert.deepEqual(seen.rendered, ['fr']);
  assert.deepEqual(seen.stored, ['fr']);
  assert.deepEqual(seen.announced, ['fr']);
  assert.deepEqual(account.server.sent, ['fr']);
  assert.deepEqual(savedOnAccount, ['fr']);
  assert.equal(failures.length, 1, 'the retry succeeded: no second error');
  assert.equal(en.common.save, 'Save');
});

test('a failed load that a later choice already replaced reports nothing', async () => {
  const fr = deferred<string>();
  const { runtime, seen } = harness('en', (locale) => (locale === 'fr' ? fr.promise : Promise.resolve(locale)));
  const failures: Locale[] = [];
  const deps = {
    setLocale: (locale: Locale) => runtime.setLocale(locale),
    onFailed: (locale: Locale) => failures.push(locale),
    queue: createAccountLocaleQueue(),
    save: async () => {},
  };
  const first = chooseLocale('fr', deps);
  await chooseLocale('de', deps);
  fr.reject(new Error('offline'));
  assert.equal((await first).status, 'superseded');
  assert.deepEqual(failures, []);
  assert.deepEqual(seen.stored, ['de']);
});

for (const where of ['auth and watch pages (no account)', 'account dialog']) {
  test(`A → B → A in the ${where}: the account, if any, ends on A`, async () => {
    const fr = deferred<string>();
    const { runtime, seen } = harness('pl', (locale) => (locale === 'fr' ? fr.promise : Promise.resolve(locale)));
    const account = fakeAccount();
    const deps = {
      setLocale: (locale: Locale) => runtime.setLocale(locale),
      onFailed: () => assert.fail('nothing failed'),
      queue: createAccountLocaleQueue(),
      save: account.save,
    };
    // An account that never chose a language: re-picking the one on screen saves it.
    const target = where === 'account dialog' ? { userId: 'u1', saved: null } : undefined;
    const b = chooseLocale('fr', deps, target);
    await chooseLocale('pl', deps, target);
    fr.resolve('fr');
    await b;
    await flush();
    assert.equal(runtime.locale, 'pl');
    assert.deepEqual(seen.stored, ['pl']);
    assert.deepEqual(account.server.sent, target ? ['pl'] : []);
    assert.equal(account.server.locale, target ? 'pl' : null);
  });
}

test('account writes: a delayed first write cannot overwrite the last choice', async () => {
  const account = fakeAccount();
  const queue = createAccountLocaleQueue();
  account.holdWrites(true);
  const fr = queue.request('u1', 'fr', null, account.save);
  const es = queue.request('u1', 'es', null, account.save);
  const de = queue.request('u1', 'de', null, account.save);
  await flush();
  assert.deepEqual(account.server.sent, ['fr'], 'one write at a time');
  assert.deepEqual(await es, { status: 'superseded', locale: 'es' }, 'a choice replaced while waiting is never sent');

  account.holdWrites(false);
  account.gates[0]!.applied.resolve();
  account.gates[0]!.response.resolve();
  assert.deepEqual(await fr, { status: 'superseded', locale: 'fr' });
  assert.deepEqual(await de, { status: 'saved', locale: 'de' });
  assert.deepEqual(account.server.sent, ['fr', 'de']);
  assert.equal(account.server.locale, 'de');
});

test('account writes: a delayed first response does not let a stale value land last', async () => {
  const account = fakeAccount();
  const queue = createAccountLocaleQueue();
  const onSaved: Locale[] = [];
  const track = (p: Promise<AccountLocaleSaveResult>) => p.then((r) => { if (r.status === 'saved') onSaved.push(r.locale); return r; });
  account.holdWrites(true);
  const fr = track(queue.request('u1', 'fr', null, account.save));
  await flush();
  account.gates[0]!.applied.resolve(); // the server stored French, its response is still on the way
  await flush();
  const es = track(queue.request('u1', 'es', null, account.save));
  await flush();
  assert.deepEqual(account.server.sent, ['fr'], 'Spanish waits for the French response');

  account.holdWrites(false);
  account.gates[0]!.response.resolve();
  assert.equal((await fr).status, 'superseded');
  assert.equal((await es).status, 'saved');
  assert.equal(account.server.locale, 'es');
  assert.deepEqual(onSaved, ['es'], 'only the latest choice updates the cached account');
});

test('account writes: a failed save, then another choice', async () => {
  const queue = createAccountLocaleQueue();
  const sent: Locale[] = [];
  let fail = true;
  const save = async (locale: Locale) => {
    sent.push(locale);
    if (fail) throw new Error('503');
  };
  const first = await queue.request('u1', 'fr', null, save);
  assert.equal(first.status, 'failed');
  fail = false;
  assert.deepEqual(await queue.request('u1', 'es', null, save), { status: 'saved', locale: 'es' });
  assert.deepEqual(sent, ['fr', 'es']);
});

test('account writes: a failed save with a newer choice waiting goes on with the newer one', async () => {
  const queue = createAccountLocaleQueue();
  const gate = deferred();
  const sent: Locale[] = [];
  const save = async (locale: Locale) => {
    sent.push(locale);
    if (locale === 'fr') {
      await gate.promise;
      throw new Error('503');
    }
  };
  const fr = queue.request('u1', 'fr', null, save);
  const es = queue.request('u1', 'es', null, save);
  gate.resolve();
  assert.equal((await fr).status, 'superseded');
  assert.equal((await es).status, 'saved');
  assert.deepEqual(sent, ['fr', 'es']);
});

test('account writes: skipped when they change nothing, shared when already in flight, separate per user', async () => {
  const queue = createAccountLocaleQueue();
  const sent: string[] = [];
  const gate = deferred();
  const save = (user: string) => async (locale: Locale) => { sent.push(`${user}:${locale}`); await gate.promise; };

  assert.deepEqual(await queue.request('u1', 'fr', 'fr', save('u1')), { status: 'unchanged', locale: 'fr' });

  const a = queue.request('u1', 'de', 'fr', save('u1'));
  const b = queue.request('u1', 'es', 'fr', save('u1'));
  const c = queue.request('u1', 'de', 'fr', save('u1')); // back to the one in flight
  const other = queue.request('u2', 'it', null, save('u2'));
  await flush();
  assert.deepEqual(sent, ['u1:de', 'u2:it'], 'another account is not held back');
  assert.equal((await b).status, 'superseded');
  gate.resolve();
  assert.deepEqual(await a, { status: 'saved', locale: 'de' });
  assert.deepEqual(await c, { status: 'saved', locale: 'de' });
  assert.equal((await other).status, 'saved');
  assert.deepEqual(sent, ['u1:de', 'u2:it'], 'Spanish was dropped and German sent once');

  // Back to the saved language while a different write is in flight: it must be sent.
  const gate2 = deferred();
  const sent2: Locale[] = [];
  const save2 = async (locale: Locale) => { sent2.push(locale); if (locale === 'nl') await gate2.promise; };
  const nl = queue.request('u3', 'nl', 'fr', save2);
  const fr = queue.request('u3', 'fr', 'fr', save2);
  gate2.resolve();
  assert.equal((await nl).status, 'superseded');
  assert.equal((await fr).status, 'saved');
  assert.deepEqual(sent2, ['nl', 'fr']);
});
