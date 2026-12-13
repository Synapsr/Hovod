import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
    { id: 'a', orgId: 'org', files: [{ bytes: 42, skipped: true }], errors: [] },
    { id: 'b', orgId: 'org', files: [{ bytes: 9, skipped: false }], errors: ['source: HTTP 404'] },
  ];
  const report = manifest('https://example.test', entries);
  assert.equal(report.orgId, 'org');
  assert.deepEqual(report.summary, {
    assets: 2, files: 2, skipped: 1, bytes: 51, failures: [{ id: 'b', error: 'source: HTTP 404' }],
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
    } else {
      res.end(JSON.stringify({ data: { ...item, id: req.url.split('/').at(-1) } }));
    }
  });
  const result = await run(options, 'test');
  assert.deepEqual(result.assets.map(asset => asset.id), ['a', 'b']);
  assert.deepEqual(result.summary.failures, [{ id: 'b', error: 'source: HTTP 404' }]);
  assert.deepEqual(JSON.parse(await readFile(join(options.out, 'manifest.json'))), result);
});
