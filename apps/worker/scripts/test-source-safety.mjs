import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { assets, SOURCE_ARCHIVE, ASSET_STATUS, createDb, S3_PATHS } from '@hovod/db';
import { archiveSource, archiveTimeoutMs, initialArchiveMetadata, retryArchives } from '../dist/archive.js';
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

test('archive deadline includes transfer time at 1 MiB/s', () => {
  assert.equal(archiveTimeoutMs(0), 600_000);
  assert.equal(archiveTimeoutMs(5 * 1024 ** 3), 5_720_000);
});

const dbTest = { skip: !process.env.HOVOD_TEST_DATABASE_URL };

async function pendingArchive(t, name = 'input.mp4') {
  const dir = await scratch(t);
  await mkdir(path.join(dir, 'clip'));
  const file = path.join(dir, 'clip', name);
  const key = `${S3_PATHS.SOURCES_PREFIX}/clip/${name}`;
  await writeFile(file, 'video');
  const { db, pool } = createDb(process.env.HOVOD_TEST_DATABASE_URL, { connectionLimit: 1 });
  t.after(() => pool.end());
  await pool.query(`CREATE TEMPORARY TABLE assets (
    id VARCHAR(36) PRIMARY KEY, source_key VARCHAR(512), status VARCHAR(32), metadata JSON,
    error_message VARCHAR(1024), updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await pool.query("INSERT INTO assets VALUES ('clip', ?, ?, JSON_OBJECT('other', 42), NULL, NOW())", [key, ASSET_STATUS.READY]);
  await db.update(assets).set({ metadata: initialArchiveMetadata(5) });
  const state = async () => {
    const [[row]] = await pool.query('SELECT metadata, status, error_message FROM assets');
    assert.equal(row.status, ASSET_STATUS.READY);
    assert.equal(row.error_message, null);
    const metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
    assert.equal(metadata.other, 42);
    return metadata.sourceArchive;
  };
  const expire = () => pool.query("UPDATE assets SET metadata = JSON_SET(metadata, '$.sourceArchive.due', 0)");
  const sweep = (send, live = false) => retryArchives(db, { send }, 'bucket', dir, async () => live);
  return { dir, file, key, db, pool, state, expire, sweep };
}

test('pending archives survive failures, skip live jobs and retry once across concurrent sweeps', dbTest, async (t) => {
  const { dir, file, state, expire, sweep } = await pendingArchive(t);
  let puts = 0;
  const send = async (command) => {
    if (command instanceof PutObjectCommand) {
      puts++;
      for await (const chunk of command.input.Body) assert.equal(chunk.toString(), 'video');
      return {};
    }
    return { ContentLength: puts === 1 ? 1 : 5 };
  };
  await sweep(send, true);
  assert.equal(puts, 0);
  await sweep(send);
  await sweep(send);
  assert.equal(puts, 1);
  assert.equal(await readFile(file, 'utf8'), 'video');
  assert.equal((await state()).status, SOURCE_ARCHIVE.PENDING);
  await expire();
  await Promise.all([sweep(send), sweep(send)]);
  assert.equal(puts, 2);
  assert.equal(await state(), undefined);
  assert.deepEqual(await readdir(dir), []);
});

test('the file named by the source key is archived, then the whole upload directory is removed', dbTest, async (t) => {
  const { dir, key, state, sweep } = await pendingArchive(t, 'input.Ab3_x-9.mp4');
  // A stray attempt file that never committed, and a legacy name: neither is the source
  await writeFile(path.join(dir, 'clip', 'input.mp4'), 'stale');
  await writeFile(path.join(dir, 'clip', 'input.zz9.mp4'), 'other attempt');
  const puts = [];
  await sweep(async (command) => {
    if (command instanceof PutObjectCommand) {
      let body = '';
      for await (const chunk of command.input.Body) body += chunk;
      puts.push([command.input.Key, body]);
      return {};
    }
    return { ContentLength: 5 };
  });
  assert.deepEqual(puts, [[key, 'video']]);
  assert.equal(await state(), undefined);
  assert.deepEqual(await readdir(dir), []);
});

test('a source key that is not a direct upload file is never archived', dbTest, async (t) => {
  const { pool, state, sweep, file } = await pendingArchive(t);
  for (const bad of ['key', 'sources/other/input.mp4', 'sources/clip/../clip/input.mp4', 'sources/clip/source.mov']) {
    await pool.query("UPDATE assets SET source_key = ?, metadata = JSON_SET(metadata, '$.sourceArchive.due', 0, '$.sourceArchive.status', ?)", [bad, SOURCE_ARCHIVE.PENDING]);
    let sends = 0;
    await sweep(async () => { sends++; return {}; });
    assert.equal(sends, 0, bad);
    assert.equal((await state()).status, SOURCE_ARCHIVE.PENDING, bad);
    assert.equal(await readFile(file, 'utf8'), 'video');
  }
});

test('a deletion between selection and claim prevents the PUT', dbTest, async (t) => {
  const { dir, db, pool } = await pendingArchive(t);
  let puts = 0;
  await retryArchives(db, { send: async () => { puts++; } }, 'bucket', dir, async () => {
    await pool.query('DELETE FROM assets');
    return false;
  });
  assert.equal(puts, 0);
});

test('a stale upload cannot clear a newer claim or remove either copy', dbTest, async (t) => {
  const { file, pool, state, sweep } = await pendingArchive(t);
  let deletes = 0;
  await sweep(async (command) => {
    if (command instanceof PutObjectCommand) {
      command.input.Body.destroy();
      await pool.query("UPDATE assets SET metadata = JSON_SET(metadata, '$.sourceArchive.owner', 'new-owner')");
    }
    if (command instanceof DeleteObjectCommand) deletes++;
    return { ContentLength: 5 };
  });
  assert.equal((await state()).owner, 'new-owner');
  assert.equal(await readFile(file, 'utf8'), 'video');
  assert.equal(deletes, 0);
});

for (const removed of [false, true]) {
  test(`deletion mid-PUT removes the late object (local already removed: ${removed})`, dbTest, async (t) => {
    const { dir, pool, sweep } = await pendingArchive(t);
    const keys = new Set();
    let puts = 0;
    await sweep(async (command) => {
      const { input } = command;
      if (command instanceof PutObjectCommand) {
        for await (const chunk of input.Body) assert.equal(chunk.toString(), 'video');
        puts++;
        await pool.query('DELETE FROM assets');
        if (removed) await rm(path.join(dir, 'clip'), { recursive: true });
        keys.add(input.Key);
      } else if (command instanceof DeleteObjectCommand) {
        keys.delete(input.Key);
      }
      return { ContentLength: 5 };
    });
    assert.equal(puts, 1);
    assert.equal(keys.size, 0);
    assert.deepEqual(await readdir(dir), []);
  });
}

test('missing local originals resolve once against storage', dbTest, async (t) => {
  const { file, state, sweep, db } = await pendingArchive(t);
  await rm(file);
  for (const found of [true, false]) {
    await db.update(assets).set({ metadata: initialArchiveMetadata(5) });
    let heads = 0;
    const send = async (command) => {
      assert.ok(command instanceof HeadObjectCommand);
      heads++;
      if (!found) throw Object.assign(new Error('missing'), { name: 'NotFound' });
      return { ContentLength: 5 };
    };
    await sweep(send);
    await sweep(send);
    assert.equal(heads, 1);
    assert.equal(await state(), undefined);
  }
});

test('heartbeat renews a slow upload and prevents a concurrent claim', dbTest, async (t) => {
  const { sweep, state, expire } = await pendingArchive(t);
  let heartbeat;
  const interval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (fn, ms, ...args) => {
    if (ms === 60_000) heartbeat = fn;
    return interval(fn, ms, ...args);
  });
  let puts = 0;
  const send = async (command) => {
    if (command instanceof PutObjectCommand) {
      puts++;
      command.input.Body.destroy();
      await expire();
      heartbeat();
      assert.ok((await state()).due > Date.now() / 1000 + 170);
      await sweep(send);
    }
    return { ContentLength: 5 };
  };
  await sweep(send);
  assert.equal(puts, 1);
  assert.equal(await state(), undefined);
});

test('retry delays double up to one hour and stop after eight failures', dbTest, async (t) => {
  const { file, state, expire, sweep } = await pendingArchive(t);
  let puts = 0;
  const send = async (command) => {
    command.input.Body.destroy();
    puts++;
    throw new Error('offline');
  };
  for (const delay of [60, 120, 240, 480, 960, 1920, 3600]) {
    await sweep(send);
    const archive = await state();
    assert.equal(archive.status, SOURCE_ARCHIVE.PENDING);
    assert.ok(Math.abs(archive.due - Date.now() / 1000 - delay) < 3);
    await expire();
  }
  await sweep(send);
  await expire();
  await sweep(send);
  assert.equal(puts, 8);
  assert.equal((await state()).status, SOURCE_ARCHIVE.ATTENTION);
  assert.equal(await readFile(file, 'utf8'), 'video');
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
