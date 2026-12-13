#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-text-tracks.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chapterDraftReducer,
  cleanCueInput,
  cleanCueText,
  draftsAfterSave,
  initChapterDraft,
  newChapterRow,
  newChapterStart,
  parseTimecode,
  sameChapters,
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
  tab2 = chapterDraftReducer(tab2, { type: 'loaded', copy: v2, ownSave: null });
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

  // A save of [A, B, X] lands while "Y" was being added.
  let state = chapterDraftReducer(initChapterDraft(v1), addRow('X', 40));
  const sent = [...v1.chapters, chapter('X', 40)];
  state = chapterDraftReducer(state, addRow('Y', 50));
  state = chapterDraftReducer(state, { type: 'loaded', copy: { chapters: sent, version: 'v2' }, ownSave: sent });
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
