#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-text-tracks.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanCueInput,
  cleanCueText,
  draftsAfterSave,
  newChapterStart,
  parseTimecode,
  sameChapters,
  startOf,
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

test('drafts typed while a save runs are kept after it', () => {
  const sent = { 1: 'saved text', 2: 'also saved' };
  const current = { 1: 'saved text', 2: 'also saved, then more', 3: 'new while saving' };
  assert.deepEqual(draftsAfterSave(current, sent), { 2: 'also saved, then more', 3: 'new while saving' });
  assert.deepEqual(draftsAfterSave(sent, sent), {});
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
