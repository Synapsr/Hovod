#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-text-tracks.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chapterDraftCanSave,
  chapterDraftReducer,
  chapterDraftUnsaved,
  cleanCueInput,
  cleanCueText,
  draftsAfterSave,
  initChapterDraft,
  newChapterRow,
  newChapterStart,
  parseTimecode,
  sameChapters,
  saveLanded,
  segmentState,
  startOf,
  type ChapterDraft,
  type ChapterRow,
} from '../src/components/video-detail/text-tracks.js';

test('typing cannot produce text that breaks the subtitles file', () => {
  assert.equal(cleanCueInput('one\n\ntwo'), 'one\ntwo', 'blank line');
  assert.equal(cleanCueInput('one\n  \t\n\ntwo'), 'one\ntwo', 'whitespace-only line');
  assert.equal(cleanCueInput('a --> b ---> c'), 'a -> b -> c');
  assert.equal(cleanCueInput('bell\u0007 nul\u0000'), 'bell  nul ');
  assert.equal(cleanCueInput('windows\r\nline'), 'windows\nline');
  // A single line break can still be typed at the end, before the next word.
  assert.equal(cleanCueInput('first\n'), 'first\n');
});

test('saved cue text is trimmed, one line per line, nothing empty', () => {
  assert.equal(cleanCueText('  hello   world \n\n  next  '), 'hello world\nnext');
  assert.equal(cleanCueText(' \n \n'), '');
  assert.equal(cleanCueText('3 > 2 & 1 < 2'), '3 > 2 & 1 < 2');
});

test('drafts typed while a save runs are kept after it, over what it stored', () => {
  const sent = { 1: { text: 'saved text', base: 'old 1' }, 2: { text: 'also saved', base: 'old 2' } };
  const current = {
    1: { text: 'saved text', base: 'old 1' },
    2: { text: 'also saved, then more', base: 'old 2' },
    3: { text: 'new while saving', base: 'old 3' },
  };
  assert.deepEqual(draftsAfterSave(current, sent), {
    2: { text: 'also saved, then more', base: 'also saved' },
    3: { text: 'new while saving', base: 'old 3' },
  });
  assert.deepEqual(draftsAfterSave(sent, sent), {});
  // The kept draft is an edit over the stored text, not a conflict with it.
  assert.equal(segmentState('also saved', { text: 'also saved, then more', base: 'also saved' }), 'edited');
});

test('a line changed in another tab is never overwritten unseen', () => {
  const draft = { text: 'mine', base: 'original' };
  assert.equal(segmentState('original', undefined), 'clean');
  assert.equal(segmentState('original', draft), 'edited');
  // Saved elsewhere while this tab edits the same line: the user must choose.
  assert.equal(segmentState('theirs', draft), 'conflict');
  // Saved elsewhere, and this tab has no change of its own on that line: theirs is shown.
  assert.equal(segmentState('theirs', { text: 'original ', base: 'original' }), 'stale');
  // Both tabs typed the same thing: nothing to choose.
  assert.equal(segmentState('mine', draft), 'clean');
  // This tab's own save landing is not a change from elsewhere.
  assert.equal(segmentState('mine, saving', { text: 'mine, then more', base: 'original' }, 'mine, saving'), 'edited');
  // "Keep mine" moves the draft onto their text: an edit again, saved knowingly.
  assert.equal(segmentState('theirs', { text: 'mine', base: 'theirs' }), 'edited');
});

test('timecodes', () => {
  assert.equal(parseTimecode('75'), 75);
  assert.equal(parseTimecode('75.5'), 75.5);
  assert.equal(parseTimecode('1:15'), 75);
  assert.equal(parseTimecode('0:01:15'), 75);
  assert.equal(parseTimecode('1:75'), null);
  assert.equal(parseTimecode('abc'), null);
  assert.equal(parseTimecode(''), null);
});

const row = (start: string, title: string, exact?: number): ChapterRow => ({ key: Math.random(), start, title, exact });

test('a loaded sub-second start is kept until the time is retyped', () => {
  assert.equal(startOf(row('0:10', 'Intro', 10.5)), 10.5);
  // Retyping the time drops `exact` (the editor does it on every time edit).
  assert.equal(startOf(row('0:10', 'Intro')), 10);
});

test('chapter lists compare whatever the order, with sub-second starts', () => {
  const loaded = [
    { title: 'B', startTime: 10.8, endTime: 20 },
    { title: 'A', startTime: 10.2, endTime: 10.8 },
  ];
  const rows = [row('0:10', 'A', 10.2), row('0:10', 'B', 10.8)];
  assert.ok(sameChapters(rows, loaded), 'same chapters in another order');
  assert.ok(!sameChapters([row('0:10', 'A', 10.2), row('0:10', 'B ', 10.9)], loaded), 'a start moved');
  assert.ok(!sameChapters([...rows, row('0:30', '')], loaded), 'a row added');
  assert.ok(sameChapters([], []));
});

