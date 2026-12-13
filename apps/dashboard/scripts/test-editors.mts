#!/usr/bin/env tsx
/**
 * The three editors of the video page (description, transcript, chapters),
 * mounted with the page's real leave guard inside a memory router, against a
 * fake API whose saves resolve only when the test says so. The editors render
 * nothing here: their state is read and driven through the hooks they use.
 * Run with: npx tsx --test apps/dashboard/scripts/test-editors.mts
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

/* Just enough of a browser for React to mount components that render nothing. */
const listeners = new Map<string, Set<unknown>>();
const events = {
  addEventListener: (type: string, fn: unknown) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(fn);
  },
  removeEventListener: (type: string, fn: unknown) => void listeners.get(type)?.delete(fn),
};
const location = { href: '/videos/abc' };
const storage = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
};
Object.assign(globalThis, { window: { ...events, location, HTMLIFrameElement: class {} }, localStorage, IS_REACT_ACT_ENVIRONMENT: false });
const asksBeforeUnload = () => (listeners.get('beforeunload')?.size ?? 0) > 0;

/* React, React DOM and the router as the app loads them (one instance of each). */
const DEPS = 'virtual:editor-test-deps';
const deps: Plugin = {
  name: 'editor-test-deps',
  resolveId: (id) => (id === DEPS ? `\0${DEPS}` : undefined),
  load: (id) => (id === `\0${DEPS}`
    ? [
      "export { createElement, useState } from 'react';",
      "export { createRoot } from 'react-dom/client';",
      "export * as rr from 'react-router-dom';",
    ].join('\n')
    : undefined),
};

/* eslint-disable @typescript-eslint/no-explicit-any */
let vite: ViteDevServer;
let rr: any, createElement: any, useState: any, createRoot: any;
let editors: any, unsaved: any, tracks: any, leaveGuard: any, auth: any;
/* eslint-enable @typescript-eslint/no-explicit-any */

before(async () => {
  vite = await createServer({ root, logLevel: 'error', appType: 'custom', plugins: [deps], server: { middlewareMode: true, hmr: false } });
  ({ rr, createElement, useState, createRoot } = await vite.ssrLoadModule(DEPS));
  editors = await vite.ssrLoadModule('/src/components/video-detail/editor-state.ts');
  unsaved = await vite.ssrLoadModule('/src/components/video-detail/unsaved.tsx');
  tracks = await vite.ssrLoadModule('/src/components/video-detail/text-tracks.ts');
  leaveGuard = await vite.ssrLoadModule('/src/lib/leave-guard.ts');
  auth = await vite.ssrLoadModule('/src/lib/auth.ts');
});

after(async () => {
  await vite?.close();
});

const settle = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 5));
};

/** A request the fake API holds until the test answers it. */
interface Held<T> {
  body: T;
  succeed: () => Promise<void>;
  fail: () => Promise<void>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The video page reduced to its leave guard and one editor, opened from the
 * videos list (so Back leaves the page). `useEditor` runs the editor's hook and
 * returns what the test drives.
 */
async function mountPage(useEditor: () => any) {
  const view: { editor: any; guard: any; dirty: boolean } = { editor: null, guard: null, dirty: false };
  function Editor() {
    view.editor = useEditor();
    return null;
  }
  function Page() {
    const { dirty, report } = unsaved.useDirtyRegistry();
    view.guard = unsaved.useLeaveGuard(dirty);
    view.dirty = dirty;
    return createElement(unsaved.DirtyReportProvider, { value: report }, createElement(Editor));
  }
  const router = rr.createMemoryRouter(
    [{ path: '/videos', element: null }, { path: '/videos/:id', element: createElement(Page) }],
    { initialEntries: ['/videos', '/videos/abc'], initialIndex: 1 },
  );
  const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: { ...events }, ...events };
  const app = createRoot(container);
  app.render(createElement(rr.RouterProvider, { router }));
  await settle();

