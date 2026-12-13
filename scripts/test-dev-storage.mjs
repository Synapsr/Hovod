// Run against a disposable Compose stack. Creates a user, an organization and two assets.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { ASSET_STATUS } from '@hovod/db';

const origin = `http://localhost:${process.env.API_PORT || 3002}`;
const video = execFileSync('ffmpeg', [
  '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24',
  '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '2',
  '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1',
]);

let token;
async function api(path, body) {
  const response = await fetch(origin + '/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.ok(response.ok, `${path}: ${response.status} ${result.error}`);
  return result.data;
}

async function storage(url, status, options = {}) {
  const response = await fetch(url, options);
  console.log(options.method || 'GET', new URL(url).pathname, response.status);
  assert.equal(response.status, status);
  return response;
}

token = (await api('/auth/signup', {
  email: `${randomUUID()}@example.com`, password: randomUUID(), name: 'Storage test',
})).token;
const asset = await api('/assets', { title: 'Playback test' });
const path = '/assets/' + asset.id;
const { uploadUrl } = await api(path + '/upload-url', {});
await storage(uploadUrl, 200, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: video });
await api(path + '/upload-complete', {});
await api(path + '/process', {});
for (let i = 0; ; i++) {
  const { status, errorMessage } = await api(path);
  if (status === ASSET_STATUS.READY) break;
  assert.notEqual(status, ASSET_STATUS.ERROR, errorMessage);
  assert.ok(i < 120, 'Timed out waiting for ready');
  await sleep(1000);
}

async function firstEntry(url) {
  const playlist = await (await storage(url, 200)).text();
  assert.match(playlist, /^#EXTM3U/);
  const entry = playlist.split(/\r?\n/).find(line => line && !line.startsWith('#'));
  assert.ok(entry);
  return new URL(entry, url);
}
const { manifestUrl } = await api('/playback/' + asset.playbackId);
const segment = await firstEntry(await firstEntry(manifestUrl));
await storage(segment, 200);
await storage(segment, 200, { method: 'HEAD' });
const range = await storage(segment, 206, { headers: { Origin: origin, Range: 'bytes=0-9' } });
assert.equal((await range.arrayBuffer()).byteLength, 10);

const source = new URL(uploadUrl);
source.search = '';
await storage(source, 403);
await storage(new URL('../../?list-type=2', source), 403);
await storage(new URL('anonymous.ts', segment), 403, { method: 'PUT', body: 'test' });

const second = await api('/assets', { title: 'Multipart test' });
const multipart = `/assets/${second.id}/multipart/`;
const { uploadId, partSize } = await api(multipart + 'create', {});
const parts = [];
// A free-space box pads the MP4 to exercise the same part boundary as the dashboard.
const padding = Buffer.alloc(partSize);
padding.writeUInt32BE(partSize);
padding.write('free', 4);
for (const body of [padding, video]) {
  const partNumber = parts.length + 1;
  const { url } = await api(multipart + 'part-url', { uploadId, partNumber });
  const preflight = await storage(url, 200, { method: 'OPTIONS', headers: {
    Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type,range',
  } });
  assert.match(preflight.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(preflight.headers.get('access-control-allow-headers'), /range/i);
  assert.match(preflight.headers.get('access-control-allow-headers'), /content-type/i);
  const put = await storage(url, 200, { method: 'PUT', headers: { Origin: origin, 'Content-Type': 'video/mp4' }, body });
  for (const response of [preflight, put]) {
    assert.ok(['*', origin].includes(response.headers.get('access-control-allow-origin')));
  }
  assert.match(put.headers.get('access-control-expose-headers'), /\betag\b/i);
  const ETag = put.headers.get('etag');
  assert.ok(ETag);
  parts.push({ PartNumber: partNumber, ETag });
}
assert.equal((await api(multipart + 'complete', { uploadId, parts })).status, ASSET_STATUS.UPLOADED);
console.log('Playback, access policy and browser multipart upload passed.');
