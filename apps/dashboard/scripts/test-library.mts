/**
 * Video library and upload helpers. Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { canRetryFromSource, estimateProgress, ratchetPercent } from '../src/components/library/processing.ts';
import { sortAssets } from '../src/components/library/sort.ts';
import { plural } from '../src/lib/i18n/plural.ts';
import { createTransferMeter } from '../src/components/upload/transfer.ts';
import { isImportableUrl, isVideoSitePage } from '../src/components/upload/url.ts';
import { MAX_TITLE_LENGTH, clampTitle, titleFromFileName, titleFromUrl } from '../src/components/upload/title.ts';
import { NOT_READY, SORT_PARAM, STATUS_QUERY, countFromRows, listInclude, readCounts } from '../src/components/library/counts.ts';
import type { Asset } from '../src/lib/types.ts';

test('progress: nothing to show before processing, 100 once ready', () => {
  assert.equal(estimateProgress({ status: 'queued' }).percent, null);
  assert.equal(estimateProgress({ status: 'uploaded' }).percent, null);
  assert.equal(estimateProgress({ status: 'ready' }).percent, 100);
  assert.equal(estimateProgress({ status: 'processing', currentStep: null }).percent, 0);
});

test('progress: the figure and the phase are what the worker reports', () => {
  const at = (currentStep: string, progress?: number | null) => estimateProgress({ status: 'processing', currentStep, progress });
  assert.deepEqual(at('downloading', 0), { percent: 0, phase: 'downloading' });
  assert.deepEqual(at('probing', 2), { percent: 2, phase: 'probing' });
  assert.deepEqual(at('transcoding', 47), { percent: 47, phase: 'transcoding' });
  assert.deepEqual(at('thumbnails', 92), { percent: 92, phase: 'thumbnails' });
  assert.deepEqual(at('uploading', 98), { percent: 98, phase: 'uploading' });
  // A server that sends no figure, or a step this version does not know.
  assert.deepEqual(at('transcoding', null), { percent: 0, phase: 'transcoding' });
  assert.deepEqual(at('something-new', 30), { percent: 30, phase: 'waiting' });
});

test('progress: the shown figure never drops within a run, and a retry starts over', () => {
  const store = new Map<string, number>();
  const shown = [10, 40, 12, 55].map((p) => ratchetPercent('a', 'processing', p, store));
  assert.deepEqual(shown, [10, 40, 40, 55]);
  assert.equal(ratchetPercent('a', 'error', null, store), null);
  assert.equal(ratchetPercent('a', 'processing', 1, store), 1);
});

test('retry is offered only when the original can be used again', () => {
  const base = { status: 'error', sourceType: 'upload', sourceKey: 'sources/x/input.mp4', sourceUrl: null };
  assert.equal(canRetryFromSource({ ...base, errorMessage: 'FFmpeg exited with code 1' }), true);
  assert.equal(canRetryFromSource({ ...base, errorMessage: 'Worker restarted while processing' }), true);
  assert.equal(canRetryFromSource({ ...base, errorMessage: 'Source has no video stream' }), false);
  assert.equal(canRetryFromSource({ ...base, errorMessage: 'Source file too large: 25.0 GB exceeds limit' }), false);
  assert.equal(canRetryFromSource({ ...base, sourceKey: null, errorMessage: 'boom' }), false, 'no original');
  assert.equal(canRetryFromSource({ ...base, status: 'ready', errorMessage: null }), false);
  const url = { status: 'error', sourceType: 'url', sourceKey: null, sourceUrl: 'https://example.com/a.mp4' };
  assert.equal(canRetryFromSource({ ...url, errorMessage: 'Failed to fetch source URL: 503 Service Unavailable' }), true);
  assert.equal(canRetryFromSource({ ...url, errorMessage: 'Failed to fetch source URL: 404 Not Found' }), false);
});

test('transfer meter: speed after a window, time left from the average', () => {
  const meter = createTransferMeter({ minIntervalMs: 500, smoothing: 1 });
  assert.deepEqual(meter.update(0, 10_000_000, 0), { bytesPerSecond: null, secondsLeft: null });
  const first = meter.update(1_000_000, 10_000_000, 1000);
  assert.equal(first.bytesPerSecond, 1_000_000);
  assert.equal(first.secondsLeft, 9);
  // Samples closer than the window keep the last speed.
  assert.equal(meter.update(1_100_000, 10_000_000, 1100).bytesPerSecond, 1_000_000);
  // A part retried from zero does not produce a negative speed.
  const retried = meter.update(500_000, 10_000_000, 2000);
  assert.ok((retried.bytesPerSecond ?? 0) > 0);
  assert.equal(meter.update(10_000_000, 10_000_000, 3000).secondsLeft, 0);
});

test('sorting a fully loaded list', () => {
  const a = (id: string, title: string, createdAt: string, durationSec: number | null) =>
    ({ id, title, createdAt, durationSec, status: 'ready', playbackId: id, sourceType: 'upload', errorMessage: null, thumbnailUrl: null }) as Asset;
  const rows = [a('1', 'Épisode 10', '2026-01-02T00:00:00Z', 30), a('2', 'episode 2', '2026-01-03T00:00:00Z', null), a('3', 'Alpha', '2026-01-01T00:00:00Z', 90)];
  assert.deepEqual(sortAssets(rows, 'newest', 'en').map((x) => x.id), ['2', '1', '3']);
  assert.deepEqual(sortAssets(rows, 'oldest', 'en').map((x) => x.id), ['3', '1', '2']);
  assert.deepEqual(sortAssets(rows, 'title', 'fr').map((x) => x.title), ['Alpha', 'episode 2', 'Épisode 10']);
  assert.deepEqual(sortAssets(rows, 'duration', 'en').map((x) => x.id), ['3', '1', '2'], 'unknown duration last');
  assert.deepEqual(rows.map((x) => x.id), ['1', '2', '3'], 'input untouched');
});

test('plural forms follow the locale', () => {
  const forms = { one: '{count} view', other: '{count} views' };
  assert.equal(plural('en', 1, forms), '1 view');
  assert.equal(plural('en', 0, forms), '0 views');
  assert.equal(plural('fr', 0, { one: '{count} vue', other: '{count} vues' }), '0 vue');
  assert.equal(plural('en', 1200, forms, '1.2K'), '1.2K views');
});

test('import URLs: only http(s) files, never video site pages', () => {
  assert.equal(isImportableUrl('https://cdn.example.com/a.mp4'), true);
  assert.equal(isImportableUrl('ftp://example.com/a.mp4'), false);
  assert.equal(isImportableUrl('example.com/a.mp4'), false);
  assert.equal(isVideoSitePage('https://www.youtube.com/watch?v=x'), true);
  assert.equal(isVideoSitePage('https://youtu.be/x'), true);
  assert.equal(isVideoSitePage('https://player.vimeo.com/video/1'), true);
  assert.equal(isVideoSitePage('https://cdn.example.com/a.mp4'), false);
});

test('import titles: a lone % never throws, escapes are decoded when valid', () => {
  assert.equal(titleFromUrl('https://example.com/100%video.mp4', 'Imported video'), '100%video');
  assert.equal(titleFromUrl('https://example.com/my%20clip.mov', 'Imported video'), 'my clip');
  assert.equal(titleFromUrl('https://example.com/a%E0%A4%A.mp4', 'Imported video'), 'a%E0%A4%A');
  assert.equal(titleFromUrl('https://example.com/', 'Imported video'), 'Imported video');
  assert.equal(titleFromUrl('https://example.com/videos/', 'Imported video'), 'videos');
  assert.equal(titleFromUrl('not a url', 'Imported video'), 'Imported video');
});

test('titles: derived titles fit the API limit without splitting a character', () => {
  const long = `${'a'.repeat(300)}.mp4`;
  assert.equal(titleFromUrl(`https://example.com/${long}`, 'x').length, MAX_TITLE_LENGTH);
  assert.equal(titleFromFileName(long).length, MAX_TITLE_LENGTH);
  assert.equal(titleFromFileName('holiday.final.mp4'), 'holiday.final');
  // 254 ASCII characters then an emoji (2 code units): the emoji does not fit and is not cut in half.
  const clamped = clampTitle(`${'b'.repeat(254)}🎬🎬`);
  assert.equal(clamped, 'b'.repeat(254));
  assert.equal(clampTitle('  short  '), 'short');
});

test('tabs: unfinished uploads are never counted as processing or ready', () => {
  assert.deepEqual([...STATUS_QUERY.processing], ['uploaded', 'queued', 'processing']);
  assert.ok(NOT_READY.includes('created'));
  const counts = countFromRows(10, [
    { status: 'created' }, { status: 'created' }, { status: 'uploaded' }, { status: 'processing' }, { status: 'error' },
  ]);
  assert.deepEqual(counts, { all: 10, ready: 5, processing: 2, error: 1, waiting: 2 });
});

test('tabs: server counts are used only when complete', () => {
  assert.deepEqual(readCounts({ all: 7, ready: 4, processing: 1, error: 1, waiting: 1 }), { all: 7, ready: 4, processing: 1, error: 1, waiting: 1 });
  assert.deepEqual(readCounts({ all: 7, ready: 4, processing: 1, error: 1 }), { all: 7, ready: 4, processing: 1, error: 1, waiting: 1 });
  assert.equal(readCounts(undefined), null);
  assert.equal(readCounts({ all: 7, ready: '4', processing: 1, error: 1 }), null);
  assert.equal(readCounts({ all: 7, ready: 4, processing: -1, error: 1 }), null);
  assert.deepEqual(SORT_PARAM, { newest: '-created_at', oldest: 'created_at', title: 'title', duration: '-duration' });
});

test('list requests always ask for 30-day views, and for the tab totals when probing', () => {
  assert.equal(listInclude(false), 'views');
  assert.equal(listInclude(true), 'counts,views');
  assert.deepEqual(listInclude(true).split(','), ['counts', 'views']);
});
