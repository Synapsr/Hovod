// Run against a disposable self-hosted dev stack with registration enabled.
// Creates two organizations. Discard the stack and its volumes after the test.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ASSET_STATUS } from '@hovod/db';

const origin = process.env.HOVOD_TEST_EXPORT_URL;
assert.match(origin ?? '', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const tmp = mkdtempSync(join(tmpdir(), 'hovod-export-'));
const out = join(tmp, 'out');

async function api(method, path, body, token) {
  const binary = Buffer.isBuffer(body);
  const response = await fetch(origin + '/v1/' + path, {
    method,
    headers: {
      ...(token && { authorization: 'Bearer ' + token }),
      ...(body && { 'content-type': binary ? 'video/mp4' : 'application/json' }),
    },
    body: binary ? body : JSON.stringify(body),
  });
  const result = await response.json();
  assert.ok(response.ok, path + ': ' + JSON.stringify(result));
  return result.data;
}

async function signup() {
  const { token, org } = await api('POST', 'auth/signup', {
    name: 'Export test', email: randomUUID() + '@example.test', password: randomUUID(),
  });
  const { key } = await api('POST', 'orgs/' + org.id + '/api-keys', { name: 'Export', scopes: ['read'] }, token);
  return { token, org, key };
}

try {
  const { token, org, key } = await signup();
  const { id, playbackId } = await api('POST', 'assets', { title: 'Clip', metadata: { series: 'Test' } }, token);
  const path = 'assets/' + id;
  const denied = await fetch(origin + '/v1/assets', {
    method: 'POST', headers: { 'X-Api-Key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Denied' }),
  });
  assert.equal(denied.status, 403);
  const publicSettings = { allowDownload: false, showTranscript: true, showChapters: false, showComments: true };
  await api('PATCH', path, { publicSettings }, token);
  const playback = 'playback/' + playbackId;
  const source = join(tmp, 'video.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=duration=4:size=640x360:rate=24',
    '-c:v', 'libx264', '-threads', '2', source]);
  const video = readFileSync(source);
  await api('PUT', path + '/upload', video, token);
  const cli = (...args) => execFileSync(process.execPath, [
    'scripts/hovod-export.mjs', '--url', origin, '--out', out, '--mp4', '--hls', ...args,
  ], { env: { ...process.env, HOVOD_API_KEY: key }, encoding: 'utf8' });
  const local = origin + '/v1/' + path + '/export/source';
  assert.equal((await fetch(local)).status, 401);
  assert.equal(JSON.parse(cli('--dry-run')).id, id);
  assert.ok(!existsSync(out));
  assert.deepEqual(JSON.parse(cli()).failures, []);
  assert.deepEqual(readFileSync(join(out, id, 'source.mp4')), video);
  rmSync(out, { recursive: true });
  const aiOptions = { transcription: false, subtitles: false, chapters: false };
  await api('POST', path + '/process', { aiOptions }, token);
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    const asset = await api('GET', path, undefined, token);
    assert.notEqual(asset.status, ASSET_STATUS.ERROR, asset.errorMessage);
    if (asset.status === ASSET_STATUS.READY) break;
    assert.ok(i < 119, 'Transcode timeout');
  }

  for (const body of ['One', 'Two']) {
    await api('POST', playback + '/comments', { authorName: 'Ada', authorEmail: 'ada@example.test', body });
  }
  const sessionId = randomUUID();
  await api('POST', playback + '/reactions', { emoji: 'heart', sessionId });
  await api('POST', 'analytics/events', { events: [
    { sessionId, playbackId, type: 'heartbeat', currentTime: 2, watchedMs: 2000 },
    { sessionId: randomUUID(), playbackId, type: 'view_start' },
  ] });
  await api('PATCH', path + '/transcript', { transcript: {
    language: 'en', duration: 4, text: 'Hello', segments: [{ id: 0, start: 0, end: 2, text: 'Hello' }],
  } }, token);
  await api('PATCH', path + '/chapters', { chapters: [{ title: 'Intro', startTime: 0, endTime: 4 }] }, token);

  const other = await signup();
  for (const suffix of ['/export', '/export/source', '/analytics?period=all&format=daily']) {
    const url = origin + '/v1/' + path + suffix;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { 'X-Api-Key': other.key } })).status, 404);
  }
  const first = await api('GET', path + '/export?limit=1', undefined, key);
  const next = await api('GET', path + '/export?limit=1&offset=1', undefined, key);
  assert.equal(first.comments.length, 1);
  assert.notEqual(first.comments[0].id, next.comments[0].id);

  assert.deepEqual(JSON.parse(cli()).failures, []);
  const report = JSON.parse(readFileSync(join(out, 'manifest.json')));
  assert.equal(report.orgId, org.id);
  assert.equal(report.summary.assets, 1);
  for (const file of report.assets[0].files) assert.equal(statSync(join(out, file.path)).size, file.bytes);
  const read = name => readFileSync(join(out, id, name));
  assert.deepEqual(read('source.mp4'), video);
  assert.ok(read('download.mp4').length);
  execFileSync('ffmpeg', ['-v', 'error', '-i', join(out, id, 'hls/master.m3u8'), '-f', 'null', '-']);
  const details = JSON.parse(read('asset.json'));
  // MariaDB represents JSON as LONGTEXT. Both API shapes must round-trip into POST /assets.
  const [listed] = await api('GET', 'assets?fields=full', undefined, key);
  for (const asset of [details.asset, listed]) {
    assert.deepEqual(asset.customMetadata, { series: 'Test' });
    assert.deepEqual(asset.publicSettings, publicSettings);
    assert.deepEqual(asset.metadata.aiOptions, aiOptions);
  }
  assert.deepEqual(details.comments.map(c => c.body).sort(), ['One', 'Two']);
  assert.equal(details.reactions[0].emoji, 'heart');
  assert.equal(details.transcript.text, 'Hello');
  assert.equal(details.chapters.chapters[0].title, 'Intro');
  assert.match(details.subtitles, /WEBVTT[\s\S]*Hello/);
  assert.ok(!JSON.stringify(details).includes('ada@example.test'));
  assert.ok(!JSON.stringify(details).includes(sessionId));
  assert.match(readFileSync(join(out, 'analytics.csv'), 'utf8'), new RegExp(id + ',[0-9-]+,2,1,1,2\\n'));
  assert.ok(JSON.parse(cli()).skipped >= 3);
  const abandoned = await api('POST', 'assets', {
    title: details.asset.title, metadata: details.asset.customMetadata,
  }, token);
  await api('POST', 'assets/' + abandoned.id + '/upload-url', {}, token);
  const mixed = JSON.parse(cli());
  assert.equal(mixed.originals, 1);
  assert.equal(mixed.noSource, 1);
  assert.deepEqual(mixed.failures, []);
  console.log('Export, read-only access, tenant isolation, offline HLS and resume passed');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