  const where = () => router.state.location.pathname;
  const dialogOpen = () => view.guard?.dialog != null;
  /** Back from the video page: true when the page was left. */
  const back = async () => {
    await router.navigate(-1);
    await settle();
    return where() === '/videos';
  };
  /** "Keep editing" in the confirmation. */
  const keepEditing = async () => {
    view.guard.dialog.props.onClose();
    await settle();
  };
  const unmount = () => {
    app.unmount();
    router.dispose();
  };
  return { view, where, dialogOpen, back, keepEditing, unmount };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Asserts the page holds Back with a confirmation, and "Keep editing" keeps the editor. */
async function assertBackIsHeld(page: Awaited<ReturnType<typeof mountPage>>, when: string) {
  assert.equal(page.view.dirty, true, `${when}: the page knows there are unsaved changes`);
  assert.equal(asksBeforeUnload(), true, `${when}: closing the browser tab asks too`);
  assert.equal(await page.back(), false, `${when}: Back does not leave the page`);
  assert.equal(page.dialogOpen(), true, `${when}: the confirmation is shown`);
  await page.keepEditing();
  assert.equal(page.where(), '/videos/abc');
  assert.equal(page.dialogOpen(), false);
}

/* ─── Description ────────────────────────────────────────── */

/** The description as the page holds it: the loaded text, updated when a save is accepted (like the query cache). */
async function mountDescription(initial: string) {
  const server = { stored: initial, requests: [] as Held<string>[] };
  let setLoaded: (text: string) => void = () => {};
  const page = await mountPage(() => {
    const [loaded, set] = useState(initial);
    setLoaded = set;
    return editors.useDescriptionDraft(loaded, (text: string) => new Promise<void>((resolve, reject) => {
      server.requests.push({
        body: text,
        succeed: async () => {
          server.stored = text;
          setLoaded(text);
          resolve();
          await settle();
        },
        fail: async () => {
          reject(new Error('Network error'));
          await settle();
        },
      });
    }));
  });
  return { page, server, editor: () => page.view.editor };
}

test('description: an edit undone while its save runs is still unsaved, Back asks, and the next Save sends it', async () => {
  const { page, server, editor } = await mountDescription('Hold');
  editor().edit('Sent desc');
  await settle();
  void editor().save();
  await settle();
  assert.equal(server.requests.length, 1);
  assert.equal(server.requests[0].body, 'Sent desc');

  // Undone while "Saving…" is shown: the server is about to hold "Sent desc".
  editor().edit('Hold');
  await settle();
  assert.equal(editor().unsaved, true);
  assert.equal(editor().canSave, false, 'no second save while the first one runs');
  await assertBackIsHeld(page, 'while the save runs');

  await server.requests[0].succeed();
  assert.equal(server.stored, 'Sent desc');
  assert.equal(editor().draft, 'Hold', 'the undo is kept on screen');
  assert.equal(editor().status, 'dirty');
  await assertBackIsHeld(page, 'after the save landed');

  assert.equal(editor().canSave, true);
  void editor().save();
  await settle();
  assert.equal(server.requests[1].body, 'Hold', 'the next save sends the undone text');
  await server.requests[1].succeed();
  assert.equal(server.stored, 'Hold');
  assert.equal(editor().unsaved, false);
  assert.equal(page.view.dirty, false);
  assert.equal(await page.back(), true, 'nothing left to save: Back leaves at once');
  page.unmount();
});

test('description: a save that fails after an undo leaves nothing to save; one without the undo stays unsaved', async () => {
  const undone = await mountDescription('Hold');
  undone.editor().edit('Sent desc');
  await settle();
  void undone.editor().save();
  await settle();
  undone.editor().edit('Hold');
  await settle();
  assert.equal(undone.page.view.dirty, true, 'unsaved while the save runs');
  await undone.server.requests[0].fail();
  assert.equal(undone.server.stored, 'Hold');
  assert.equal(undone.editor().status, 'error');
  assert.equal(undone.editor().unsaved, false, 'the server still holds what the editor says');
  assert.equal(undone.page.view.dirty, false);
  assert.equal(await undone.page.back(), true);
  undone.page.unmount();

  const kept = await mountDescription('Hold');
  kept.editor().edit('Sent desc');
  await settle();
  void kept.editor().save();
  await settle();
  await kept.server.requests[0].fail();
  assert.equal(kept.editor().unsaved, true);
  assert.equal(kept.editor().canSave, true, 'the edit can be saved again');
  await assertBackIsHeld(kept.page, 'after a failed save');
  kept.page.unmount();
});

/* ─── Chapters ───────────────────────────────────────────── */

const chapter = (title: string, startTime: number, endTime = startTime + 15) => ({ title, startTime, endTime });
const TWO = [chapter('Intro', 0), chapter('Middle', 15)];

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The rows as the editor sends them on Save (sorted, each chapter ending where the next starts). */
const listOf = (rows: any[]) => {
  const sorted = rows.map((r) => ({ title: r.title.trim(), startTime: tracks.startOf(r) })).sort((a: any, b: any) => a.startTime - b.startTime);
  return sorted.map((c: any, i: number) => ({ ...c, endTime: i + 1 < sorted.length ? sorted[i + 1].startTime : 120 }));
};
const titles = (rows: any[]) => rows.map((r) => r.title).sort();

/**
 * Chapters as the page holds them: a save resolves with the stored copy, and
 * the reloaded copy reaches the editor a moment later (or, with
 * `loadFirst`, a moment before the request resolves).
 */
async function mountChapters(loadFirst = false) {
  let n = 1;
  const server = { stored: { chapters: TWO, version: 'v1' }, requests: [] as Held<{ chapters: any[]; version: string | null }>[] };
  let setLoaded: (copy: { chapters: any[]; version: string | null }) => void = () => {};
  const page = await mountPage(() => {
    const [loaded, set] = useState(server.stored);
    setLoaded = set;
    return editors.useChapterDraft({
      chapters: loaded.chapters,
      version: loaded.version,
      onSave: (chapters: any[], version: string | null) => new Promise((resolve, reject) => {
        server.requests.push({
          body: { chapters, version },
          succeed: async () => {
            assert.equal(version, server.stored.version, 'saved over the stored copy');
            server.stored = { chapters, version: `v${++n}` };
            if (loadFirst) {
              setLoaded(server.stored);
              await settle();
            }
            resolve(server.stored);
            await settle();
            if (!loadFirst) {
              setLoaded(server.stored);
              await settle();
            }
          },
          fail: async () => {
            reject(new Error('Network error'));
            await settle();
          },
        });
      }),
    });
  });
  const editor = () => page.view.editor;
  const edit = async (update: (rows: any[]) => any[]) => {
    editor().dispatch({ type: 'edit', update });
    await settle();
  };
  const save = async () => {
    void editor().save(listOf(editor().draft.rows));
    await settle();
  };
  return { page, server, editor, edit, save };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* eslint-disable @typescript-eslint/no-explicit-any */
const addThird = (rows: any[]) => [...rows, { ...tracks.newChapterRow(45), title: 'Removed during save' }];
const removeThird = (rows: any[]) => rows.filter((r) => r.title !== 'Removed during save');
/* eslint-enable @typescript-eslint/no-explicit-any */

for (const loadFirst of [false, true]) {
  const order = loadFirst ? 'copy loaded before the request resolves' : 'request resolves before the copy is loaded';

  test(`chapters (${order}): a row removed while its save runs is still unsaved, Back asks, and the next Save sends the removal`, async () => {
    const { page, server, editor, edit, save } = await mountChapters(loadFirst);
    await edit(addThird);
    await save();
    assert.equal(server.requests[0].body.chapters.length, 3);

    await edit(removeThird);
    assert.equal(editor().unsaved, true, 'the server is about to hold three chapters');
    assert.equal(editor().canSave, false, 'no second save while the first one runs');
    await assertBackIsHeld(page, 'while the save runs');

    await server.requests[0].succeed();
    assert.equal(server.stored.chapters.length, 3);
    assert.deepEqual(titles(editor().draft.rows), ['Intro', 'Middle'], 'the removal is kept on screen');
    assert.equal(editor().draft.conflict, null, 'this editor\'s own save is no change from elsewhere');
    assert.equal(editor().status, 'dirty');
    await assertBackIsHeld(page, 'after the save landed');

    assert.equal(editor().canSave, true);
    await save();
    assert.equal(server.requests[1].body.version, server.stored.version, 'sent over the copy just stored');
    assert.deepEqual(server.requests[1].body.chapters.map((c: { title: string }) => c.title), ['Intro', 'Middle']);
    await server.requests[1].succeed();
    assert.deepEqual(server.stored.chapters.map((c: { title: string }) => c.title), ['Intro', 'Middle']);
    assert.equal(editor().unsaved, false);
    assert.equal(await page.back(), true, 'nothing left to save: Back leaves at once');
    page.unmount();
  });
}

test('chapters: a save that fails after the row was removed again leaves nothing to save', async () => {
  const { page, server, editor, edit, save } = await mountChapters();
  await edit(addThird);
  await save();
  await edit(removeThird);
  assert.equal(page.view.dirty, true);
  await server.requests[0].fail();
  assert.equal(server.stored.chapters.length, 2);
  assert.equal(editor().status, 'error');
  assert.equal(editor().unsaved, false, 'the server still holds the two chapters on screen');
  assert.equal(page.view.dirty, false);
  assert.equal(await page.back(), true);
  page.unmount();

  const kept = await mountChapters();
  await kept.edit(addThird);
  await kept.save();
  await kept.server.requests[0].fail();
  assert.equal(kept.editor().unsaved, true, 'without the undo the added chapter is still to save');
  assert.equal(kept.editor().canSave, true);
  await assertBackIsHeld(kept.page, 'after a failed save');
  kept.page.unmount();
});

/* ─── Transcript ─────────────────────────────────────────── */

const transcriptOf = (a: string, b: string) => ({
  language: 'en',
  duration: 10,
  text: `${a} ${b}`,
  segments: [
    { id: 0, start: 0, end: 4, text: a, words: [{ word: a, start: 0, end: 4 }] },
    { id: 1, start: 4, end: 8, text: b },
  ],
});

/* eslint-disable @typescript-eslint/no-explicit-any */
/** The transcript as the page holds it: a save resolves with the version stored, the copy is reloaded a moment later. */
async function mountTranscript() {
  let n = 1;
  const server = { stored: { transcript: transcriptOf('Line A', 'Line B'), version: 'v1' }, requests: [] as Held<{ transcript: any; version: string | null }>[] };
  let setLoaded: (copy: { transcript: any; version: string | null }) => void = () => {};
  const page = await mountPage(() => {
    const [loaded, set] = useState(server.stored);
    setLoaded = set;
    return editors.useTranscriptDrafts({
      transcript: loaded.transcript,
      version: loaded.version,
      onSave: (transcript: any, version: string | null) => new Promise((resolve, reject) => {
        server.requests.push({
          body: { transcript, version },
          succeed: async () => {
            assert.equal(version, server.stored.version, 'saved over the stored copy');
            server.stored = { transcript, version: `v${++n}` };
            resolve({ version: server.stored.version });
            await settle();
            setLoaded(server.stored);
            await settle();
          },
          fail: async () => {
            reject(new Error('Network error'));
            await settle();
          },
        });
      }),
    });
  });
  const editor = () => page.view.editor;
  /** The segment as the editor's props hold it (the copy loaded last). */
  const segment = (id: number) => server.stored.transcript.segments.find((s: any) => s.id === id);
  const type = async (id: number, text: string) => {
    editor().type(segment(id), text);
    await settle();
  };
  const save = async () => {
    void editor().save();
    await settle();
  };
  const textOf = (copy: any, id: number) => copy.segments.find((s: any) => s.id === id).text;
  return { page, server, editor, type, save, textOf };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

test('transcript: a line restored while its save runs is still unsaved, Back asks, and the next Save sends it', async () => {
  const { page, server, editor, type, save, textOf } = await mountTranscript();
  await type(0, 'Sent line');
  await save();
  assert.equal(textOf(server.requests[0].body.transcript, 0), 'Sent line');

  await type(0, 'Line A');
  assert.equal(editor().stateOf(0), 'edited', 'the server is about to hold "Sent line"');
  assert.equal(editor().unsaved, true);
  assert.equal(editor().canSave, false, 'no second save while the first one runs');
  await assertBackIsHeld(page, 'while the save runs');

  await server.requests[0].succeed();
  assert.equal(textOf(server.stored.transcript, 0), 'Sent line');
  assert.equal(editor().valueOf(server.stored.transcript.segments[0]), 'Line A', 'the restored text is kept on screen');
  assert.equal(editor().stateOf(0), 'edited', 'not shown as changed elsewhere');
  assert.equal(editor().conflicts, 0);
  await assertBackIsHeld(page, 'after the save landed');

  assert.equal(editor().canSave, true);
  await save();
  assert.equal(server.requests[1].body.version, server.stored.version, 'sent over the copy just stored');
  assert.equal(textOf(server.requests[1].body.transcript, 0), 'Line A', 'the next save sends the restored text');
  assert.equal(textOf(server.requests[1].body.transcript, 1), 'Line B');
  await server.requests[1].succeed();
  assert.equal(textOf(server.stored.transcript, 0), 'Line A');
  assert.equal(editor().unsaved, false);
  assert.equal(await page.back(), true, 'nothing left to save: Back leaves at once');
  page.unmount();
});

test('transcript: a save that fails after the line was restored leaves nothing to save', async () => {
  const { page, server, editor, type, save, textOf } = await mountTranscript();
  await type(0, 'Sent line');
  await save();
  await type(0, 'Line A');
  assert.equal(page.view.dirty, true);
  await server.requests[0].fail();
  assert.equal(textOf(server.stored.transcript, 0), 'Line A');
  assert.equal(editor().state, 'error');
  assert.equal(editor().unsaved, false, 'the server still holds the text on screen');
  assert.equal(page.view.dirty, false);
  assert.equal(await page.back(), true);
  page.unmount();

  const kept = await mountTranscript();
  await kept.type(0, 'Sent line');
  await kept.save();
  await kept.server.requests[0].fail();
  assert.equal(kept.editor().unsaved, true, 'without the undo the line is still to save');
  assert.equal(kept.editor().canSave, true);
  await assertBackIsHeld(kept.page, 'after a failed save');
  kept.page.unmount();
});

/* ─── Organization switch and sign-out ───────────────────── */

/*
 * The organization switcher and the account menu run their action through
 * `confirmLeave`: the switch stores the new organization's session, sign-out
 * clears it, then both load another page. With unsaved edits the page asks
 * before either side effect. These run last: agreeing marks the page as left.
 */

/** What the organization switcher does once the switch is answered. */
const switchOrg = () => {
  auth.setToken('session-of-the-other-org');
  leaveGuard.leavePage('/videos');
};
const signOut = () => auth.logout();
const session = () => localStorage.getItem(auth.TOKEN_KEY);

test('org switch and sign-out without unsaved edits run at once', async () => {
  const { page } = await mountDescription('Hold');
  localStorage.setItem(auth.TOKEN_KEY, 'current-session');
  location.href = '/videos/abc';
  leaveGuard.confirmLeave(switchOrg);
  await settle();
  assert.equal(page.dialogOpen(), false);
  assert.equal(session(), 'session-of-the-other-org');
  assert.equal(location.href, '/videos');
  leaveGuard.confirmLeave(signOut);
  await settle();
  assert.equal(session(), null);
  assert.equal(location.href, '/login');
  page.unmount();
});

test('org switch and sign-out with unsaved edits ask first; "Keep editing" keeps the session and the edits', async () => {
  const { page, server, editor } = await mountDescription('Hold');
  localStorage.setItem(auth.TOKEN_KEY, 'current-session');
  location.href = '/videos/abc';
  editor().edit('Unsaved text');
  await settle();
  assert.equal(page.view.dirty, true);

  for (const [what, action] of [['switch', switchOrg], ['sign-out', signOut]] as const) {
    leaveGuard.confirmLeave(action);
    await settle();
    assert.equal(page.dialogOpen(), true, `${what}: the confirmation is shown`);
    assert.equal(session(), 'current-session', `${what}: the session is untouched while asking`);
    assert.equal(location.href, '/videos/abc');
    await page.keepEditing();
    assert.equal(page.dialogOpen(), false);
    assert.equal(session(), 'current-session', `${what}: cancelled, the session is kept`);
    assert.equal(location.href, '/videos/abc', `${what}: cancelled, the page stays`);
    assert.equal(editor().draft, 'Unsaved text', `${what}: cancelled, the edits are kept`);
    assert.equal(page.view.dirty, true);
  }
  assert.equal(server.requests.length, 0, 'nothing was saved behind the user');
  page.unmount();

  // Agreeing switches; the browser's own prompt does not ask a second time.
  const switching = await mountDescription('Hold');
  switching.editor().edit('Unsaved text');
  await settle();
  leaveGuard.confirmLeave(switchOrg);
  await settle();
  assert.equal(session(), 'current-session');
  switching.page.view.guard.dialog.props.onConfirm();
  await settle();
  assert.equal(session(), 'session-of-the-other-org', 'agreed: the new session is stored');
  assert.equal(location.href, '/videos');
  let prevented = false;
  for (const onBeforeUnload of listeners.get('beforeunload') ?? []) {
    (onBeforeUnload as (e: unknown) => void)({ preventDefault: () => { prevented = true; }, returnValue: undefined });
  }
  assert.equal(prevented, false, 'no second prompt from the browser once the user agreed');
  switching.page.unmount();

  const signingOut = await mountDescription('Hold');
  signingOut.editor().edit('Unsaved text');
  await settle();
  leaveGuard.confirmLeave(signOut);
  await settle();
  assert.equal(session(), 'session-of-the-other-org');
  signingOut.page.view.guard.dialog.props.onConfirm();
  await settle();
  assert.equal(session(), null, 'agreed: signed out');
  assert.equal(location.href, '/login');
  signingOut.page.unmount();

  // The page no longer asks once it is gone.
  localStorage.setItem(auth.TOKEN_KEY, 'current-session');
  leaveGuard.confirmLeave(signOut);
  assert.equal(session(), null);
});
