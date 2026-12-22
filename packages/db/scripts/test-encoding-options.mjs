/** Encoding options shared by the API and the worker, and the names of the rendition directories. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ENCODING_DEFAULTS, normalizeCodecs, readEncodingOptions, renditionDir, renditionDirOfKey, resolveEncoding } from '../dist/index.js';

test('H.264 is always produced, first, and no codec twice', () => {
  assert.deepEqual(normalizeCodecs(['av1']), ['h264', 'av1']);
  assert.deepEqual(normalizeCodecs(['av1', 'h264', 'av1', 'hevc']), ['h264', 'av1', 'hevc']);
  assert.deepEqual(normalizeCodecs([]), ['h264']);
});

test('a video overrides the server field by field', () => {
  assert.deepEqual(resolveEncoding(ENCODING_DEFAULTS), { codecs: ['h264', 'av1'], encoder: 'auto', quality: 'balanced', maxResolution: null });
  assert.deepEqual(resolveEncoding({ ...ENCODING_DEFAULTS, maxResolution: '1080p' }, { quality: 'high' }),
    { codecs: ['h264', 'av1'], encoder: 'auto', quality: 'high', maxResolution: '1080p' });
  assert.deepEqual(resolveEncoding(ENCODING_DEFAULTS, { codecs: ['h264'], maxResolution: '720p' }).codecs, ['h264']);
});

test('stored options are read tolerantly: the unknown falls back to the defaults', () => {
  assert.deepEqual(readEncodingOptions({ codecs: ['vp9', 'av1'], encoder: 'quantum', quality: 'high', maxResolution: '1081p', other: 1 }), { codecs: ['av1'], quality: 'high' });
  for (const value of [null, undefined, 'av1', 3, [], ['av1'], { codecs: [] }, { codecs: 'av1' }]) assert.deepEqual(readEncodingOptions(value), {});
});

test('rendition directories are recognised, and nothing else is', () => {
  const dir = renditionDir('1080p', 'av1', 'V1StGXR8');
  assert.equal(dir, '1080p-av1-V1StGXR8');
  assert.equal(renditionDirOfKey('clip', `playback/clip/${dir}/segment_00000.m4s`), dir);
  assert.equal(renditionDirOfKey('clip', 'playback/clip/720p/segment_00000.ts'), '720p', 'before 2.2');
  for (const key of [
    'playback/clip/master.m3u8', 'playback/clip/thumbnails/sprite.jpg', 'playback/clip/ai/subtitles.vtt',
    'playback/clip/1080p-av1-short/x.m4s', 'playback/clip/1080p-vp9-V1StGXR8/x.m4s', 'playback/clip/999p/x.ts',
    'playback/clip2/720p/x.ts', 'playback/clip//x', 'sources/clip/720p/x', null, undefined,
  ]) assert.equal(renditionDirOfKey('clip', key), null, String(key));
});
