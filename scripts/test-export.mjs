import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { download, manifest, run } from './hovod-export.mjs';

async function fixture(t, handler) {
  const out = await mkdtemp(join(tmpdir(), 'export-test-'));
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    await rm(out, { recursive: true, force: true });
  });
  return { url: 'http://127.0.0.1:' + server.address().port, out, concurrency: 2 };
}

test('retries transient errors and short files, skips verified files, preserves good copies on failure', async t => {
  let calls = 0;
  const { url, out } = await fixture(t, (req, res) => {
    calls++;
    if (calls === 1) res.writeHead(503).end();
    else if (calls === 2) res.end('bad');
    else if (calls === 3) res.end('video');
    else res.writeHead(404).end();
  });
  const file = join(out, 'video');
  await writeFile(file, 'x');
  assert.deepEqual(await download(url, file, 5), { bytes: 5, skipped: false });
  assert.deepEqual(await download(url, file, 5), { bytes: 5, skipped: true });
  assert.equal(calls, 3);
  await assert.rejects(download(url, file, 6), /HTTP 404/);
  assert.equal(calls, 4);
  assert.equal(await readFile(file, 'utf8'), 'video');
  await assert.rejects(readFile(file + '.part'), { code: 'ENOENT' });
});

test('manifest counts completed and reused bytes and identifies partial assets', () => {
  const entries = [
    { id: 'a', orgId: 'org', original: true, files: [{ bytes: 42, skipped: true }], errors: [] },
    { id: 'b', orgId: 'org', files: [{ bytes: 9, skipped: false }], errors: ['source: HTTP 404'] },
  ];
  const report = manifest('https://example.test', entries);
  assert.equal(report.orgId, 'org');
  assert.deepEqual(report.summary, {
    assets: 2, originals: 1, derived: 0, noSource: 0, nothingExported: false, files: 2, skipped: 1, bytes: 51, failures: [{ id: 'b', error: 'source: HTTP 404' }],
  });
  assert.equal(manifest('https://example.test', []).summary.bytes, 0);
});

test('follows asset cursors, keeps credentials off storage requests and reports partial results', async t => {
  const options = await fixture(t, (req, res) => {
    if (req.url === '/media') {
      assert.equal(req.headers['x-api-key'], undefined);
      return res.end('video');
    }
    assert.equal(req.headers['x-api-key'], 'test');
    const page = req.url.includes('cursor=next');
    const id = page ? 'b' : 'a';
    const item = { id, orgId: 'org', sourceKey: 'key' };
    if (req.url.startsWith('/v1/assets?')) {
      res.end(JSON.stringify({ data: [item], pagination: { hasMore: !page, nextCursor: page ? null : 'next' } }));
    } else if (req.url.includes('/export?')) {
      res.end(JSON.stringify({ data: { comments: [], reactions: [], tracks: {} }, pagination: { hasMore: false } }));
    } else if (req.url.includes('/analytics?')) {
      res.end(JSON.stringify({ data: { timeSeries: [] } }));
    } else if (req.url.endsWith('/download')) {
      if (req.url.includes('/b/')) res.writeHead(404).end();
      else res.end(JSON.stringify({ data: { downloadUrl: options.url + '/media', fileSizeBytes: 5 } }));
    } else if (req.url.endsWith('/export/source')) {
      res.writeHead(404).end();
    } else {
      res.end(JSON.stringify({ data: { ...item, id: req.url.split('/').at(-1) } }));
    }
  });
  const result = await run(options, 'test');
  assert.deepEqual(result.assets.map(asset => asset.id), ['a', 'b']);
  assert.deepEqual(result.summary.failures, [{ id: 'b', error: 'source: HTTP 404' }]);
  assert.deepEqual(JSON.parse(await readFile(join(options.out, 'manifest.json'))), result);
});

