#!/usr/bin/env tsx
/**
 * Settings writes: bound to the organization they were edited in, edits made
 * during a save kept, an incomplete colour never saved, failed reads never
 * passed off as settings, and actions outside the page confirmed first.
 * Run with: npx tsx --test apps/dashboard/scripts/test-settings-safety.mts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPalette } from './palette.mjs';

// Vite's `define` in the app; the same values here, read from src/palette.css.
(globalThis as Record<string, unknown>).__HOVOD_PALETTE__ = readPalette();

/* A browser-like session store and network for lib/api.ts and lib/auth.ts. */
const store = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
g.window = { location: { href: '/settings', pathname: '/settings', search: '' }, dispatchEvent: () => true };
const sent: { url: string; init: RequestInit }[] = [];
g.fetch = async (url: string, init: RequestInit) => {
  sent.push({ url, init });
  return new Response(JSON.stringify({ data: { ok: true } }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const { api, ApiError, SESSION_CHANGED_CODE } = await import('../src/lib/api.js');
const { currentIdentity, TOKEN_KEY } = await import('../src/lib/auth.js');
const { confirmLeave, setLeaveAsker, isLeavingPage, leavePage } = await import('../src/lib/leave-guard.js');
const { initialSettingsState, settingsLoaded, settingsLoadFailed } = await import('../src/lib/settings-state.js');
const { brandingForm, settleBranding, settleDraft, withHexText, withPickedColor } = await import('../src/components/settings/rules.js');
const { DEFAULT_ORG_ACCENT } = await import('../src/lib/accent.js');

/** An unsigned token with the claims the dashboard reads (the API verifies the signature, not these tests). */
function token(sub: string, org: string, iat = 1): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64({ sub, org, tv: 0, iat, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

/* ─── Writes bound to the organization they were edited in ─── */

test('a write bound to organization A is never sent once the session is organization B', async (t) => {
  store.set(TOKEN_KEY, token('u1', 'orgA'));
  const bound = currentIdentity();
  assert.deepEqual(bound, { userId: 'u1', orgId: 'orgA' });

  // The switcher (or another tab) stored B's session; the page still shows A's draft.
  store.set(TOKEN_KEY, token('u1', 'orgB'));
  sent.length = 0;
  await assert.rejects(
    api('/v1/settings', { method: 'PATCH', body: JSON.stringify({ primaryColor: '#dc2626' }), session: bound }),
    (err: unknown) => err instanceof ApiError && err.code === SESSION_CHANGED_CODE,
  );
  await assert.rejects(api('/v1/settings/logo', { method: 'DELETE', session: bound }), ApiError);
  assert.equal(sent.length, 0, 'nothing reaches the API');

  // Another account in the same organization is refused too, and so is a signed-out session.
  store.set(TOKEN_KEY, token('u2', 'orgA'));
  await assert.rejects(api('/v1/auth/me', { method: 'PATCH', body: '{}', session: bound }), ApiError);
  store.delete(TOKEN_KEY);
  await assert.rejects(api('/v1/auth/me', { method: 'PATCH', body: '{}', session: bound }), ApiError);
  assert.equal(sent.length, 0);

  // A refreshed token for the same account and organization (password change) still saves.
  const now = Date.now();
  const refreshed = token('u1', 'orgA', 2);
  store.set(TOKEN_KEY, refreshed);
  t.mock.method(Date, 'now', () => now + 2000);
  await api('/v1/settings', { method: 'PATCH', body: '{}', session: bound });
  assert.equal(sent.length, 1);
  assert.equal((sent[0]!.init.headers as Record<string, string>).Authorization, `Bearer ${refreshed}`);
  assert.ok(!('session' in (sent[0]!.init.headers as object)));
});

test('a switch, a new organization or a sign-out waits for the page to agree, then skips the browser prompt', () => {
  let ran = 0;
  confirmLeave(() => { ran += 1; });
  assert.equal(ran, 1, 'nothing unsaved: runs at once');

  const asked: (() => void)[] = [];
  const unregister = setLeaveAsker((proceed) => asked.push(proceed));
  confirmLeave(() => { ran += 1; });
  assert.equal(ran, 1, 'unsaved edits: nothing happens before the answer (Cancel = never)');
  assert.equal(asked.length, 1);
  assert.equal(isLeavingPage(), false, 'the browser prompt still guards a cancelled switch');
  asked[0]!();
  assert.equal(ran, 2, 'Discard runs it');
  unregister();
  confirmLeave(() => { ran += 1; });
  assert.equal(ran, 3, 'the page left: no more asking');

  leavePage('/videos');
  assert.equal(isLeavingPage(), true, 'leaving on purpose does not prompt twice');
  assert.equal((g.window as { location: { href: string } }).location.href, '/videos');
});

/* ─── Edits made during a save ──────────────────────────────── */

test('a save drops only what it sent: edits made meanwhile stay unsaved', () => {
  // Organization tab: only the transcribe switch was sent; chapters and the name changed during the request.
  const draft = { name: 'Second', aiAutoTranscribe: false, aiAutoChapter: false };
  assert.deepEqual(settleDraft(draft, { aiAutoTranscribe: false }), { name: 'Second', aiAutoChapter: false });
  // The name typed during the request differs from the one sent: kept.
  assert.deepEqual(settleDraft({ name: 'Second' }, { name: 'First' }), { name: 'Second' });
  assert.deepEqual(settleDraft({ name: 'First' }, { name: 'First' }), {});

  // Branding: red was saved, green picked during the request.
  const saved = { primaryColor: '#dc2626', theme: 'dark' as const };
  const during = withPickedColor({ primaryColor: '#dc2626' }, '#16a34a');
  const after = settleBranding(during, { primaryColor: '#dc2626' });
  assert.equal(after.primaryColor, '#16a34a');
  const form = brandingForm(saved, after);
  assert.equal(form.dirty, true, 'green is still an unsaved change');
  assert.deepEqual(form.changes, { primaryColor: '#16a34a' });

  // Nothing changed meanwhile: the draft is empty again.
  assert.deepEqual(settleBranding({ primaryColor: '#dc2626', theme: 'light' }, { primaryColor: '#dc2626', theme: 'light' }), {});
  assert.deepEqual(settleBranding({ primaryColor: '#dc2626', hexText: '#dc2626' }, { primaryColor: '#dc2626' }), {});
});

/* ─── An incomplete hex colour ─────────────────────────────── */

test('an incomplete hex value blocks Save and never sends the previous colour', () => {
  const saved = { primaryColor: DEFAULT_ORG_ACCENT, theme: 'dark' as const };

  // Red picked, then the field replaced with #abc.
  const red = withPickedColor({}, '#dc2626');
  const partial = withHexText(red, '#abc')!;
  const form = brandingForm(saved, partial);
  assert.equal(form.hexText, '#abc');
  assert.equal(form.hexInvalid, true);
  assert.equal(form.canSave, false, 'Save stays disabled');
  assert.equal(form.primaryColor, '#dc2626', 'the preview keeps the last complete colour');

  // Same colour as saved: #abc typed on a clean screen is still an unsaved change (leaving asks).
  const clean = brandingForm({ primaryColor: '#dc2626', theme: 'dark' }, withHexText({}, '#abc')!);
  assert.equal(clean.dirty, true);
  assert.equal(clean.canSave, false);
  assert.deepEqual(clean.changes, {}, 'nothing would be sent');

  // Completing it makes it the colour.
  const full = brandingForm(saved, withHexText(partial, '#abcdef')!);
  assert.deepEqual(full.changes, { primaryColor: '#abcdef' });
  assert.equal(full.canSave, true);

  // A preset or Revert resets the field's text.
  assert.equal(brandingForm(saved, withPickedColor(partial, '#16a34a')).hexText, '#16a34a');
  assert.equal(brandingForm(saved, {}).hexText, '', 'Revert: the default shows as an empty field');
  // A theme change, then Revert, leaves no stale text behind.
  assert.equal(brandingForm(saved, {}).hexInvalid, false);

  // An empty field means the Hovod default, never a hidden earlier choice.
  const cleared = brandingForm({ primaryColor: '#dc2626', theme: 'dark' }, withHexText({}, '')!);
  assert.deepEqual(cleared.changes, { primaryColor: DEFAULT_ORG_ACCENT });
  assert.equal(cleared.canSave, true);

  // Input that is not a colour in progress is ignored.
  assert.equal(withHexText({}, 'red'), null);
});

/* ─── Failed reads ─────────────────────────────────────────── */

test('a failed read keeps the last known settings and never passes defaults off as real', () => {
  const defaults = { primaryColor: DEFAULT_ORG_ACCENT, theme: 'dark' as const, logoUrl: null, aiAutoTranscribe: true, aiAutoChapter: true };
  const first = initialSettingsState(defaults, true);
  assert.equal(first.loaded, false);

  const failedFirst = settingsLoadFailed(first);
  assert.deepEqual({ loading: failedFirst.loading, loaded: failedFirst.loaded, error: failedFirst.error }, { loading: false, loaded: false, error: true },
    'the defaults are not editable as if they were the settings');

  const green = { ...defaults, primaryColor: '#16a34a' };
  const loaded = settingsLoaded(failedFirst, green);
  assert.equal(loaded.loaded, true);
  assert.equal(loaded.error, false);

  const refreshFailed = settingsLoadFailed(loaded);
  assert.equal(refreshFailed.settings.primaryColor, '#16a34a', 'not reverted to the default accent');
  assert.equal(refreshFailed.loaded, true);
  assert.equal(refreshFailed.error, true);

  // A write's response is the stored state, whatever a later read does.
  const afterWrite = settingsLoaded(refreshFailed, { ...green, logoUrl: 'https://cdn.example.test/logo.png' });
  assert.equal(afterWrite.settings.logoUrl, 'https://cdn.example.test/logo.png');
  assert.equal(afterWrite.error, false);
});
