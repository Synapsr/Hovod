import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { ARCHIVE_PENDING, ARCHIVE_RETRY, ASSET_STATUS, createDb, S3_PATHS } from '@hovod/db';
import { archiveSource, retryArchives } from '../dist/archive.js';
import { ffprobe, runProbe } from '../dist/ffmpeg.js';

async function scratch(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'source-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('probe timeout kills and reaps a hanging child', async (t) => {
  const pidFile = path.join(await scratch(t), 'pid');
  const program = "require('node:fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 5000)";
  await assert.rejects(runProbe(process.execPath, ['-e', program, pidFile], 1000), /timed out/);
  const pid = Number(await readFile(pidFile, 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});

test('both probe output streams are capped', async () => {
  for (const stream of ['stdout', 'stderr']) {
    await assert.rejects(runProbe(process.execPath, ['-e', `process.${stream}.write(Buffer.alloc(3 * 1024 * 1024))`]),
      /output limit/);
  }
});

test('failed PUT, missing HEAD or mismatched length never confirm the original', async (t) => {
  const file = path.join(await scratch(t), 'input.mp4');
  await writeFile(file, 'original');
  for (const failure of ['put', 'head', 'size']) {
    const s3 = { async send(command) {
      if (command instanceof PutObjectCommand) {
        for await (const chunk of command.input.Body) assert.equal(chunk.toString(), 'original');
        if (failure === 'put') throw new Error('failed put');
        return {};
      }
      if (failure === 'head') throw new Error('failed head');
      return { ContentLength: 7 };
    } };
    await assert.rejects(archiveSource(s3, 'bucket', 'key', file), /failed put|failed head|size mismatch/);
    assert.equal(await readFile(file, 'utf8'), 'original');
  }
});

test('a same-size replacement during archival must be retained', async (t) => {
  const file = path.join(await scratch(t), 'input.mp4');
  await writeFile(file, 'first');
  const s3 = { async send(command) {
    if (command instanceof PutObjectCommand) {
      for await (const chunk of command.input.Body) assert.equal(chunk.toString(), 'first');
      await rename(file, file + '.old');
      await writeFile(file, 'other');
      return {};
    }
    return { ContentLength: 5 };
  } };
  await assert.rejects(archiveSource(s3, 'bucket', 'key', file), /changed during archival/);
  assert.equal(await readFile(file, 'utf8'), 'other');
});

test('pending archives survive failures, skip live jobs and retry once across concurrent sweeps', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async (t) => {
  const dir = await scratch(t);
  await mkdir(path.join(dir, 'clip'));
  const file = path.join(dir, 'clip/input.mp4');
  await writeFile(file, 'video');
  const { db, pool } = createDb(process.env.HOVOD_TEST_DATABASE_URL, { connectionLimit: 1 });
  t.after(() => pool.end());
  await pool.query(`CREATE TEMPORARY TABLE assets (
    id VARCHAR(36) PRIMARY KEY, source_key VARCHAR(512), status VARCHAR(32),
    error_message VARCHAR(1024), updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await pool.query("INSERT INTO assets VALUES ('clip', 'key', ?, ?, NOW())", [ASSET_STATUS.READY, ARCHIVE_PENDING]);
  let puts = 0;
  const s3 = { async send(command) {
    if (command instanceof PutObjectCommand) {
      puts++;
      for await (const chunk of command.input.Body) assert.equal(chunk.toString(), 'video');
      return {};
    }
    return { ContentLength: puts === 1 ? 1 : 5 };
  } };
  const sweep = (live = false) => retryArchives(db, s3, 'bucket', dir, async () => live);
  await sweep(true);
  assert.equal(puts, 0);
  await sweep();
  await sweep();
  assert.equal(puts, 1);
  assert.equal(await readFile(file, 'utf8'), 'video');
  const state = async () => (await pool.query('SELECT status, error_message FROM assets'))[0][0];
  assert.deepEqual(await state(), { status: ASSET_STATUS.READY, error_message: ARCHIVE_RETRY });
  await pool.query('UPDATE assets SET updated_at = NOW() - INTERVAL 1 HOUR');
  await Promise.all([sweep(), sweep()]);
  assert.equal(puts, 2);
  assert.deepEqual(await state(), { status: ASSET_STATUS.READY, error_message: null });
  assert.deepEqual(await readdir(dir), []);
});

test('partial extraction publishes nothing and later failures preserve only finished tracks', async (t) => {
  const dir = await scratch(t);
  const originalPath = process.env.PATH;
  t.after(() => { process.env.PATH = originalPath; });
  Object.assign(process.env, {
    PATH: dir + path.delimiter + originalPath, DATABASE_URL: 'unused',
    S3_BUCKET: 'test', S3_ENDPOINT: 'http://localhost', S3_REGION: 'test',
    S3_ACCESS_KEY_ID: 'test', S3_SECRET_ACCESS_KEY: 'test',
    AI_ENABLED: 'true', WHISPER_API_URL: 'http://localhost/transcribe', WHISPER_API_KEY: 'test',
    LLM_PROVIDER: 'custom', LLM_API_KEY: 'test', LLM_MODEL: 'test', LLM_API_URL: 'http://localhost',
  });
  const { processAi } = await import('../dist/ai/process.js');
  const { s3, uploadFiles } = await import('../dist/s3.js');
  const db = { update: () => ({ set: () => ({ where: async () => {} }) }) };
  const run = () => processAi({ assetId: 'clip', aiJobId: 'job', sourcePath: 'input', outputDir: dir, durationSec: 1, db });
  const binary = (name, code) => writeFile(path.join(dir, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
  const checkInput = "if (!process.argv.join(' ').includes('-protocol_whitelist file')) process.exit(2);";
  await binary('ffprobe', checkInput + 'console.log(JSON.stringify({format:{duration:"1"}}))');
  assert.equal((await ffprobe('input')).duration, 1);
  const extract = checkInput + "require('node:fs').writeFileSync(process.argv.at(-1).replace('%03d', '000'), 'audio');";
  await binary('ffmpeg', extract + 'process.exit(1)');
  assert.deepEqual(await run(), []);
  assert.deepEqual(await readdir(path.join(dir, 'ai')), []);
  assert.equal((await readdir(dir)).some((name) => name.startsWith('audio-')), false);

  await binary('ffmpeg', extract);
  await writeFile(path.join(dir, 'ai/leftover.mp3'), 'private');
  t.mock.method(globalThis, 'fetch', async (url) => url.endsWith('/transcribe')
    ? Response.json({ text: 'hello', duration: 1 }) : new Response('unavailable', { status: 503 }));
  const tracks = await run();
  assert.deepEqual(tracks, [S3_PATHS.AI_TRANSCRIPT, S3_PATHS.AI_SUBTITLES]);
  const keys = [];
  t.mock.method(s3, 'send', async ({ input }) => {
    keys.push(input.Key);
    input.Body.destroy();
  });
  await uploadFiles(dir, 'playback/clip', tracks);
  assert.deepEqual(keys.sort(), ['playback/clip/ai/subtitles.vtt', 'playback/clip/ai/transcript.json']);
});