test('a new chapter starts at the playhead, inside the video', () => {
  assert.equal(newChapterStart(12.7, 100), 12);
  assert.equal(newChapterStart(100, 100), 99, 'playhead at the very end');
  assert.equal(newChapterStart(59.9, 59.4), 59);
  assert.equal(newChapterStart(5, null), 5);
  assert.equal(newChapterStart(NaN, 10), 0);
});

/* ─── Two tabs editing the same chapters ─────────────────── */

const chapter = (title: string, startTime: number, endTime = startTime + 10) => ({ title, startTime, endTime });
const titles = (state: ChapterDraft) => state.rows.map((r) => r.title).sort();
const addRow = (title: string, at: number) => ({
  type: 'edit' as const,
  update: (rows: ChapterRow[]) => [...rows, { ...newChapterRow(at), title }],
});

const v1 = { chapters: [chapter('Sub A', 0), chapter('Sub B', 10)], version: 'v1' };
// Another tab added "Tab1 Chapter" and saved.
const v2 = { chapters: [...v1.chapters, chapter('Tab1 Chapter', 30)], version: 'v2' };

test('a newer copy loaded over unsaved chapters is shown, and the version does not move behind the user', () => {
  let tab2 = initChapterDraft(v1);
  tab2 = chapterDraftReducer(tab2, addRow('Tab2 Chapter', 45));
  // Tab 2 saves from v1, gets a conflict, and the newer copy is loaded.
  tab2 = chapterDraftReducer(tab2, { type: 'loaded', copy: v2 });
  assert.deepEqual(tab2.conflict, v2, 'their chapters are shown to the user');
  assert.equal(tab2.base.version, 'v1', 'a save still sends v1, so it is refused instead of deleting their chapter');
  assert.deepEqual(titles(tab2), ['Sub A', 'Sub B', 'Tab2 Chapter'], 'the edits are kept');
});

test('after a conflict the user loads their version or keeps their own knowingly', () => {
  let tab2 = initChapterDraft(v1);
  tab2 = chapterDraftReducer(tab2, addRow('Tab2 Chapter', 45));
  tab2 = chapterDraftReducer(tab2, { type: 'loaded', copy: v2 });

  const theirs = chapterDraftReducer(tab2, { type: 'loadTheirs' });
  assert.deepEqual(titles(theirs), ['Sub A', 'Sub B', 'Tab1 Chapter']);
  assert.equal(theirs.base.version, 'v2');
  assert.equal(theirs.conflict, null);
  assert.ok(sameChapters(theirs.rows, theirs.base.chapters), 'nothing left unsaved');

  const mine = chapterDraftReducer(tab2, { type: 'keepMine' });
  assert.deepEqual(titles(mine), ['Sub A', 'Sub B', 'Tab2 Chapter']);
  assert.equal(mine.base.version, 'v2', 'the next save replaces their copy, as chosen');
  assert.equal(mine.conflict, null);
});

test('chapters without edits follow the stored copy; this editor\'s own save is no conflict', () => {
  const clean = chapterDraftReducer(initChapterDraft(v1), { type: 'loaded', copy: v2 });
  assert.deepEqual(titles(clean), ['Sub A', 'Sub B', 'Tab1 Chapter']);
  assert.equal(clean.base.version, 'v2');
  assert.equal(clean.reloads, 1);

  // A save of [A, B, X] lands (its copy loaded while it runs) while "Y" was being added.
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  const sent = [...v1.chapters, chapter('X', 40)];
  state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
  state = chapterDraftReducer(state, addRow('Y', 50));
  state = chapterDraftReducer(state, { type: 'loaded', copy: { chapters: sent, version: 'v2' } });
  assert.equal(state.conflict, null);
  assert.equal(state.base.version, 'v2');
  assert.deepEqual(titles(state), ['Sub A', 'Sub B', 'X', 'Y'], '"Y" is still to save');

  // Saved elsewhere without any change: nothing of theirs is lost by moving on.
  let same = chapterDraftReducer(initChapterDraft(v1), addRow('Z', 40));
  same = chapterDraftReducer(same, { type: 'loaded', copy: { chapters: v1.chapters, version: 'v1b' } });
  assert.equal(same.conflict, null);
  assert.equal(same.base.version, 'v1b');
});

