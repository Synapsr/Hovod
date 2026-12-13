import assert from 'node:assert/strict';
import test from 'node:test';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'bullmq';
import { eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { DeleteObjectsCommand, ListMultipartUploadsCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { aiJobs, AI_JOB_STATUS, apiKeys, assets, ASSET_STATUS, ID_LENGTH, jobs, JOB_STATUS, JOB_TYPE, organizations, SOURCE_TYPE, users } from '@hovod/db';

// Requires a migrated test database, an idle Redis queue and a test bucket.
test('DELETE protects busy assets, keeps failed deletions retryable and aborts multipart uploads', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL || !process.env.HOVOD_TEST_REDIS_URL || !process.env.HOVOD_TEST_S3_ENDPOINT,
}, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hovod-delete-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  Object.assign(process.env, {
    DATABASE_URL: process.env.HOVOD_TEST_DATABASE_URL, REDIS_URL: process.env.HOVOD_TEST_REDIS_URL,
    S3_ENDPOINT: process.env.HOVOD_TEST_S3_ENDPOINT, S3_REGION: 'us-east-1',
    S3_BUCKET: process.env.HOVOD_TEST_S3_BUCKET ?? 'hovod-vod',
    S3_ACCESS_KEY_ID: process.env.HOVOD_TEST_S3_KEY ?? 'minioadmin',
    S3_SECRET_ACCESS_KEY: process.env.HOVOD_TEST_S3_SECRET ?? 'minioadmin',
    S3_PUBLIC_BASE_URL: process.env.HOVOD_TEST_S3_ENDPOINT, UPLOAD_DIR: dir,
    JWT_SECRET: 'x'.repeat(40), HOVOD_CLOUD: 'false',
  });
  delete process.env.WEBHOOK_URL;
  const { db, pool } = await import('../dist/db.js');
  const { transcodeJobId, transcodeQueue, analyticsQueue } = await import('../dist/queue.js');
  const { s3Client } = await import('../dist/s3.js');
  const { assetRoutes } = await import('../dist/routes/assets.js');
  const { createServer } = await import('../dist/server.js');
  const { generateApiKey } = await import('../dist/services/cloud.js');
  let logs = '';
  const app = createServer({ write(line) { logs += line; } });
  const id = nanoid(ID_LENGTH.ASSET);
  const orgId = nanoid(ID_LENGTH.ORG);
  // The direct upload checks its credential again once the body is in, so the
  // requests carry a real API key of this organization.
  const userId = nanoid(ID_LENGTH.USER);
  const keyId = nanoid(ID_LENGTH.API_KEY);
  const key = generateApiKey(process.env.JWT_SECRET);
  const url = '/v1/assets/' + id;
  const remove = () => app.inject({ method: 'DELETE', url });
  const Bucket = process.env.S3_BUCKET;
  const Key = 'playback/' + id + '/poster.jpg';
  t.after(async () => {
    await app.close();
    await transcodeQueue.remove(transcodeJobId(id));
    await Promise.all([analyticsQueue.close(), transcodeQueue.close()]);
    await db.delete(assets).where(eq(assets.id, id));
    await db.delete(organizations).where(eq(organizations.id, orgId));
    await db.delete(users).where(eq(users.id, userId));
    await pool.end();
    s3Client.destroy();
  });
  await db.insert(users).values({ id: userId, email: userId + '@example.test', passwordHash: 'x', name: 'Delete test' });
  await db.insert(organizations).values({ id: orgId, name: 'Delete test', slug: 'delete-' + orgId.toLowerCase(), ownerId: userId });
  await db.insert(apiKeys).values({ id: keyId, orgId, name: 'Delete test', keyHash: key.hash, keyPrefix: key.prefix });
  app.addHook('onRequest', async request => { request.orgId = orgId; request.apiKeyId = keyId; });
  await app.register(assetRoutes);
  await db.insert(assets).values({ id, orgId, title: 'Delete test', playbackId: nanoid(ID_LENGTH.PLAYBACK), status: ASSET_STATUS.PROCESSING });
  const busy = await remove();
  assert.equal(busy.statusCode, 409, busy.body);
  assert.equal(busy.json().code, 'asset_busy');

  await db.update(assets).set({ status: ASSET_STATUS.READY }).where(eq(assets.id, id));
  const worker = new Worker(transcodeQueue.name, null, { connection: { url: process.env.REDIS_URL }, autorun: false });
  try {
    await transcodeQueue.add('transcode', { assetId: id }, { jobId: transcodeJobId(id) });
    const active = await worker.getNextJob('test-token');
    assert.equal(active.id, transcodeJobId(id));
    assert.equal((await remove()).statusCode, 409);
    // A connected Redis can stall after the upload check, while the worker is active.
    const stalled = t.mock.method(transcodeQueue, 'getJob', () => new Promise(() => {}));
    const unavailable = await Promise.race([
      remove(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('job lookup hung')), 5000).unref()),
    ]);
    stalled.mock.restore();
    assert.equal(unavailable.statusCode, 503, unavailable.body);
    assert.equal(unavailable.json().code, 'queue_unavailable');
    assert.ok(Number(unavailable.headers['retry-after']) > 0);
    assert.equal((await app.inject({ url })).statusCode, 200);
    // Simulate a worker taking the job between getState and the atomic removal.
    const state = t.mock.method(active, 'getState', async () => 'waiting');
    const lookup = t.mock.method(transcodeQueue, 'getJob', async () => active);
    const raced = await remove();
    lookup.mock.restore();
    state.mock.restore();
    assert.equal(raced.statusCode, 409, raced.body);
    assert.equal(raced.json().code, 'asset_busy');
    await active.moveToCompleted('ok', 'test-token', false);
    await active.remove();
  } finally {
    await worker.close();
  }

  await db.insert(aiJobs).values({ id: nanoid(ID_LENGTH.AI_JOB), assetId: id, status: AI_JOB_STATUS.PROCESSING });
  assert.equal((await remove()).statusCode, 409);
  await db.delete(aiJobs).where(eq(aiJobs.assetId, id));

  await db.update(assets).set({ status: ASSET_STATUS.CREATED }).where(eq(assets.id, id));
  const source = join(dir, id, 'input.mp4');
  await mkdir(join(dir, id));
  await writeFile(source, 'partial upload');
  assert.equal((await remove()).statusCode, 409);
  await rm(source);
  const direct = await app.inject({ method: 'PUT', url: url + '/upload', headers: { 'content-type': 'video/mp4', 'x-api-key': key.raw }, payload: 'video' });
  assert.equal(direct.statusCode, 200, direct.body);

  // Upload URLs are only signed while the asset waits for its source: start
  // again from a created asset with nothing on the upload volume.
  await db.update(assets).set({ status: ASSET_STATUS.CREATED, sourceKey: null, storageBytes: 0 }).where(eq(assets.id, id));
  await rm(join(dir, id), { recursive: true, force: true });
  const signed = await app.inject({ method: 'POST', url: url + '/upload-url' });
  assert.equal(signed.statusCode, 200, signed.body);
  assert.equal(new URL(signed.json().data.uploadUrl).searchParams.get('X-Amz-Expires'), '900');
  const ttl = await (await transcodeQueue.client).ttl('hovod:upload-put:' + id);
  assert.ok(ttl > 0 && ttl <= 900);
  assert.equal((await remove()).statusCode, 409);
  await s3Client.send(new PutObjectCommand({ Bucket, Key: signed.json().data.sourceKey, Body: 'source' }));
  const confirmed = await app.inject({ method: 'POST', url: url + '/upload-complete' });
  assert.equal(confirmed.statusCode, 200, confirmed.body);

  const processAsset = () => app.inject({ method: 'POST', url: url + '/process' });
  const queued = await processAsset();
  assert.equal(queued.statusCode, 200, queued.body);
  const jobId = queued.json().data.jobId;
  const job = await transcodeQueue.getJob(transcodeJobId(id));
  await job.remove();
  await transcodeQueue.add('transcode', { assetId: id, jobId }, { jobId: transcodeJobId(id), delay: 600_000 });
  await s3Client.send(new PutObjectCommand({ Bucket, Key, Body: 'poster' }));
  const send = s3Client.send.bind(s3Client);
  const mock = t.mock.method(s3Client, 'send', async command => command instanceof DeleteObjectsCommand && command.input.Delete.Objects.some(o => o.Key === Key)
    ? { Errors: [{ Key, Code: 'AccessDenied' }] } : send(command));
  const failed = await remove();
  mock.mock.restore();
  assert.equal(failed.statusCode, 502, failed.body);
  assert.equal(failed.json().code, 'asset_delete_incomplete');
  assert.match(failed.json().error, /1 object/);
  assert.equal((await app.inject({ url })).statusCode, 200);

  assert.equal(await transcodeQueue.getJob(transcodeJobId(id)), undefined);
  const [cancelled] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  assert.equal(cancelled.status, JOB_STATUS.FAILED);
  assert.match(cancelled.errorMessage, /cancelled/);
  assert.equal((await app.inject({ url })).json().data.status, ASSET_STATUS.ERROR);

  // A multipart upload starts while the asset waits for its source; an import
  // (written directly here, without its DNS check) can then move the asset on
  // while that upload is unfinished.
  await db.update(assets).set({ status: ASSET_STATUS.CREATED }).where(eq(assets.id, id));
  const upload = await app.inject({ method: 'POST', url: url + '/multipart/create' });
  assert.equal(upload.statusCode, 200, upload.body);
  await db.update(assets).set({ status: ASSET_STATUS.UPLOADED, sourceType: SOURCE_TYPE.URL, sourceUrl: 'https://example.com/video.mp4' }).where(eq(assets.id, id));
  const waiting = await processAsset();
  assert.equal(waiting.statusCode, 200, waiting.body);
  assert.equal(await transcodeQueue.getJobState(transcodeJobId(id)), 'waiting');

  const writes = [
    { method: 'PATCH', url: url + '/chapters', payload: { chapters: [] } },
    { method: 'PATCH', url: url + '/transcript', payload: { transcript: { language: 'en', text: '', duration: 0, segments: [] } } },
    { method: 'PUT', url: url + '/thumbnail', headers: { 'content-type': 'image/png' }, payload: 'image' },
    { method: 'POST', url: url + '/process' },
    { method: 'POST', url: url + '/multipart/create' },
    { method: 'POST', url: url + '/upload-url' },
  ];
  const concurrent = [];
  const duringCleanup = t.mock.method(s3Client, 'send', async command => {
    // Once, on the first listing (one per multipart key the asset may hold).
    if (command instanceof ListMultipartUploadsCommand && concurrent.length === 0) {
      // The row must be available to other transactions during storage calls.
      await db.transaction(tx => tx.execute(sql`SELECT id FROM assets WHERE id = ${id} FOR UPDATE NOWAIT`));
      for (const write of writes) concurrent.push((await app.inject(write)).statusCode);
    }
    return send(command);
  });
  const result = await remove();
  duringCleanup.mock.restore();
  assert.equal(result.statusCode, 200, result.body);
  assert.equal(result.json().data.deleted, true);
  assert.deepEqual(concurrent, writes.map(() => 409));
  for (const write of writes) assert.equal((await app.inject(write)).statusCode, 404);
  assert.equal(await transcodeQueue.getJob(transcodeJobId(id)), undefined);
  assert.equal((await app.inject({ url })).statusCode, 404);
  await assert.rejects(access(join(dir, id)), { code: 'ENOENT' });
  assert.equal((await send(new ListObjectsV2Command({ Bucket, Prefix: Key }))).KeyCount, 0);
  const uploads = await send(new ListMultipartUploadsCommand({ Bucket, Prefix: upload.json().data.key }));
  assert.equal(uploads.Uploads?.length ?? 0, 0);

  await t.test('a rejected enqueue rolls back and logs the cause without credentials', async (t) => {
    await db.insert(assets).values({ id, orgId, title: 'Rejected', playbackId: nanoid(ID_LENGTH.PLAYBACK), status: ASSET_STATUS.UPLOADED });
    t.mock.method(transcodeQueue, 'add', async () => { throw new Error('Connection refused redis://user:secret-password@localhost'); });
    const response = await processAsset();
    assert.equal(response.statusCode, 503, response.body);
    assert.equal(response.json().code, 'queue_unavailable');
    assert.equal((await app.inject({ url })).json().data.status, ASSET_STATUS.UPLOADED);
    assert.deepEqual(await db.select().from(jobs).where(eq(jobs.assetId, id)), []);
    assert.doesNotMatch(logs + response.body, /secret-password/);
    const warnings = logs.trim().split('\n').map(line => JSON.parse(line)).filter(log => log.level === 40);
    assert.ok(warnings.some(log => log.err?.message.includes('Connection refused')));
    await db.delete(assets).where(eq(assets.id, id));
  });

  for (const lookupFails of [false, true]) {
    await t.test(`lost enqueue acknowledgement preserves the job (lookup fails: ${lookupFails})`, { timeout: 6000 }, async (t) => {
      await db.insert(assets).values({ id, orgId, title: 'Late job', playbackId: nanoid(ID_LENGTH.PLAYBACK), status: ASSET_STATUS.UPLOADED });
      const add = transcodeQueue.add.bind(transcodeQueue);
      const getJob = transcodeQueue.getJob.bind(transcodeQueue);
      const ack = Promise.withResolvers();
      t.after(() => ack.resolve());
      t.mock.method(transcodeQueue, 'add', async (...args) => {
        const job = await add(...args);
        if (lookupFails) t.mock.method(transcodeQueue, 'getJob', async () => { throw new Error('Disconnected'); });
        await ack.promise;
        return job;
      });
      const response = await processAsset();
      const accepted = await getJob(transcodeJobId(id));
      assert.equal(await accepted.getState(), 'waiting');
      const [record] = await db.select().from(jobs).where(eq(jobs.id, accepted.data.jobId));
      assert.equal(record?.status, JOB_STATUS.QUEUED);
      assert.equal((await app.inject({ url })).json().data.status, ASSET_STATUS.QUEUED);
      assert.equal(response.statusCode, lookupFails ? 503 : 200, response.body);
      if (lookupFails) assert.equal(response.json().code, 'queue_unavailable');
      else assert.equal(response.json().data.jobId, accepted.data.jobId);
      await accepted.remove();
      await db.delete(assets).where(eq(assets.id, id));
    });
  }

  // An old prioritized job used the SQL id. A missing queue entry must
  // likewise never strand an asset that was queued but never started.
  for (const legacy of [true, false]) {
    const jobId = nanoid(ID_LENGTH.JOB);
    await db.insert(assets).values({ id, orgId, title: 'Queued', playbackId: nanoid(ID_LENGTH.PLAYBACK), status: ASSET_STATUS.QUEUED });
    await db.insert(jobs).values({ id: jobId, assetId: id, status: JOB_STATUS.QUEUED, type: JOB_TYPE.TRANSCODE });
    if (legacy) await transcodeQueue.add('transcode', { assetId: id, jobId }, { jobId, priority: 1 });
    const deleted = await remove();
    assert.equal(deleted.statusCode, 200, deleted.body);
    assert.equal(await transcodeQueue.getJob(jobId), undefined);
  }
});
