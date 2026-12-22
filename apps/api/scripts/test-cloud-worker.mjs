#!/usr/bin/env node
/**
 * Worker end-to-end in cloud mode: boots the built API + worker (dist builds)
 * against a real stack, transcodes a generated 6-second clip and checks the
 * `usage_monthly` write, `assets.storage_bytes`, the worker-side quota refusal, and
 * that what is published really plays in each codec.
 *
 * Needs ffmpeg/ffprobe on PATH, `npm run build` (api + worker) and the same
 * HOVOD_TEST_* variables as test-cloud-integration.mjs (HOVOD_TEST_STACK=1 to enable;
 * HOVOD_TEST_PORT + 2 is used). Stripe is never reached successfully (fake key).
 */
import { reportSkipped } from '../../../scripts/report-skipped.mjs';
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { PutBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3';
import { ASSET_STATUS, SOURCE_ARCHIVE } from '@hovod/db';

if (process.env.HOVOD_TEST_STACK !== '1') {
  reportSkipped('cloud worker tests', 'requires HOVOD_TEST_STACK=1');
  process.exit(0);
}
for (const tool of ['ffmpeg', 'ffprobe']) {
  if (spawnSync(tool, ['-version']).status !== 0) {
    throw new Error(`HOVOD_TEST_STACK=1 requires ${tool} on PATH for cloud worker tests`);
  }
}

const repoRoot = new URL('../../../', import.meta.url);
const ROOT = process.env.HOVOD_TEST_MYSQL_ROOT_URL ?? 'mysql://root:root@127.0.0.1:33307/mysql';
const DB = ROOT.replace(/\/[^/?]*(\?.*)?$/, '/hovod_it_worker$1');
const S3_ENDPOINT = process.env.HOVOD_TEST_S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const S3_BUCKET = process.env.HOVOD_TEST_S3_BUCKET ?? 'hovod-vod';
const SCRATCH = mkdtempSync(path.join(os.tmpdir(), 'hovod-worker-e2e-'));
mkdirSync(`${SCRATCH}/uploads`, { recursive: true });
mkdirSync(`${SCRATCH}/work`, { recursive: true });
{
  const admin = await mysql.createConnection(ROOT);
  await admin.query('DROP DATABASE IF EXISTS `hovod_it_worker`');
  await admin.query('CREATE DATABASE `hovod_it_worker`');
  await admin.end();
}
const ENV = {
  PATH: process.env.PATH,
  DATABASE_URL: DB, REDIS_URL: process.env.HOVOD_TEST_REDIS_URL ?? 'redis://127.0.0.1:63790',
  S3_ENDPOINT, S3_REGION: 'us-east-1', S3_BUCKET,
  S3_ACCESS_KEY_ID: process.env.HOVOD_TEST_S3_KEY ?? 'minioadmin', S3_SECRET_ACCESS_KEY: process.env.HOVOD_TEST_S3_SECRET ?? 'minioadmin',
  S3_PUBLIC_BASE_URL: `${S3_ENDPOINT}/${S3_BUCKET}`,
  JWT_SECRET: 'integration-secret-'.repeat(3), NODE_ENV: 'test',
  UPLOAD_DIR: `${SCRATCH}/uploads`, WORK_DIR: `${SCRATCH}/work`,
  HOVOD_CLOUD: 'true', APP_URL: 'https://app.example.test',
  STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_x',
  STRIPE_PRICE_PRO: 'price_pro_placeholder', STRIPE_PRICE_BUSINESS: 'price_biz_placeholder',
  RESEND_API_KEY: 're_placeholder', EMAIL_FROM: 'Hovod <no-reply@example.test>',
  WEBHOOK_URL: 'https://127.0.0.1/hook/webhook-secret?key=query-secret',
  // Two slots: parallel jobs must not overbook the same remaining minutes.
  WORKER_CONCURRENCY: '2', AI_ENABLED: 'false',
  // Off by default in cloud mode.
  ENCODING_OVERRIDES: 'true',
};

// Playback files are read the way a player does: straight from the storage, anonymously.
await new S3Client({
  region: ENV.S3_REGION, endpoint: S3_ENDPOINT, forcePathStyle: true,
  credentials: { accessKeyId: ENV.S3_ACCESS_KEY_ID, secretAccessKey: ENV.S3_SECRET_ACCESS_KEY },
}).send(new PutBucketPolicyCommand({
  Bucket: S3_BUCKET,
  Policy: JSON.stringify({
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${S3_BUCKET}/playback/*`] }],
  }),
}));

const ff = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=6:size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', `${SCRATCH}/test.mp4`]);
assert.equal(ff.status, 0, ff.stderr.toString().slice(-500));
const video = readFileSync(`${SCRATCH}/test.mp4`);
console.log(`test video: ${video.length} bytes`);

function run(name, args, port) {
  const child = spawn('node', args, { cwd: repoRoot, env: { ...ENV, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return { name, child, log: () => out, exited: new Promise((r) => child.on('exit', r)) };
}

const PORT = Number(process.env.HOVOD_TEST_PORT ?? 3456) + 2;
const apiProc = run('api', ['apps/api/dist/index.js'], PORT);
const workerProc = run('worker', ['apps/worker/dist/index.js'], 0);

async function api(method, path, body, token, headers = {}) {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: { ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : (body instanceof Uint8Array ? body : JSON.stringify(body)),
  });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, json };
}

let passed = 0;
const ok = (l) => { passed += 1; console.log(`  ok   ${l}`); };

try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/health/ready`)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  for (let i = 0; i < 60 && !/Worker ready/.test(workerProc.log()); i++) await new Promise((r) => setTimeout(r, 500));
  assert.match(workerProc.log(), /Mode:\s+cloud \(plan quotas enforced\)/); ok('worker booted in cloud mode');

  const c = await mysql.createConnection(DB);
  let r;
  // Signup reaches Stripe with the fake key (502) but leaves the account + pending org behind;
  // activate the org directly in the DB since Stripe is not reachable.
  r = await api('POST', '/v1/auth/signup', { email: 'active@example.test', password: 'password123', name: 'Active', plan: 'business' });
  assert.equal(r.status, 502, JSON.stringify(r.json));
  const [[org]] = await c.query("SELECT o.id FROM organizations o JOIN users u ON u.id = o.owner_id WHERE u.email = 'active@example.test'");
  await c.query("UPDATE organizations SET subscription_status = 'active', activated_at = NOW() WHERE id = ?", [org.id]);
  r = await api('POST', '/v1/auth/login', { email: 'active@example.test', password: 'password123' });
  const token = r.json.data.token;

  // Keep the synthetic claim in the future so the live worker cannot consume it.
  r = await api('POST', '/v1/assets', { title: 'pending' }, token);
  const localId = r.json.data.id;
  r = await api('PUT', `/v1/assets/${localId}/upload`, video, token, { 'content-type': 'video/mp4' });
  assert.equal(r.status, 200);
  // The upload is stored under the file name its source key records (input.<attempt>.mp4)
  const [[local]] = await c.query('SELECT source_key FROM assets WHERE id = ?', [localId]);
  assert.match(local.source_key, new RegExp(`^sources/${localId}/input\\.[A-Za-z0-9_-]+\\.mp4$`));
  assert.ok(existsSync(`${SCRATCH}/uploads/${localId}/${local.source_key.split('/').pop()}`));
  for (const [status, code, http] of [
    [SOURCE_ARCHIVE.ATTENTION, 'archive_attention', 503],
    [SOURCE_ARCHIVE.PENDING, 'archive_pending', 409],
  ]) {
    const metadata = { other: 42, sourceArchive: { status, due: Math.floor(Date.now() / 1000) + 3600, owner: 'private' } };
    await c.query('UPDATE assets SET status = ?, metadata = ? WHERE id = ?', [ASSET_STATUS.READY, JSON.stringify(metadata), localId]);
    for (const route of [`/v1/assets/${localId}`, '/v1/assets', '/v1/assets?fields=full']) {
      const { json } = await api('GET', route, undefined, token);
      const asset = Array.isArray(json.data) ? json.data[0] : json.data;
      assert.equal(asset.sourceArchive, status);
      assert.equal(asset.errorMessage, null);
      if (route !== '/v1/assets') assert.deepEqual(asset.metadata, { other: 42 });
    }
    r = await api('GET', `/v1/assets/${localId}/download`, undefined, token);
    assert.equal(r.status, http);
    assert.equal(r.json.code, code);
  }
  r = await api('DELETE', `/v1/assets/${localId}`, undefined, token);
  assert.equal(r.status, 200);
  assert.equal(existsSync(`${SCRATCH}/uploads/${localId}`), false);
  ok('pending originals have neutral list and detail responses and are removed on deletion');

  async function uploadOne(title) {
    let r = await api('POST', '/v1/assets', { title }, token);
    assert.equal(r.status, 201);
    const id = r.json.data.id;
    r = await api('PUT', `/v1/assets/${id}/upload`, video, token, { 'content-type': 'video/mp4' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return id;
  }
  async function waitFor(id) {
    for (let i = 0; i < 240; i++) {
      const r = await api('GET', `/v1/assets/${id}`, undefined, token);
      if (r.json.data.status === 'ready' || r.json.data.status === 'error') return r.json.data;
      await new Promise((res) => setTimeout(res, 1000));
    }
    throw new Error('timeout waiting for the job');
  }
  async function processOne(title) {
    const id = await uploadOne(title);
    let r = await api('GET', `/v1/assets/${id}/download`, undefined, token);
    assert.equal(r.status, 404, JSON.stringify(r.json));
    assert.match(r.json.error, /source file not found/i);
    r = await api('POST', `/v1/assets/${id}/process`, {}, token);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return waitFor(id);
  }

  const a1 = await processOne('e2e-ok');
  assert.equal(a1.status, 'ready', a1.errorMessage); ok(`asset transcoded (${a1.durationSec}s, ${a1.renditions.length} renditions)`);
  assert.equal(a1.durationSec, 6);
  assert.equal(a1.errorMessage, null);
  for (let i = 0; i < 50; i++) {
    r = await api('GET', `/v1/assets/${a1.id}/download`, undefined, token);
    if (r.status !== 409) break;
    assert.equal(r.json.code, 'archive_pending');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.data.fileSizeBytes, video.length);
  assert.deepEqual(Buffer.from(await (await fetch(r.json.data.downloadUrl)).arrayBuffer()), video);
  assert.match(a1.sourceKey, new RegExp(`^sources/${a1.id}/input\\.[A-Za-z0-9_-]+\\.mp4$`));
  assert.equal(existsSync(`${SCRATCH}/uploads/${a1.id}`), false);
  r = await api('GET', `/v1/assets/${a1.id}`, undefined, token);
  assert.equal(r.json.data.sourceArchive, null);
  ok('original download is unavailable before archival and returns the verified upload afterward');
  const [[row]] = await c.query('SELECT storage_bytes FROM assets WHERE id = ?', [a1.id]);
  assert.ok(Number(row.storage_bytes) > video.length, `storage_bytes ${row.storage_bytes} > source ${video.length}`);
  ok(`assets.storage_bytes = ${row.storage_bytes} (source ${video.length} + renditions/thumbnails)`);
  const [[u]] = await c.query('SELECT encoding_sec, ai_sec FROM usage_monthly WHERE org_id = ? AND month = ?', [org.id, new Date().toISOString().slice(0, 7)]);
  assert.equal(Number(u.encoding_sec), 6); assert.equal(Number(u.ai_sec), 0);
  ok(`usage_monthly: encoding_sec=${u.encoding_sec}, ai_sec=${u.ai_sec}`);
  r = await api('GET', '/v1/auth/me', undefined, token);
  assert.equal(r.json.data.usage.encodingMinutes, 0.1); assert.equal(r.json.data.usage.storageBytes, Number(row.storage_bytes));
  ok(`/v1/auth/me usage → encodingMinutes=${r.json.data.usage.encodingMinutes}, storageBytes=${r.json.data.usage.storageBytes}`);

  // A replayed upload confirmation on the ready asset changes nothing: its outputs stay counted.
  r = await api('POST', `/v1/assets/${a1.id}/upload-complete`, {}, token);
  assert.equal(r.status, 409, JSON.stringify(r.json));
  r = await api('POST', `/v1/assets/${a1.id}/multipart/complete`, { uploadId: 'x', parts: [{ PartNumber: 1, ETag: 'x' }] }, token);
  assert.equal(r.status, 409, JSON.stringify(r.json));
  const [[replayed]] = await c.query('SELECT status, storage_bytes FROM assets WHERE id = ?', [a1.id]);
  assert.equal(replayed.status, 'ready'); assert.equal(Number(replayed.storage_bytes), Number(row.storage_bytes));
  ok(`upload confirmations replayed on the ready asset → 409, storage_bytes still ${row.storage_bytes}`);

  const a2 = await processOne('e2e-accumulate');
  assert.equal(a2.status, 'ready');
  const [[u2]] = await c.query('SELECT encoding_sec FROM usage_monthly WHERE org_id = ?', [org.id]);
  assert.equal(Number(u2.encoding_sec), 12); ok('second transcode accumulates (12 s) via ON DUPLICATE KEY UPDATE');

  // Below the API pre-check (>= limit) but the 6 s job would cross it → the worker must refuse.
  await c.query('UPDATE usage_monthly SET encoding_sec = ? WHERE org_id = ?', [2000 * 60 - 3, org.id]);
  const a3 = await processOne('e2e-quota');
  assert.equal(a3.status, 'error');
  assert.match(a3.errorMessage, /^Monthly encoding quota reached \(2000 min\)\. Resets on \d{4}-\d{2}-01\.$/);
  ok(`worker refuses when duration would exceed the plan: "${a3.errorMessage}"`);
  const [[u3]] = await c.query('SELECT encoding_sec FROM usage_monthly WHERE org_id = ?', [org.id]);
  assert.equal(Number(u3.encoding_sec), 2000 * 60 - 3); ok('refused job does not consume usage');
  const [[j]] = await c.query('SELECT status, error_message FROM jobs WHERE asset_id = ?', [a3.id]);
  assert.equal(j.status, 'failed'); ok('job row failed with the quota message');

  assert.ok(workerProc.log().includes('to 127.0.0.1 failed: blocked target'), 'worker rejected the private target');
  assert.ok(!/webhook-secret|query-secret/.test(workerProc.log()), 'webhook URL must stay out of worker logs');
  ok('worker logs refused webhook targets by host only');

  // Free trial: the trial's 120 min apply and every month counts. 3 s left over two
  // months (the API pre-check still lets it through), the 6 s job crosses it.
  const prevMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
  await c.query('DELETE FROM usage_monthly WHERE org_id = ?', [org.id]);
  await c.query('INSERT INTO usage_monthly (org_id, month, encoding_sec) VALUES (?, ?, ?), (?, ?, ?)',
    [org.id, prevMonth, 100 * 60, org.id, new Date().toISOString().slice(0, 7), 20 * 60 - 3]);
  await c.query("UPDATE organizations SET subscription_status = 'trialing' WHERE id = ?", [org.id]);
  const a4 = await processOne('e2e-trial-quota');
  assert.equal(a4.status, 'error');
  assert.equal(a4.errorMessage, 'Free-trial encoding quota reached (120 min). This is a free-trial limit: start your paid subscription now to lift it.');
  ok(`worker applies the trial quota across months: "${a4.errorMessage}"`);
  await c.query("UPDATE organizations SET subscription_status = 'active' WHERE id = ?", [org.id]);
  const a5 = await processOne('e2e-after-trial');
  assert.equal(a5.status, 'ready', a5.errorMessage); ok('after the trial converts, the plan quota applies again (job ready)');

  // What a player gets: every codec, each decoded to its last frame.
  const media = (key) => `${S3_ENDPOINT}/${S3_BUCKET}/playback/${a5.id}/${key}`;
  const readMaster = async () => {
    const lines = (await (await fetch(media('master.m3u8'))).text()).split('\n');
    return lines.flatMap((line, i) => (line.startsWith('#EXT-X-STREAM-INF:') ? [{ info: line, playlist: lines[i + 1] }] : []));
  };
  const decode = (url) => {
    const { status, stdout, stderr } = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,width,height,nb_read_frames', '-of', 'json', url]);
    assert.equal(status, 0, stderr.toString());
    return JSON.parse(stdout.toString()).streams;
  };
  const first = await readMaster();
  assert.deepEqual(a5.renditions.map((x) => [x.codec, x.encoder]).sort(), [['av1', 'libsvtav1'], ['h264', 'libx264']]);
  assert.equal(first.length, 2);
  assert.match(first[0].info, /BANDWIDTH=\d+,.*RESOLUTION=320x240,FRAME-RATE=25\.000,CODECS="avc1\.[0-9a-f]{6},mp4a\.40\.2"/);
  assert.match(first[1].info, /CODECS="av01\.0\.\d\dM\.08,mp4a\.40\.2"/);
  for (const [i, codec] of ['h264', 'av1'].entries()) {
    const streams = decode(media(first[i].playlist));
    const picture = streams.find((x) => x.codec_name === codec);
    assert.deepEqual([picture?.width, picture?.height, Number(picture?.nb_read_frames)], [320, 240, 150], JSON.stringify(streams));
    assert.ok(streams.some((x) => x.codec_name === 'aac'));
  }
  r = await api('GET', `/v1/assets/${a5.id}/download?quality=${a5.renditions[0].quality}`, undefined, token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(decode(r.json.data.downloadUrl).some((x) => x.codec_name === 'h264'));
  for (const file of ['thumbnail.jpg', 'thumbnails/sprite.jpg', 'thumbnails/thumbnails.vtt']) assert.equal((await fetch(media(file))).status, 200, file);
  // The watch page's download button: the original, or the processed file when there is none to give.
  await c.query("UPDATE assets SET public_settings = '{\"allowDownload\":true}' WHERE id = ?", [a5.id]);
  const publicDownload = async () => {
    const { status, json } = await api('GET', `/v1/playback/${a5.playbackId}/download`);
    assert.equal(status, 200, JSON.stringify(json));
    return Buffer.from(await (await fetch(json.data.downloadUrl)).arrayBuffer());
  };
  for (let i = 0; i < 50 && (await api('GET', `/v1/assets/${a5.id}`, undefined, token)).json.data.sourceArchive; i++) await new Promise((resolve) => setTimeout(resolve, 200));
  assert.deepEqual(await publicDownload(), video);
  await c.query("UPDATE assets SET source_key = NULL WHERE id = ?", [a5.id]);
  const processed = await publicDownload();
  assert.ok(processed.length > 1000 && !processed.equals(video));
  await c.query('UPDATE assets SET source_key = ? WHERE id = ?', [a5.sourceKey, a5.id]);
  ok('published in H.264 and AV1, both complete, with an H.264 download, a poster and the seek preview');

  // The same video again, encoded as its owner asks: its earlier files stay for whoever is watching them.
  r = await api('POST', `/v1/assets/${a5.id}/process`, { encoding: { codecs: ['h264', 'h265'] } }, token);
  assert.equal(r.status, 400); assert.equal(r.json.code, 'invalid_encoding_options');
  assert.match(r.json.error, /^encoding\.codecs\.1: .*'h264' \| 'hevc' \| 'av1'/);
  r = await api('POST', `/v1/assets/${a5.id}/process`, { encoding: { codec: 'av1' } }, token);
  assert.equal(r.status, 400, 'a misspelled option is refused, not ignored');
  assert.match(r.json.error, /^encoding: unknown option "codec"\. Expected codecs, encoder, quality, maxResolution$/);
  r = await api('POST', `/v1/assets/${a5.id}/process`, { encoding: { codecs: ['h264'], quality: 'fast' } }, token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const again = await waitFor(a5.id);
  assert.equal(again.status, 'ready', again.errorMessage);
  assert.deepEqual(again.renditions.map((x) => x.codec), ['h264']);
  assert.deepEqual(again.metadata.encoding, { codecs: ['h264'], quality: 'fast' });
  assert.equal(again.progress, null);
  const second = await readMaster();
  assert.equal(second.length, 1);
  assert.notEqual(second[0].playlist, first[0].playlist);
  for (const { playlist } of [...first, ...second]) assert.equal((await fetch(media(playlist))).status, 200, playlist);
  ok('processed again with its own encoding options, in new directories; the earlier files still play');

  // Two jobs side by side with room for only one: the minutes are reserved atomically.
  const month = new Date().toISOString().slice(0, 7);
  const trialEnd = new Date(Date.now() + 10 * 86_400_000);
  await c.query("UPDATE organizations SET subscription_status = 'trialing', current_period_end = ? WHERE id = ?", [trialEnd, org.id]);
  await c.query('DELETE FROM usage_monthly WHERE org_id = ?', [org.id]);
  await c.query('INSERT INTO usage_monthly (org_id, month, encoding_sec) VALUES (?, ?, ?)', [org.id, month, 120 * 60 - 9]);
  const [p1, p2] = [await uploadOne('e2e-parallel-1'), await uploadOne('e2e-parallel-2')];
  for (const id of [p1, p2]) {
    const r = await api('POST', `/v1/assets/${id}/process`, {}, token);
    assert.equal(r.status, 200, JSON.stringify(r.json));
  }
  const parallel = await Promise.all([waitFor(p1), waitFor(p2)]);
  assert.deepEqual(parallel.map((x) => x.status).sort(), ['error', 'ready'], JSON.stringify(parallel.map((x) => x.errorMessage)));
  assert.match(parallel.find((x) => x.status === 'error').errorMessage, /^Free-trial encoding quota reached \(120 min\)/);
  const [[up]] = await c.query('SELECT SUM(encoding_sec) AS s FROM usage_monthly WHERE org_id = ?', [org.id]);
  assert.equal(Number(up.s), 120 * 60 - 3);
  const [[held]] = await c.query('SELECT COUNT(*) AS n FROM usage_reservations WHERE org_id = ?', [org.id]);
  assert.equal(Number(held.n), 0);
  ok(`two parallel jobs on the last 9 trial seconds: one ready, one refused, usage ${up.s} / 7200 s, no reservation left`);

  // Canceled while the API still serves a cached active entitlement: the worker refuses.
  await c.query("UPDATE organizations SET subscription_status = 'active', current_period_end = NULL WHERE id = ?", [org.id]);
  await c.query('DELETE FROM usage_monthly WHERE org_id = ?', [org.id]);
  const lapsed = await uploadOne('e2e-canceled');
  await c.query("UPDATE organizations SET subscription_status = 'canceled' WHERE id = ?", [org.id]);
  r = await api('POST', `/v1/assets/${lapsed}/process`, {}, token);
  assert.equal(r.status, 200, 'the API entitlement cache still says active');
  const a6 = await waitFor(lapsed);
  assert.equal(a6.status, 'error');
  assert.match(a6.errorMessage, /no active subscription/);
  const [[u6]] = await c.query('SELECT COUNT(*) AS n FROM usage_monthly WHERE org_id = ?', [org.id]);
  assert.equal(Number(u6.n), 0);
  ok(`worker refuses new processing for a canceled org: "${a6.errorMessage}"`);

  // Storage: the trial's 25 GB, with almost everything already used by another asset.
  await c.query("UPDATE organizations SET subscription_status = 'trialing', current_period_end = ? WHERE id = ?", [trialEnd, org.id]);
  const limitBytes = 25 * 1_000_000_000;
  const [[used]] = await c.query('SELECT COALESCE(SUM(storage_bytes), 0) AS s FROM assets WHERE org_id = ?', [org.id]);
  await c.query("INSERT INTO assets (id, org_id, title, playback_id, status, storage_bytes) VALUES ('e2efill', ?, 'fill', 'e2efillpb', 'ready', ?)", [org.id, limitBytes - Number(used.s) - 1]);
  r = await api('POST', '/v1/assets', { title: 'e2e-one-byte' }, token);
  const oneByte = r.json.data.id;
  r = await api('PUT', `/v1/assets/${oneByte}/upload`, video, token, { 'content-type': 'video/mp4' });
  assert.equal(r.status, 402, JSON.stringify(r.json)); assert.equal(r.json.code, 'storage_limit');
  const [[ob]] = await c.query('SELECT status, storage_bytes FROM assets WHERE id = ?', [oneByte]);
  assert.equal(ob.status, 'created'); assert.equal(Number(ob.storage_bytes), 0);
  ok('upload with one byte left → 402 storage_limit, nothing kept');

  // The source fits, its renditions do not: refused before anything is published.
  await c.query('UPDATE assets SET storage_bytes = storage_bytes + 1 - ? WHERE id = ?', [video.length + 1000, 'e2efill']);
  const tight = await uploadOne('e2e-outputs-too-big');
  const [[tb]] = await c.query('SELECT storage_bytes FROM assets WHERE id = ?', [tight]);
  assert.equal(Number(tb.storage_bytes), video.length); ok('an unprocessed upload counts against storage right away');
  r = await api('POST', `/v1/assets/${tight}/process`, {}, token);
  const a7 = await waitFor(tight);
  assert.equal(a7.status, 'error'); assert.match(a7.errorMessage, /^Free-trial storage limit reached \(25 GB\)/);
  const [[total]] = await c.query('SELECT SUM(storage_bytes) AS s FROM assets WHERE org_id = ?', [org.id]);
  assert.ok(Number(total.s) <= limitBytes, `${total.s} <= ${limitBytes}`);
  r = await api('GET', '/v1/auth/me', undefined, token);
  assert.ok(r.json.data.usage.storageBytes <= limitBytes);
  ok(`renditions that would cross 25 GB are refused before upload (stored ${total.s} / ${limitBytes})`);

  await c.end();
} finally {
  apiProc.child.kill('SIGTERM'); workerProc.child.kill('SIGTERM');
  await Promise.all([apiProc.exited, workerProc.exited]);
  rmSync(SCRATCH, { recursive: true, force: true });
}
console.log(`\n${passed} checks passed`);