test('undoing the edits while a newer copy waits shows that copy', () => {
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('Mine', 45));
  state = chapterDraftReducer(state, { type: 'loaded', copy: v2 });
  assert.ok(state.conflict);
  state = chapterDraftReducer(state, { type: 'edit', update: (rows) => rows.filter((r) => r.title !== 'Mine') });
  assert.equal(state.conflict, null);
  assert.equal(state.base.version, 'v2');
  assert.deepEqual(titles(state), ['Sub A', 'Sub B', 'Tab1 Chapter']);

  const discarded = chapterDraftReducer(
    chapterDraftReducer(chapterDraftReducer(initChapterDraft(v1), addRow('Mine', 45)), { type: 'loaded', copy: v2 }),
    { type: 'discard' },
  );
  assert.equal(discarded.base.version, 'v2', 'discard goes to the latest stored copy');
  assert.deepEqual(titles(discarded), ['Sub A', 'Sub B', 'Tab1 Chapter']);
});

/* ─── Own saves while editing continues ──────────────────── */

const dirtyChapters = (state: ChapterDraft) => !sameChapters(state.rows, state.base.chapters);

test('a chapter added while the save runs is no conflict when the save resolves before its copy is loaded', () => {
  // Same order as in the browser: the request resolves, then the query cache
  // hands the editor the stored copy on a later tick.
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('First InFlight', 25));
  const sent = [...v1.chapters, chapter('First InFlight', 25, 35)];
  state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
  state = chapterDraftReducer(state, addRow('Second WhileSaving', 35));
  const stored = { chapters: sent, version: 'v2' };
  state = chapterDraftReducer(state, { type: 'saved', copy: stored });
  state = chapterDraftReducer(state, { type: 'loaded', copy: stored });
  assert.equal(state.conflict, null, 'no "changed elsewhere" for this editor\'s own save');
  assert.equal(state.base.version, 'v2', 'the next save goes over the copy just stored');
  assert.deepEqual(titles(state), ['First InFlight', 'Second WhileSaving', 'Sub A', 'Sub B']);
  assert.ok(dirtyChapters(state), '"Second WhileSaving" is still to save');

  // A row edited (not added) during the save behaves the same.
  let edited = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  const sentX = [...v1.chapters, chapter('X', 40)];
  edited = chapterDraftReducer(edited, { type: 'saveStarted', chapters: sentX });
  edited = chapterDraftReducer(edited, {
    type: 'edit',
    update: (rows) => rows.map((r) => (r.title === 'Sub A' ? { ...r, title: 'Sub A renamed' } : r)),
  });
  edited = chapterDraftReducer(edited, { type: 'saved', copy: { chapters: sentX, version: 'v2' } });
  edited = chapterDraftReducer(edited, { type: 'loaded', copy: { chapters: sentX, version: 'v2' } });
  assert.equal(edited.conflict, null);
  assert.ok(dirtyChapters(edited));
});

test('the save is no change from elsewhere whether its copy is loaded before or after it resolves', () => {
  const sent = [...v1.chapters, chapter('X', 40)];
  const stored = { chapters: sent, version: 'v2' };
  for (const order of [['loaded', 'saved'], ['saved', 'loaded']] as const) {
    let state = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
    state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
    for (const step of order) state = chapterDraftReducer(state, { type: step, copy: stored });
    assert.equal(state.conflict, null, order.join(' then '));
    assert.equal(state.base.version, 'v2', order.join(' then '));
    assert.ok(!dirtyChapters(state), `${order.join(' then ')}: nothing left to save`);
    assert.equal(state.pending, null);
  }
});

test('another tab\'s copy loaded during or after an own save is still a conflict', () => {
  // Their copy (v3, without "X") arrives while this editor's save of "X" runs.
  const sent = [...v1.chapters, chapter('X', 40)];
  const theirs = { chapters: [...v1.chapters, chapter('Theirs', 50)], version: 'v3' };
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
  state = chapterDraftReducer(state, addRow('Y', 55));
  state = chapterDraftReducer(state, { type: 'loaded', copy: theirs });
  state = chapterDraftReducer(state, { type: 'saved', copy: { chapters: sent, version: 'v2' } });
  assert.deepEqual(state.conflict, theirs, 'their chapters are shown');

  // After the save, the pending list is forgotten: a later copy with the same
  // chapters under another version, over new edits, counts as theirs again.
  let after = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  after = chapterDraftReducer(after, { type: 'saveStarted', chapters: sent });
  after = chapterDraftReducer(after, { type: 'saveFailed' });
  assert.equal(after.pending, null);
  after = chapterDraftReducer(after, addRow('Y', 55));
  after = chapterDraftReducer(after, { type: 'loaded', copy: { chapters: theirs.chapters, version: 'v3' } });
  assert.ok(after.conflict);
});

