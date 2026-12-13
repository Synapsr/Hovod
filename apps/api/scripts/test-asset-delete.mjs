import assert from 'node:assert/strict';
import test from 'node:test';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { DeleteObjectsCommand, ListMultipartUploadsCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { aiJobs, AI_JOB_STATUS, assets, ASSET_STATUS, ID_LENGTH } from '@hovod/db';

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
  const { registerErrorHandler } = await import('../dist/middleware/error-handler.js');
  const app = Fastify();
  const id = nanoid(ID_LENGTH.ASSET);
  const orgId = nanoid(ID_LENGTH.ORG);
  const url = '/v1/assets/' + id;
  const remove = () => app.inject({ method: 'DELETE', url });
  const Bucket = process.env.S3_BUCKET;
  const Key = 'playback/' + id + '/poster.jpg';
  t.after(async () => {
    await app.close();
    await transcodeQueue.remove(transcodeJobId(id));
    await Promise.all([analyticsQueue.close(), transcodeQueue.close()]);
    await db.delete(assets).where(eq(assets.id, id));
    await pool.end();
    s3Client.destroy();
  });
  app.addHook('onRequest', async request => { request.orgId = orgId; });
  registerErrorHandler(app);
  await app.register(assetRoutes);
  await db.insert(assets).values({ id, orgId, title: 'Delete test', playbackId: nanoid(ID_LENGTH.PLAYBACK), status: ASSET_STATUS.PROCESSING });
  const busy = await remove();
  assert.equal(busy.statusCode, 409, busy.body);
  assert.equal(busy.json().code, 'asset_busy');

  await db.update(assets).set({ status: ASSET_STATUS.READY }).where(eq(assets.id, id));
  const job = await transcodeQueue.add('transcode', { assetId: id }, { jobId: transcodeJobId(id), delay: 600_000 });
  assert.equal((await remove()).statusCode, 409);
  await job.remove();

  await db.insert(aiJobs).values({ id: nanoid(ID_LENGTH.AI_JOB), assetId: id, status: AI_JOB_STATUS.PROCESSING });
  assert.equal((await remove()).statusCode, 409);
  await db.delete(aiJobs).where(eq(aiJobs.assetId, id));

  await db.update(assets).set({ status: ASSET_STATUS.CREATED }).where(eq(assets.id, id));
  const source = join(dir, id, 'input.mp4');
  await mkdir(join(dir, id));
  await writeFile(source, 'partial upload');
  assert.equal((await remove()).statusCode, 409);
  await rm(source);
  const direct = await app.inject({ method: 'PUT', url: url + '/upload', headers: { 'content-type': 'video/mp4' }, payload: 'video' });
  assert.equal(direct.statusCode, 200, direct.body);

  const signed = await app.inject({ method: 'POST', url: url + '/upload-url' });
  assert.equal(signed.statusCode, 200, signed.body);
  assert.equal((await remove()).statusCode, 409);
  await s3Client.send(new PutObjectCommand({ Bucket, Key: signed.json().data.sourceKey, Body: 'source' }));
  const confirmed = await app.inject({ method: 'POST', url: url + '/upload-complete' });
  assert.equal(confirmed.statusCode, 200, confirmed.body);

  await db.update(assets).set({ status: ASSET_STATUS.PROCESSING, updatedAt: new Date(Date.now() - 300_000) })
    .where(eq(assets.id, id));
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

  const upload = await app.inject({ method: 'POST', url: url + '/multipart/create' });
  assert.equal(upload.statusCode, 200, upload.body);
  const result = await remove();
  assert.equal(result.statusCode, 200, result.body);
  assert.equal(result.json().data.deleted, true);
  assert.equal((await app.inject({ url })).statusCode, 404);
  await assert.rejects(access(source), { code: 'ENOENT' });
  assert.equal((await send(new ListObjectsV2Command({ Bucket, Prefix: Key }))).KeyCount, 0);
  const uploads = await send(new ListMultipartUploadsCommand({ Bucket, Prefix: upload.json().data.key }));
  assert.equal(uploads.Uploads?.length ?? 0, 0);
});
