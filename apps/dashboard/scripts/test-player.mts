/**
 * Watch page and player helpers. Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { chapterSegments } from '../src/components/watch/player/segments.ts';
import { plural } from '../src/components/watch/plural.ts';
import { fill } from '../src/components/watch/player-strings.ts';
import enComments from '../src/lib/i18n/messages/en/comments.ts';
import frComments from '../src/lib/i18n/messages/fr/comments.ts';

test('without chapters the seek bar is one segment', () => {
  assert.deepEqual(chapterSegments(undefined, 120), [{ start: 0, end: 120, title: null }]);
  assert.deepEqual(chapterSegments([], 120), [{ start: 0, end: 120, title: null }]);
});

test('before the duration is known there is one empty segment', () => {
  assert.deepEqual(chapterSegments([{ title: 'Intro', startTime: 0 }], 0), [{ start: 0, end: 0, title: null }]);
  assert.deepEqual(chapterSegments([{ title: 'Intro', startTime: 0 }], NaN), [{ start: 0, end: 0, title: null }]);
});

test('each chapter becomes a segment, in time order, ending where the next starts', () => {
  const segments = chapterSegments(
    [{ title: 'Demo', startTime: 40 }, { title: 'Intro', startTime: 0 }, { title: 'Q&A', startTime: 90 }],
    120,
  );
  assert.deepEqual(segments, [
    { start: 0, end: 40, title: 'Intro' },
    { start: 40, end: 90, title: 'Demo' },
    { start: 90, end: 120, title: 'Q&A' },
  ]);
});

test('a stretch before the first chapter has no title', () => {
  assert.deepEqual(chapterSegments([{ title: 'Main', startTime: 30 }], 60), [
    { start: 0, end: 30, title: null },
    { start: 30, end: 60, title: 'Main' },
  ]);
});

test('chapters past the end, negative or within a second of another are dropped or merged', () => {
  const segments = chapterSegments(
    [
      { title: 'Intro', startTime: 0.2 },
      { title: 'Part 1', startTime: 10 },
      { title: 'Part 1 (again)', startTime: 10.4 },
      { title: 'Ghost', startTime: 500 },
      { title: 'Broken', startTime: -3 },
      { title: 'NaN', startTime: Number.NaN },
    ],
    60,
  );
  assert.deepEqual(segments, [
    { start: 0, end: 10, title: 'Intro' },
    { start: 10, end: 60, title: 'Part 1 (again)' },
  ]);
});

test('plural forms follow each language’s rules and format the count', () => {
  const en = enComments as unknown as Record<string, string>;
  const fr = frComments as unknown as Record<string, string>;
  assert.equal(plural(en, 'count', 1, 'en'), '1 comment');
  assert.equal(plural(en, 'count', 0, 'en'), '0 comments');
  assert.equal(plural(en, 'count', 1200, 'en'), '1,200 comments');
  // French uses the singular for 0 and 1.
  assert.equal(plural(fr, 'count', 0, 'fr'), '0 commentaire');
  assert.equal(plural(fr, 'count', 2, 'fr'), '2 commentaires');
});

test('placeholders are filled, unknown ones are left as they are', () => {
  assert.equal(fill('{time} of {duration}', { time: '0:08', duration: '0:24' }), '0:08 of 0:24');
  assert.equal(fill('Start at {time} {other}', { time: '1:30' }), 'Start at 1:30 {other}');
});