test('transcript text typed while a save runs is never shown as changed elsewhere', () => {
  // Segment 1 is saved as "a1" over v1, then typed on while the request runs.
  const sent = { 1: { text: 'a1', base: 'a0' } };
  let drafts: Record<number, { text: string; base: string }> = { 1: { text: 'a1 more', base: 'a0' } };
  const landing = { sent, from: 'v1', saved: 'v2' };

  // The request resolved, but the copy on screen is still v1 ("a0").
  assert.equal(saveLanded('v1', landing), false, 'the drafts it sent stay pending');
  assert.equal(segmentState('a0', drafts[1], sent[1].text), 'edited');
  // Moving the drafts on before the copy lands would read "a0" as theirs.
  assert.equal(segmentState('a0', draftsAfterSave(drafts, sent)[1]), 'conflict');

  // v2 ("a1") is loaded: the save has landed.
  assert.equal(segmentState('a1', drafts[1], sent[1].text), 'edited');
  assert.equal(saveLanded('v2', landing), true);
  drafts = draftsAfterSave(drafts, sent);
  assert.equal(segmentState('a1', drafts[1]), 'edited', '"more" is still to save');

  // A copy saved elsewhere after this one also ends the wait; saving unchanged text keeps the version.
  assert.equal(saveLanded('v3', landing), true);
  assert.equal(saveLanded('v1', { sent, from: 'v1', saved: 'v1' }), true);
});

/* ─── Undoing an edit while its save runs ────────────────── */

const withoutRow = (title: string) => ({ type: 'edit' as const, update: (rows: ChapterRow[]) => rows.filter((r) => r.title !== title) });

test('a chapter removed again while its save runs stays unsaved, in either landing order', () => {
  const sent = [...v1.chapters, chapter('Removed during save', 45)];
  const stored = { chapters: sent, version: 'v2' };
  for (const order of [['loaded', 'saved'], ['saved', 'loaded']] as const) {
    let state = chapterDraftReducer(initChapterDraft(v1), addRow('Removed during save', 45));
    state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
    state = chapterDraftReducer(state, withoutRow('Removed during save'));
    assert.ok(chapterDraftUnsaved(state), `${order.join(' then ')}: the rows say what is stored now, not what will be`);
    assert.ok(!chapterDraftCanSave(state), 'no second save while one runs');
    for (const step of order) {
      state = chapterDraftReducer(state, { type: step, copy: stored });
      assert.deepEqual(titles(state), ['Sub A', 'Sub B'], `${order.join(' then ')}: after "${step}" the removal is still on screen`);
      assert.ok(chapterDraftUnsaved(state), `${order.join(' then ')}: after "${step}" it is still unsaved`);
    }
    assert.equal(state.conflict, null);
    assert.equal(state.base.version, 'v2', 'the next save goes over the copy just stored');
    assert.ok(chapterDraftCanSave(state), 'and the removal can be saved');
  }
});

test('a chapter save that fails after the edit was undone leaves nothing to save', () => {
  const sent = [...v1.chapters, chapter('X', 40)];
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  state = chapterDraftReducer(state, { type: 'saveStarted', chapters: sent });
  state = chapterDraftReducer(state, withoutRow('X'));
  state = chapterDraftReducer(state, { type: 'saveFailed' });
  assert.ok(!chapterDraftUnsaved(state));
  assert.ok(!chapterDraftCanSave(state));

  // Undone during a save while another tab's copy came in: once the save fails, nothing of
  // this editor is left to choose against, so their copy is shown.
  let theirs = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  theirs = chapterDraftReducer(theirs, { type: 'saveStarted', chapters: sent });
  theirs = chapterDraftReducer(theirs, withoutRow('X'));
  theirs = chapterDraftReducer(theirs, { type: 'loaded', copy: v2 });
  assert.deepEqual(theirs.conflict, v2, 'during the save, the undo is a change: their copy waits');
  theirs = chapterDraftReducer(theirs, { type: 'saveFailed' });
  assert.equal(theirs.conflict, null);
  assert.deepEqual(titles(theirs), ['Sub A', 'Sub B', 'Tab1 Chapter']);
  assert.ok(!chapterDraftUnsaved(theirs));
});

test('a transcript line restored while its save runs stays a change until that save is over', () => {
  const draft = { text: 'Line A', base: 'Line A' };
  assert.equal(segmentState('Line A', draft), 'clean', 'no save running: nothing to save');
  assert.equal(segmentState('Line A', draft, 'Sent line'), 'edited', 'the server is about to hold "Sent line"');
  assert.equal(segmentState('Sent line', draft, 'Sent line'), 'edited', 'the save landed: still to save, not changed elsewhere');
  assert.equal(segmentState('Line A', draft, 'Line A'), 'clean', 'a save of the same text changes nothing');
  // Once the save is over the draft starts from what it stored.
  const after = draftsAfterSave({ 0: draft }, { 0: { text: 'Sent line', base: 'Line A' } });
  assert.equal(segmentState('Sent line', after[0]), 'edited');
});