test('reads an original from the server volume while it is being archived', async t => {
  const options = await fixture(t, (req, res) => {
    assert.equal(req.headers['x-api-key'], 'test');
    const item = { id: 'a', orgId: 'org', status: 'ready', sourceKey: 'key' };
    if (req.url.startsWith('/v1/assets?')) {
      res.end(JSON.stringify({ data: [item], pagination: {} }));
    } else if (req.url.includes('/export?')) {
      res.end(JSON.stringify({ data: { comments: [], reactions: [], tracks: {} }, pagination: {} }));
    } else if (req.url.includes('/analytics?')) {
      res.end(JSON.stringify({ data: { timeSeries: [] } }));
    } else if (req.url.endsWith('/download')) {
      res.writeHead(409).end(JSON.stringify({ error: 'Original is still being archived', code: 'archive_pending' }));
    } else if (req.url.endsWith('/export/source')) {
      res.end('local');
    } else {
      res.end(JSON.stringify({ data: item }));
    }
  });
  const result = await run(options, 'test');
  assert.deepEqual(result.summary.failures, []);
  assert.equal(result.assets[0].original, true);
  assert.equal(await readFile(join(options.out, 'a/source.mp4'), 'utf8'), 'local');
});

test('reads an original from the server volume before it was ever archived', async t => {
  const options = await fixture(t, (req, res) => {
    const item = { id: 'a', orgId: 'org', status: 'error', sourceKey: 'key' };
    if (req.url.startsWith('/v1/assets?')) {
      res.end(JSON.stringify({ data: [item], pagination: {} }));
    } else if (req.url.includes('/export?')) {
      res.end(JSON.stringify({ data: { comments: [], reactions: [], tracks: {} }, pagination: {} }));
    } else if (req.url.includes('/analytics?')) {
      res.end(JSON.stringify({ data: { timeSeries: [] } }));
    } else if (req.url.endsWith('/download')) {
      // Processing failed before the original reached object storage.
      res.writeHead(404).end(JSON.stringify({ error: 'Not found' }));
    } else if (req.url.endsWith('/export/source')) {
      res.end('local');
    } else {
      res.end(JSON.stringify({ data: item }));
    }
  });
  const result = await run(options, 'test');
  assert.deepEqual(result.summary.failures, []);
  assert.equal(result.assets[0].original, true);
  assert.equal(await readFile(join(options.out, 'a/source.mp4'), 'utf8'), 'local');
});

