/**
 * Removal of the renditions a new processing run replaced: only directories
 * Hovod wrote, only once nobody can still be watching them.
 * The sweep needs a database: HOVOD_TEST_DATABASE_URL.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { createDb } from '@hovod/db';
import { deleteGeneration, REPLACED_RENDITIONS_TTL_MS, sweepReplacedRenditions } from '../dist/playback-cleanup.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 3_600_000);

/** A bucket listing two objects per page. */
function bucket(objects) {
  const keys = new Map(Object.entries(objects));
  const send = async (command) => {
    if (command instanceof DeleteObjectsCommand) {
      for (const { Key } of command.input.Delete.Objects) keys.delete(Key);
      return {};
    }
    assert.ok(command instanceof ListObjectsV2Command);
    const { Prefix, ContinuationToken = '' } = command.input;
    const matching = [...keys].filter(([key]) => key.startsWith(Prefix) && key > ContinuationToken).sort(([a], [b]) => (a < b ? -1 : 1));
    const page = matching.slice(0, 2);
    return {
      Contents: page.map(([Key, LastModified]) => ({ Key, LastModified })),
      IsTruncated: matching.length > 2,
      NextContinuationToken: page.at(-1)?.[0],
    };
  };
  return { s3: { send }, keys: () => [...keys.keys()].sort() };
}

test('a failed run removes its own files and nothing else', async () => {
  const { s3, keys } = bucket({
    'playback/clip/master.m3u8': NOW,
    'playback/clip/720p-h264-AAAAAAAA/init.mp4': NOW,
    'playback/clip/720p-h264-BBBBBBBB/init.mp4': NOW,
    'playback/clip/720p-av1-BBBBBBBB/init.mp4': NOW,
    'playback/clip/ai/x-BBBBBBBB/notes.json': NOW,
    'playback/clip2/720p-h264-BBBBBBBB/init.mp4': NOW,
  });
  assert.equal(await deleteGeneration(s3, 'bucket', 'clip', 'BBBBBBBB'), 2);
  assert.deepEqual(keys(), [
    'playback/clip/720p-h264-AAAAAAAA/init.mp4',
    'playback/clip/ai/x-BBBBBBBB/notes.json',
    'playback/clip/master.m3u8',
    'playback/clip2/720p-h264-BBBBBBBB/init.mp4',
  ]);
});

test('replaced renditions go after six hours; everything in use stays', { skip: !process.env.HOVOD_TEST_DATABASE_URL }, async (t) => {
  const { db, pool } = createDb(process.env.HOVOD_TEST_DATABASE_URL, { connectionLimit: 1 });
  t.after(() => pool.end());
  await pool.query('CREATE TEMPORARY TABLE assets (id VARCHAR(36) PRIMARY KEY, status VARCHAR(32))');
  await pool.query('CREATE TEMPORARY TABLE jobs (id INT AUTO_INCREMENT PRIMARY KEY, asset_id VARCHAR(36), type VARCHAR(32), status VARCHAR(32), updated_at TIMESTAMP NULL)');
  await pool.query('CREATE TEMPORARY TABLE renditions (asset_id VARCHAR(36), playlist_path VARCHAR(512))');

  const objects = {};
  const video = async (id, { status = 'ready', job = 'completed', finished = 7, playlist = `playback/${id}/720p-h264-NEWNEWNE/index.m3u8` } = {}) => {
    await pool.query('INSERT INTO assets VALUES (?, ?)', [id, status]);
    await pool.query("INSERT INTO jobs (asset_id, type, status, updated_at) VALUES (?, 'transcode', ?, ?)", [id, job, hoursAgo(finished)]);
    if (playlist) await pool.query('INSERT INTO renditions VALUES (?, ?)', [id, playlist]);
    objects[`playback/${id}/720p-h264-NEWNEWNE/s.m4s`] = hoursAgo(finished);
    objects[`playback/${id}/720p-h264-OLDOLDOL/s.m4s`] = hoursAgo(100);
    objects[`playback/${id}/720p/s.ts`] = hoursAgo(500);
    objects[`playback/${id}/master.m3u8`] = hoursAgo(finished);
    objects[`playback/${id}/thumbnails/sprite.jpg`] = hoursAgo(500);
  };
  await video('replaced');
  await video('justdone', { finished: 5 });
  await video('longago', { finished: 24 * 5 });
  await video('running', { status: 'processing', job: 'processing' });
  await video('strange', { playlist: 'playback/strange/elsewhere/index.m3u8' });
  await video('empty', { playlist: null });
  // Processed twice in a row: the first run is old, but its files were replaced an hour ago.
  await video('again', { finished: 1 });
  await pool.query("INSERT INTO jobs (asset_id, type, status, updated_at) VALUES ('again', 'transcode', 'completed', ?)", [hoursAgo(10)]);
  // A file another run is writing right now, in a directory no rendition names yet.
  objects['playback/replaced/720p-h264-RUNNINGN/s.m4s'] = hoursAgo(1);

  const { s3, keys } = bucket(objects);
  const before = keys();
  assert.equal(REPLACED_RENDITIONS_TTL_MS, 6 * 3_600_000);
  assert.equal(await sweepReplacedRenditions(db, s3, 'bucket', NOW), 2);
  assert.deepEqual(before.filter((key) => !keys().includes(key)), [
    'playback/replaced/720p-h264-OLDOLDOL/s.m4s',
    'playback/replaced/720p/s.ts',
  ]);
  assert.equal(await sweepReplacedRenditions(db, s3, 'bucket', NOW), 0);
});
