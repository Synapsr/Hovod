import assert from 'node:assert/strict';
import { assets, ASSET_STATUS, playbackSessions, SOURCE_TYPE, type createDb } from '@hovod/db';
import { parseAssetListQuery } from '../src/services/asset-list.js';
import { listAssets } from '../src/services/asset-page.js';

export async function checkAssetList(db: ReturnType<typeof createDb>['db']) {
  const orgId = 'library';
  const list = (params: Record<string, unknown> = {}) => listAssets(db, orgId, parseAssetListQuery(params));
  const { READY, ERROR, CREATED, UPLOADED, QUEUED, PROCESSING } = ASSET_STATUS;
  const titles = ['Zoo', 'Alpha', 'Alpha', 'Beta', 'Zoo', 'Beta', '雪'.repeat(255)];
  const statuses = [READY, ERROR, CREATED, UPLOADED, QUEUED, PROCESSING, READY];
  const durations = [10, 0, null, 10, null, null, 20];
  const rows = titles.map((title, i) => ({
    id: 'abcdefg'[i], orgId, playbackId: 'list-' + i, status: statuses[i], title,
    sourceType: SOURCE_TYPE.UPLOAD, customMetadata: { tag: 'match' }, durationSec: durations[i],
    createdAt: new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 2))),
  }));
  await db.insert(assets).values([...rows, { ...rows[0], orgId: 'other', id: 'other', playbackId: 'outside' }]);
  const now = Date.now();
  const session = (id: string, assetId: string, watchedSec: number, maxPositionSec: number, age = 1) => ({
    id, orgId, assetId, watchedSec, maxPositionSec, playbackId: 'list-' + assetId,
    startedAt: new Date(now - age * 86_400_000),
  });
  await db.insert(playbackSessions).values([
    session('watch', 'a', 1, 0, 29), session('seek', 'a', 0, 1), session('both', 'b', 1, 1),
    session('also', 'g', 1, 1), session('old', 'c', 5, 5, 31), session('empty', 'd', 0, 0),
    { ...session('foreign', 'a', 1, 1), orgId: 'other' },
  ]);

  const initial = await list();
  assert.deepEqual(initial.pagination, { limit: 50, total: 7, hasMore: false, nextCursor: null });
  assert.equal(initial.data.map((a) => a.id).join(''), 'gfedcba');
  assert.ok(!('counts' in initial) && !('views30d' in initial.data[0]));
  const expectedViews = new Map([['a', 2], ['b', 1], ['g', 1]]);
  const orders = {
    created_at: 'abcdefg', '-created_at': 'gfedcba',
    title: 'bcdfaeg', '-title': 'geafdcb',
    duration: 'badgcef', '-duration': 'gdabfec',
  };
  for (const [sort, expected] of Object.entries(orders)) {
    let cursor: string | null = null;
    let seen = '';
    do {
      const result = await list({ sort, limit: 1, include: 'views', cursor: cursor ?? undefined });
      assert.equal(result.data.length, 1);
      const [asset] = result.data;
      assert.equal(asset.views30d, expectedViews.get(asset.id) ?? 0);
      seen += asset.id;
      assert.ok(seen.length <= rows.length, sort);
      cursor = result.pagination.nextCursor;
      assert.equal(result.pagination.hasMore, !!cursor);
    } while (cursor);
    assert.equal(seen, expected, sort);
  }
  assert.deepEqual(await list({ cursor: '' }), initial);
  const first = await list({ sort: '-duration', limit: 1 });
  await assert.rejects(list({ sort: 'duration', cursor: first.pagination.nextCursor }), { statusCode: 400 });
  for (const values of [['+275760-09-13T00:00:00.000Z', 'a'], ['created_at', '-000001-01-01T00:00:00.000Z', 'a']]) {
    const cursor = Buffer.from(JSON.stringify(values)).toString('base64url');
    const sort = values.length === 2 ? '-created_at' : 'created_at';
    await assert.rejects(list({ sort, cursor }), { statusCode: 400 });
  }

  await db.insert(assets).values([
    { ...rows[0], id: 'h', playbackId: 'url', sourceType: SOURCE_TYPE.URL },
    { ...rows[0], id: 'i', playbackId: 'tag', customMetadata: { tag: 'miss' } },
  ]);
  const filters = { q: 'oo', sourceType: SOURCE_TYPE.UPLOAD, 'metadata.tag': 'match', include: 'counts,views' };
  const filtered = await list({ ...filters, status: READY });
  assert.deepEqual(filtered.counts, { all: 2, ready: 1, processing: 1, error: 0, waiting: 0 });
  assert.deepEqual(filtered.data.map((row) => [row.id, row.views30d]), [['a', 2]]);
  assert.ok(!('total' in filtered.pagination));
  const all = await list({ include: 'counts', limit: 2 });
  assert.deepEqual(all.counts, { all: 9, ready: 4, processing: 3, error: 1, waiting: 1 });
  assert.equal(all.pagination.total, 9);
  assert.deepEqual((await list({ include: 'counts', cursor: all.pagination.nextCursor })).counts, all.counts);
  assert.deepEqual((await list({ ...filters, q: 'missing' })).counts,
    { all: 0, ready: 0, processing: 0, error: 0, waiting: 0 });
}