test('symlinked CLI reports empty catalogs and exports derived media while skipping abandoned uploads', async t => {
  const items = [];
  let hlsOnly = false;
  const options = await fixture(t, (req, res) => {
    assert.equal(req.method, 'GET');
    if (req.url.startsWith('/hls/')) {
      assert.equal(req.headers['x-api-key'], undefined);
      if (req.url.endsWith('/master.m3u8')) return res.end('#EXTM3U\n1080p/index.m3u8\n1080p-av1-Ab3_x-9z/index.m3u8');
      if (req.url.endsWith('/1080p/index.m3u8')) return res.end('#EXTM3U\nsegment.ts');
      if (req.url.endsWith('/index.m3u8')) return res.end('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\nsegment_00000.m4s');
      if (req.url.endsWith('/init.mp4')) return res.end('init');
      return res.end('segment');
    }
    if (req.url === '/media') {
      assert.equal(req.headers['x-api-key'], undefined);
      return res.end('video');
    }
    assert.equal(req.headers['x-api-key'], 'test');
    const id = req.url.split('/')[3];
    if (req.url.startsWith('/v1/assets?')) {
      res.end(JSON.stringify({ data: items, pagination: {} }));
    } else if (req.url.includes('/export?')) {
      res.end(JSON.stringify({ data: { comments: [], reactions: [], tracks: {} }, pagination: {} }));
    } else if (req.url.includes('/analytics?')) {
      res.end(JSON.stringify({ data: { timeSeries: [] } }));
    } else if (req.url.includes('/download')) {
      assert.equal(req.url, '/v1/assets/imported/download?quality=1080p');
      if (hlsOnly) return res.writeHead(404).end();
      res.end(JSON.stringify({ data: { downloadUrl: options.url + '/media', fileSizeBytes: 5 } }));
    } else if (req.url.endsWith('/playback')) {
      res.end(JSON.stringify({ data: { manifestUrl: options.url + '/hls/master.m3u8' } }));
    } else {
      res.end(JSON.stringify({ data: items.find(item => item.id === id) }));
    }
  });
  const dir = join(options.out, 'linked');
  await symlink(fileURLToPath(new URL('.', import.meta.url)), dir, 'junction');
  const cli = (...args) => promisify(execFile)(process.execPath, [
    join(dir, 'hovod-export.mjs'), '--url', options.url, '--out', options.out, ...args,
  ], { env: { ...process.env, HOVOD_API_KEY: 'test' } });
  assert.match((await cli('--help')).stdout, /--dry-run/);
  const empty = error => error.code === 1 && JSON.parse(error.stdout).nothingExported;
  await assert.rejects(cli('--dry-run'), empty);
  await assert.rejects(cli(), empty);
  items.push({ id: 'abandoned', status: 'created', sourceKey: 'reserved', orgId: 'org' });
  await assert.rejects(cli(), empty);
  items.push({
    id: 'imported', status: 'ready', sourceUrl: 'https://example.invalid/video', orgId: 'org',
    renditions: [{ quality: '1080p', bitrateKbps: 6000 }, { quality: '360p', bitrateKbps: 1000 }],
  });
  // A URL import that failed before any output: nothing to export, not a failure.
  items.push({ id: 'broken', status: 'error', sourceUrl: 'https://example.invalid/missing', orgId: 'org' });
  const summary = JSON.parse((await cli()).stdout);
  assert.equal(summary.derived, 1);
  assert.equal(summary.noSource, 2);
  assert.equal(summary.nothingExported, false);
  assert.deepEqual(summary.failures, []);
  const report = JSON.parse(await readFile(join(options.out, 'manifest.json')));
  assert.equal(report.assets[0].noSource, true);
  assert.equal(report.assets[1].original, false);
  assert.equal(report.assets[1].files.at(-1).path, 'imported/download.mp4');
  assert.equal(await readFile(join(options.out, 'imported/download.mp4'), 'utf8'), 'video');

  hlsOnly = true;
  const fallback = JSON.parse((await cli()).stdout);
  assert.equal(fallback.derived, 1);
  assert.deepEqual(fallback.failures, []);
  assert.equal(await readFile(join(options.out, 'imported/hls/1080p/segment.ts'), 'utf8'), 'segment');
  // Fragmented MP4 needs its initialization file as much as its segments.
  const av1 = join(options.out, 'imported/hls/1080p-av1-Ab3_x-9z');
  assert.equal(await readFile(join(av1, 'init.mp4'), 'utf8'), 'init');
  assert.equal(await readFile(join(av1, 'segment_00000.m4s'), 'utf8'), 'segment');
});

test('renews expired links and resumes only a matching byte range', async t => {
  const { url, out } = await fixture(t, (req, res) => {
    if (req.url === '/expired') return res.writeHead(403).end();
    res.setHeader('ETag', '"v1"');
    if (!req.headers.range) return res.end('vid');
    assert.equal(req.headers.range, 'bytes=3-');
    assert.equal(req.headers['if-range'], '"v1"');
    res.writeHead(206, { 'Content-Range': 'bytes 3-4/5' }).end('eo');
  });
  const file = join(out, 'video');
  let renewals = 0;
  await download(url + '/expired', file, 5, false, {}, async () => url + '/' + ++renewals);
  assert.equal(renewals, 2);
  assert.equal(await readFile(file, 'utf8'), 'video');
  await assert.rejects(readFile(file + '.part.etag'), { code: 'ENOENT' });
});

test('a replaced object cannot be spliced onto an old partial download', async t => {
  const { url, out } = await fixture(t, (req, res) => {
    res.setHeader('ETag', '"new"');
    if (req.headers.range) return res.writeHead(206, { 'Content-Range': 'bytes 3-4/5' }).end('eo');
    res.end('video');
  });
  const file = join(out, 'video');
  await writeFile(file + '.part', 'old');
  await writeFile(file + '.part.etag', '"old"');
  await download(url, file, 5);
  assert.equal(await readFile(file, 'utf8'), 'video');
});
