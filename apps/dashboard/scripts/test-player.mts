/**
 * Watch page and player helpers. Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { chapterSegments } from '../src/components/watch/player/segments.ts';
import { levelQuality, qualityOptions, readLevels } from '../src/components/watch/player/levels.ts';
import { DEFAULT_ESTIMATE_BPS, initialEstimate } from '../src/components/watch/player/start-level.ts';
import { plural } from '../src/lib/i18n/plural.ts';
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
  assert.equal(plural('en', 1, enComments.count), '1 comment');
  assert.equal(plural('en', 0, enComments.count), '0 comments');
  assert.equal(plural('en', 1200, enComments.count), '1,200 comments');
  // French uses the singular for 0 and 1.
  assert.equal(plural('fr', 0, frComments.count!), '0 commentaire');
  assert.equal(plural('fr', 2, frComments.count!), '2 commentaires');
  // Other placeholders are filled after the form is chosen.
  assert.equal(fill(plural('en', 3, enComments.markers), {}), '3 comments here');
});

test('placeholders are filled, unknown ones are left as they are', () => {
  assert.equal(fill('{time} of {duration}', { time: '0:08', duration: '0:24' }), '0:08 of 0:24');
  assert.equal(fill('Start at {time} {other}', { time: '1:30' }), 'Start at 1:30 {other}');
});

/* ─── First quality level ─────────────────────────────────── */

test('without any measurement the first level comes from a broadband guess', () => {
  assert.equal(initialEstimate({}), DEFAULT_ESTIMATE_BPS);
});

test('a recent measurement from this browser is reused', () => {
  const now = Date.UTC(2026, 11, 1);
  assert.equal(initialEstimate({ saved: JSON.stringify({ bps: 12_345_678, at: now - 60_000 }), now }), 12_345_678);
});

test('an old or corrupt measurement falls back to the guess and the network hint', () => {
  const now = Date.UTC(2026, 11, 1);
  const old = JSON.stringify({ bps: 30_000_000, at: now - 30 * 24 * 3600 * 1000 });
  assert.equal(initialEstimate({ saved: old, downlinkMbps: 2.5, effectiveType: '3g', now }), 2_000_000);
  assert.equal(initialEstimate({ saved: '{not json', downlinkMbps: 10, effectiveType: '4g', now }), 8_000_000);
});

test('a low hint on a fast connection type does not drag the first level down', () => {
  // A fresh Chrome reports about 1.5 Mbit/s with effectiveType 4g on a fast line.
  assert.equal(initialEstimate({ downlinkMbps: 1.45, effectiveType: '4g' }), DEFAULT_ESTIMATE_BPS);
  assert.equal(initialEstimate({ downlinkMbps: 1.45, effectiveType: '3g' }), 1_160_000);
});

test('data saver starts at the lowest estimate; extreme values are clamped', () => {
  assert.equal(initialEstimate({ saveData: true, downlinkMbps: 10 }), 500_000);
  assert.equal(initialEstimate({ downlinkMbps: 0.05, effectiveType: 'slow-2g' }), 500_000);
  const now = Date.UTC(2026, 11, 1);
  assert.equal(initialEstimate({ saved: JSON.stringify({ bps: 9e9, at: now }), now }), 50_000_000);
});

test('a slow connection reported now caps a faster saved measurement', () => {
  const now = Date.UTC(2026, 11, 1);
  const fast = JSON.stringify({ bps: 25_000_000, at: now - 60_000 });
  // Same browser, same saved 25 Mbit/s, but the network changed to 2G at 0.3 Mbit/s.
  assert.equal(initialEstimate({ saved: fast, downlinkMbps: 0.3, effectiveType: '2g', now }), 500_000);
  assert.equal(initialEstimate({ saved: fast, downlinkMbps: 1.6, effectiveType: '3g', now }), 1_280_000);
  // A slow saved measurement stays below a faster slow-type hint.
  const slowSaved = JSON.stringify({ bps: 700_000, at: now - 60_000 });
  assert.equal(initialEstimate({ saved: slowSaved, downlinkMbps: 1.6, effectiveType: '3g', now }), 700_000);
  // A fast connection type keeps the measurement, whatever its (often low) hint.
  assert.equal(initialEstimate({ saved: fast, downlinkMbps: 1.45, effectiveType: '4g', now }), 25_000_000);
  assert.equal(initialEstimate({ saved: fast, now }), 25_000_000);
});

test('a slow connection type without a downlink value starts conservatively', () => {
  const now = Date.UTC(2026, 11, 1);
  const fast = JSON.stringify({ bps: 25_000_000, at: now - 60_000 });
  for (const effectiveType of ['slow-2g', '2g']) {
    assert.equal(initialEstimate({ effectiveType }), 500_000, effectiveType);
    assert.equal(initialEstimate({ saved: fast, effectiveType, now }), 500_000, effectiveType);
  }
  assert.equal(initialEstimate({ effectiveType: '3g' }), 1_500_000);
  assert.equal(initialEstimate({ saved: fast, effectiveType: '3g', downlinkMbps: 0, now }), 1_500_000);
  assert.equal(initialEstimate({ effectiveType: '4g' }), DEFAULT_ESTIMATE_BPS);
});

/* ─── Quality menu ────────────────────────────────────────── */

const level = (dir: string, width: number, height: number, bitrate: number, codecSet = 'avc1,mp4a') =>
  ({ url: [`https://cdn.example.test/playback/abc/${dir}/index.m3u8?v=1`], width, height, bitrate, codecSet });

test('a quality is named after its rung, not after the height of the picture', () => {
  assert.equal(levelQuality(level('1080p-av1-Ab3dE_9x', 1080, 1920, 1)), 1080);
  assert.equal(levelQuality(level('1080p-h264-Ab3dE-9x', 1920, 804, 1)), 1080);
  assert.equal(levelQuality(level('720p', 1280, 720, 1)), 720);
  // A playlist Hovod did not write: the short side.
  assert.equal(levelQuality({ url: 'https://other.example.test/v/main.m3u8', width: 720, height: 1280 }), 720);
  assert.equal(levelQuality({ url: [], width: 0, height: 0 }), 0);
});

test('the menu lists each quality once, in the codec being played', () => {
  const levels = readLevels([
    level('360p-h264-a', 640, 360, 700_000),
    level('360p-av1-a', 640, 360, 300_000, 'av01,mp4a'),
    level('1080p-h264-a', 1920, 1080, 4_000_000),
    level('1080p-av1-a', 1920, 1080, 2_000_000, 'av01,mp4a'),
  ]);
  const shown = (playing: number) => qualityOptions(levels, playing).map((l) => [l.quality, l.index]);
  assert.deepEqual(shown(2), [[1080, 2], [360, 0]]);
  assert.deepEqual(shown(1), [[1080, 3], [360, 1]]);
  // Nothing plays yet: the lightest file of each quality.
  assert.deepEqual(shown(-1), [[1080, 3], [360, 1]]);
  assert.deepEqual(qualityOptions([], -1), []);
});
