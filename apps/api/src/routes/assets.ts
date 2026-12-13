import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CopyObjectCommand, CreateMultipartUploadCommand, DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, ListMultipartUploadsCommand, ListObjectsV2Command, PutObjectCommand, UploadPartCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { assets, jobs, renditions, aiJobs, ASSET_STATUS, SOURCE_TYPE, JOB_STATUS, JOB_TYPE, S3_PATHS, ID_LENGTH, WEBHOOK_EVENT, METADATA_LIMITS, assertPublicHttpUrl, BlockedUrlError, commitUploadedSource, sourceKeyAsset, stagingKeyAsset, type SourceCommit } from '@hovod/db';
import { db } from '../db.js';
import { env, isCloud } from '../env.js';
import { s3Client, s3PublicClient } from '../s3.js';
import { transcodeQueue, transcodeJobId } from '../queue.js';
import { findAssetOrFail, getThumbnailUrl, getSourceKey, getUploadStagingKey, encodeCursor, decodeCursor, escapeLikePattern } from '../services/asset.js';
import { dispatchWebhook } from '../services/webhooks.js';
import { AppError, NotFoundError } from '../middleware/error-handler.js';
import { generateVttFromSegments } from '../services/vtt.js';
import { getOrgEntitlement, LimitError } from '../services/entitlements.js';
import { assertCanStartEncoding, assertStorageHeadroom } from '../services/usage.js';
import { BODY_LIMITS, PayloadTooLargeError, assertContentLengthWithin, formatBytes, streamWithLimit, useRawBufferParser } from '../services/body-limit.js';
import { inspectImage } from '../services/image-sniff.js';
import { LIST_DEFAULT_LIMIT, parseAssetListQuery, metadataFilterConditions, hasAssetListFilters } from '../services/asset-list.js';

const customMetadataSchema = z.record(
  z.string().min(1).max(METADATA_LIMITS.MAX_KEY_LENGTH),
  z.string().max(METADATA_LIMITS.MAX_VALUE_LENGTH),
).refine(
  (obj) => Object.keys(obj).length <= METADATA_LIMITS.MAX_KEYS,
  `Maximum ${METADATA_LIMITS.MAX_KEYS} metadata entries allowed`,
);

const createAssetBody = z.object({
  title: z.string().min(1).max(255),
  metadata: customMetadataSchema.optional(),
});
const importAssetBody = z.object({
  sourceUrl: z.string().url().max(2048).refine(
    (url) => url.startsWith('https://') || url.startsWith('http://'),
    'Only http and https URLs are allowed',
  ),
});

/* ─── List query ─────────────────────────────────────────── */

/** Columns returned by the list endpoint — the heavy JSON/TEXT columns are opt-in. */
const LIST_COLUMNS = {
  id: assets.id,
  orgId: assets.orgId,
  status: assets.status,
  sourceType: assets.sourceType,
  sourceKey: assets.sourceKey,
  sourceUrl: assets.sourceUrl,
  title: assets.title,
  playbackId: assets.playbackId,
  customThumbnailKey: assets.customThumbnailKey,
  durationSec: assets.durationSec,
  errorMessage: assets.errorMessage,
  createdAt: assets.createdAt,
  updatedAt: assets.updatedAt,
};

const LIST_COLUMNS_FULL = {
  ...LIST_COLUMNS,
  description: assets.description,
  metadata: assets.metadata,
  customMetadata: assets.customMetadata,
  publicSettings: assets.publicSettings,
};

/** Transcripts and chapter lists are far bigger than the 1 MB global JSON limit. */
const TEXT_TRACK_BODY_LIMIT = 10 * 1024 * 1024;

/** Validity of a presigned upload URL (single PUT or multipart part). */
const UPLOAD_URL_TTL_SEC = 3600;

/** Upload URLs and completions are only accepted while the asset still waits for its source. */
function assertWaitingForSource(asset: { status: string }): void {
  if (asset.status !== ASSET_STATUS.CREATED) throw new AppError(409, 'Asset already has a source');
}

/** Real size of a stored object (`null` when it is not there). */
async function storedObjectSize(key: string): Promise<number | null> {
  try {
    const head = await s3Client.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return head.ContentLength ?? 0;
  } catch {
    return null;
  }
}

async function deleteStoredObjects(keys: (string | null | undefined)[]): Promise<void> {
  for (const key of new Set(keys.filter((k): k is string => !!k))) {
    await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key })).catch(() => {});
  }
}

/** Abort every unfinished multipart upload at exactly `key` (best effort: the worker's sweep reclaims the rest). */
async function abortMultipartUploadsAt(key: string): Promise<void> {
  try {
    // An exact-key prefix (the only kind MinIO honours)
    const page = await s3Client.send(new ListMultipartUploadsCommand({ Bucket: env.S3_BUCKET, Prefix: key }));
    for (const upload of page.Uploads ?? []) {
      if (upload.Key !== key || !upload.UploadId) continue;
      await s3Client.send(new AbortMultipartUploadCommand({ Bucket: env.S3_BUCKET, Key: key, UploadId: upload.UploadId })).catch(() => {});
    }
  } catch { /* left to the sweep */ }
}

/**
 * Drop what an upload attempt the asset no longer records left behind: its
 * staging object, or its unfinished multipart upload (never a stored source:
 * only uploads in progress are aborted under `sources/`). Best effort.
 */
async function discardUploadAttempt(assetId: string, key: string | null): Promise<void> {
  if (stagingKeyAsset(key) === assetId) await deleteStoredObjects([key]);
  else if (key && sourceKeyAsset(key) === assetId) await abortMultipartUploadsAt(key);
}

/**
 * Record `next` as the asset's upload attempt, only while the asset is still
 * `created` and still records `previous` (compare-and-set: of two attempts
 * started together, one wins and the other knows it lost).
 */
async function recordUploadAttempt(assetId: string, previous: string | null, next: string): Promise<boolean> {
  const [updated] = await db.update(assets).set({ sourceKey: next })
    .where(and(
      eq(assets.id, assetId),
      eq(assets.status, ASSET_STATUS.CREATED),
      previous === null ? isNull(assets.sourceKey) : eq(assets.sourceKey, previous),
    ));
  return updated.affectedRows > 0;
}

const CONCURRENT_UPLOAD = 'Another upload of this asset started at the same time — retry';

/**
 * Commit an uploaded source: the asset must still be `created`, its measured
 * size must fit the org's storage (cloud mode), and both are checked, counted and the asset
 * moved to `uploaded` in one locked transaction ({@link commitUploadedSource}),
 * so a replay or a concurrent completion never changes what was recorded.
 * When the commit is refused, `discard` removes this attempt's objects (never
 * the source another attempt committed) and the 409 / 402 is thrown.
 */
async function commitSourceOrDiscard(
  asset: { id: string; orgId: string },
  sourceKey: string,
  bytes: number,
  discard: () => Promise<unknown>,
): Promise<void> {
  const outcome = await commitUploadedSource(db, { orgId: asset.orgId, assetId: asset.id, sourceKey, bytes, cloud: isCloud });
  if (outcome.ok) return;
  if (outcome.reason === 'state') {
    if (outcome.sourceKey !== sourceKey) await discard().catch(() => {});
    throw new AppError(409, 'Asset already has a source');
  }
  await discard().catch(() => {});
  await db.update(assets)
    .set({ sourceKey: null, errorMessage: outcome.message.slice(0, 1024) })
    .where(and(eq(assets.id, asset.id), eq(assets.status, ASSET_STATUS.CREATED)))
    .catch(() => {});
  throw new LimitError('storage_limit', outcome.message);
}

export async function assetRoutes(app: FastifyInstance) {
  /* Create asset */
  app.post<{ Body: z.infer<typeof createAssetBody> }>('/v1/assets', async (request, reply) => {
    const body = createAssetBody.parse(request.body);
    // Cloud plan limits (storage / monthly encoding) — no-op in self-host.
    await assertCanStartEncoding(request.orgId!, await getOrgEntitlement(request.orgId!));
    const id = nanoid(ID_LENGTH.ASSET);
    const playbackId = nanoid(ID_LENGTH.PLAYBACK);

    await db.insert(assets).values({
      id,
      orgId: request.orgId!,
      title: body.title,
      playbackId,
      status: ASSET_STATUS.CREATED,
      sourceType: SOURCE_TYPE.UPLOAD,
      ...(body.metadata ? { customMetadata: body.metadata } : {}),
    });

    reply.code(201);
    return { data: { id, playbackId, status: ASSET_STATUS.CREATED } };
  });

  /**
   * List assets — keyset pagination on `(created_at DESC, id DESC)`.
   *
   * A request without any pagination parameter still gets a page (capped at
   * LIST_MAX_LIMIT) plus the `pagination` block, so older clients that only read
   * `data` keep working while no longer being able to pull an unbounded library
   * in a single query.
   */
  app.get<{ Querystring: Record<string, unknown> }>('/v1/assets', async (request) => {
    const query = parseAssetListQuery(request.query);
    const limit = query.limit ?? LIST_DEFAULT_LIMIT;

    const conditions = [eq(assets.orgId, request.orgId!)];
    if (query.status) conditions.push(inArray(assets.status, query.status));
    if (query.sourceType) conditions.push(eq(assets.sourceType, query.sourceType));
    if (query.q) conditions.push(like(assets.title, `%${escapeLikePattern(query.q)}%`));
    conditions.push(...metadataFilterConditions(query.metadataFilters));

    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      if (!cursor) throw new AppError(400, 'Invalid cursor');
      const cursorDate = new Date(cursor.createdAt);
      conditions.push(
        or(
          lt(assets.createdAt, cursorDate),
          and(eq(assets.createdAt, cursorDate), lt(assets.id, cursor.id)),
        )!,
      );
    }

    const columns = query.fields === 'full' ? LIST_COLUMNS_FULL : LIST_COLUMNS;
    const rows = await db
      .select(columns)
      .from(assets)
      .where(and(...conditions))
      .orderBy(desc(assets.createdAt), desc(assets.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];

    // A COUNT over the whole org is only cheap while no filter narrows it down.
    let total: number | undefined;
    if (!hasAssetListFilters(query)) {
      const [row] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(assets)
        .where(eq(assets.orgId, request.orgId!));
      total = Number(row?.count ?? 0);
    }

    return {
      data: page.map((a) => ({
        ...a,
        thumbnailUrl: getThumbnailUrl(a.id, a.status, a.customThumbnailKey),
        hasCustomThumbnail: !!a.customThumbnailKey,
      })),
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore && last
          ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
          : null,
        ...(total === undefined ? {} : { total }),
      },
    };
  });

  /* Get asset by ID */
  app.get<{ Params: { id: string } }>('/v1/assets/:id', async (request) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const assetRenditions = await db.select().from(renditions).where(eq(renditions.assetId, asset.id));
    // Newest first: re-processing an asset inserts another ai_jobs row, and an
    // unordered LIMIT 1 would happily keep showing the previous run's failure.
    const [aiJob] = await db.select().from(aiJobs).where(eq(aiJobs.assetId, asset.id))
      .orderBy(desc(aiJobs.createdAt)).limit(1);
    const [activeJob] = await db.select({ currentStep: jobs.currentStep }).from(jobs).where(and(eq(jobs.assetId, asset.id), eq(jobs.status, JOB_STATUS.PROCESSING))).limit(1);
    return {
      data: {
        ...asset,
        thumbnailUrl: getThumbnailUrl(asset.id, asset.status, asset.customThumbnailKey),
        hasCustomThumbnail: !!asset.customThumbnailKey,
        currentStep: activeJob?.currentStep ?? null,
        renditions: assetRenditions,
        aiJob: aiJob ? {
          status: aiJob.status,
          transcriptionStatus: aiJob.transcriptionStatus,
          subtitlesStatus: aiJob.subtitlesStatus,
          chaptersStatus: aiJob.chaptersStatus,
          language: aiJob.language,
        } : null,
      },
    };
  });

  /*
   * Get upload URL — a staging object, promoted by upload-complete. One staging
   * object per asset: every URL of the asset writes the same key, so what waits
   * unconfirmed is at most one object. A multipart upload in progress is
   * replaced (aborted).
   */
  app.post<{ Params: { id: string } }>('/v1/assets/:id/upload-url', async (request) => {
    let asset = await findAssetOrFail(request.params.id, request.orgId);
    assertWaitingForSource(asset);
    await assertStorageHeadroom(asset.orgId, await getOrgEntitlement(asset.orgId));

    let stagingKey = stagingKeyAsset(asset.sourceKey) === asset.id ? asset.sourceKey! : null;
    if (!stagingKey) {
      const fresh = getUploadStagingKey(asset.id, nanoid(ID_LENGTH.UPLOAD_ATTEMPT));
      if (await recordUploadAttempt(asset.id, asset.sourceKey, fresh)) {
        await discardUploadAttempt(asset.id, asset.sourceKey);
        stagingKey = fresh;
      } else {
        // Lost to a concurrent attempt: reuse its staging object if it opened one.
        asset = await findAssetOrFail(request.params.id, request.orgId);
        assertWaitingForSource(asset);
        if (stagingKeyAsset(asset.sourceKey) !== asset.id) throw new AppError(409, CONCURRENT_UPLOAD);
        stagingKey = asset.sourceKey!;
      }
    }

    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: stagingKey,
      ContentType: 'video/mp4',
    });
    const uploadUrl = await getSignedUrl(s3PublicClient, command, { expiresIn: UPLOAD_URL_TTL_SEC });

    return { data: { uploadUrl, sourceKey: stagingKey, method: 'PUT' } };
  });

  /*
   * Confirm a presigned upload: the staging object is copied to a fresh key no
   * URL can write (the presigned URL stays usable until it expires), that copy
   * is measured, and the asset is committed with its real size. Only once, while
   * the asset is `created`: a replay answers 409 and changes nothing.
   */
  app.post<{ Params: { id: string } }>('/v1/assets/:id/upload-complete', async (request, reply) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    assertWaitingForSource(asset);
    const stagingKey = asset.sourceKey;
    if (!stagingKey || stagingKeyAsset(stagingKey) !== asset.id) {
      return reply.code(400).send({ error: 'No upload URL was generated for this asset' });
    }

    const sourceKey = getSourceKey(asset.id, nanoid(ID_LENGTH.UPLOAD_ATTEMPT));
    try {
      await s3Client.send(new CopyObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: sourceKey,
        CopySource: `${env.S3_BUCKET}/${encodeURI(stagingKey)}`,
        ContentType: 'video/mp4',
        MetadataDirective: 'REPLACE',
      }));
    } catch (err) {
      request.log.warn({ err, assetId: asset.id }, 'upload promotion failed');
      return reply.code(400).send({ error: 'File not found on storage — upload may have failed' });
    }
    const size = await storedObjectSize(sourceKey);
    if (size === null) {
      return reply.code(400).send({ error: 'File not found on storage — upload may have failed' });
    }

    // Refused: this attempt's copy and its staging object go (a concurrent
    // completion that won copied the staging object before committing).
    await commitSourceOrDiscard(asset, sourceKey, size, () => deleteStoredObjects([sourceKey, stagingKey]));
    // The staging object is no longer needed (a replayed URL writes a new one, swept later).
    await deleteStoredObjects([stagingKey]);

    return { data: { id: asset.id, status: ASSET_STATUS.UPLOADED } };
  });

  /* ─── S3 multipart upload (browser uploads each part with a presigned PUT) ─── */

  /** Part size the browser must use for every part but the last (S3 requires >= 5 MiB). */
  const MULTIPART_PART_SIZE = 16 * 1024 * 1024;
  const MAX_PART_NUMBER = 10_000;

  const partUrlBody = z.object({
    uploadId: z.string().min(1).max(1024),
    partNumber: z.number().int().min(1).max(MAX_PART_NUMBER),
  });
  const completeBody = z.object({
    uploadId: z.string().min(1).max(1024),
    parts: z.array(z.object({
      PartNumber: z.number().int().min(1).max(MAX_PART_NUMBER),
      ETag: z.string().min(1).max(256),
    })).min(1).max(MAX_PART_NUMBER),
  });
  const abortBody = z.object({ uploadId: z.string().min(1).max(1024) });

  /* Start a multipart upload */
  // Every multipart upload writes its own key: once completed, no part URL can
  // touch that object any more, so it is the immutable source. One upload
  // attempt per asset: a new one replaces (aborts) the multipart upload or
  // drops the staging object the asset recorded before.
  app.post<{ Params: { id: string } }>('/v1/assets/:id/multipart/create', async (request) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    assertWaitingForSource(asset);
    await assertStorageHeadroom(asset.orgId, await getOrgEntitlement(asset.orgId));
    const sourceKey = getSourceKey(asset.id, nanoid(ID_LENGTH.UPLOAD_ATTEMPT));

    const created = await s3Client.send(new CreateMultipartUploadCommand({
      Bucket: env.S3_BUCKET,
      Key: sourceKey,
      ContentType: 'video/mp4',
    }));
    if (!created.UploadId) throw new AppError(502, 'Storage did not return an upload id');

    if (!(await recordUploadAttempt(asset.id, asset.sourceKey, sourceKey))) {
      await s3Client.send(new AbortMultipartUploadCommand({ Bucket: env.S3_BUCKET, Key: sourceKey, UploadId: created.UploadId })).catch(() => {});
      assertWaitingForSource(await findAssetOrFail(request.params.id, request.orgId));
      throw new AppError(409, CONCURRENT_UPLOAD);
    }
    await discardUploadAttempt(asset.id, asset.sourceKey);

    return { data: { uploadId: created.UploadId, partSize: MULTIPART_PART_SIZE, key: sourceKey } };
  });

  /* Presign a single part */
  app.post<{ Params: { id: string }; Body: z.infer<typeof partUrlBody> }>('/v1/assets/:id/multipart/part-url', async (request) => {
    const body = partUrlBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    assertWaitingForSource(asset);
    const sourceKey = asset.sourceKey ?? getSourceKey(asset.id);

    const url = await getSignedUrl(s3PublicClient, new UploadPartCommand({
      Bucket: env.S3_BUCKET,
      Key: sourceKey,
      UploadId: body.uploadId,
      PartNumber: body.partNumber,
    }), { expiresIn: UPLOAD_URL_TTL_SEC });

    return { data: { url } };
  });

  /* Finish the upload and mark the asset as uploaded (once, while the asset is `created`) */
  app.post<{ Params: { id: string }; Body: z.infer<typeof completeBody> }>('/v1/assets/:id/multipart/complete', async (request, reply) => {
    const body = completeBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    assertWaitingForSource(asset);
    const sourceKey = asset.sourceKey ?? getSourceKey(asset.id);

    const parts = [...body.parts].sort((a, b) => a.PartNumber - b.PartNumber);

    try {
      await s3Client.send(new CompleteMultipartUploadCommand({
        Bucket: env.S3_BUCKET,
        Key: sourceKey,
        UploadId: body.uploadId,
        MultipartUpload: { Parts: parts },
      }));
    } catch (err) {
      request.log.warn({ err, assetId: asset.id }, 'multipart complete failed');
      return reply.code(400).send({ error: 'Could not finish the upload — please retry' });
    }

    // Verify the assembled object is really there, and count its real size
    const size = await storedObjectSize(sourceKey);
    if (size === null) {
      return reply.code(400).send({ error: 'File not found on storage — upload may have failed' });
    }

    await commitSourceOrDiscard(asset, sourceKey, size, () => deleteStoredObjects([sourceKey]));

    return { data: { id: asset.id, status: ASSET_STATUS.UPLOADED } };
  });

  /* Abandon an upload so S3 stops holding the uploaded parts */
  app.post<{ Params: { id: string }; Body: z.infer<typeof abortBody> }>('/v1/assets/:id/multipart/abort', async (request) => {
    const body = abortBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const sourceKey = asset.sourceKey ?? getSourceKey(asset.id);

    await s3Client.send(new AbortMultipartUploadCommand({
      Bucket: env.S3_BUCKET,
      Key: sourceKey,
      UploadId: body.uploadId,
    })).catch(() => { /* already gone — nothing to clean up */ });

    return { data: { id: asset.id, aborted: true } };
  });

  /* Direct upload (saves to shared volume — Worker reads directly, no S3 round-trip) */
  app.register(async function uploadProxy(scope) {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', function (_req, payload, done) {
      done(null, payload);
    });

    scope.put<{ Params: { id: string } }>('/v1/assets/:id/upload', {
      bodyLimit: BODY_LIMITS.VIDEO_UPLOAD,
    }, async (request, reply) => {
      const asset = await findAssetOrFail(request.params.id, request.orgId);
      if (asset.status !== ASSET_STATUS.CREATED) {
        return reply.code(409).send({ error: 'Asset already has a source' });
      }
      // The streamed body bypasses Fastify's own accounting: check the declared
      // size here and count the bytes actually received below.
      assertContentLengthWithin(request.headers['content-length'], BODY_LIMITS.VIDEO_UPLOAD);

      // Every attempt writes and publishes its own files. The name committed in
      // `source_key` with the `uploaded` status is the only one the worker
      // reads, so an attempt that loses (or whose session dies before it moves
      // its file) can never overwrite or stand in for the committed source.
      const attemptId = nanoid(ID_LENGTH.UPLOAD_ATTEMPT);
      const sourceKey = getSourceKey(asset.id, attemptId);
      const uploadDir = path.join(env.UPLOAD_DIR, asset.id);
      await mkdir(uploadDir, { recursive: true });
      const filePath = path.join(uploadDir, path.posix.basename(sourceKey));
      const stagingPath = path.join(uploadDir, `input.${attemptId}.part`);
      const removeStaging = () => rm(stagingPath, { force: true })
        .catch((err) => request.log.warn({ err, assetId: asset.id }, 'could not remove staged upload'));

      try {
        await streamWithLimit(request.body as Readable | undefined, BODY_LIMITS.VIDEO_UPLOAD, createWriteStream(stagingPath, { flags: 'wx' }));
      } catch (err) {
        // A client that disconnects (before or during the copy) or blows the body
        // limit must not leave a truncated source the worker would try to
        // transcode. Drop it and leave the asset in `created` so it can be retried.
        await removeStaging();
        const hint = err instanceof PayloadTooLargeError
          ? `File exceeds the ${formatBytes(BODY_LIMITS.VIDEO_UPLOAD)} direct upload limit — use the multipart upload instead`
          : 'Upload was interrupted before the file was complete — please retry';
        await db.update(assets)
          .set({ status: ASSET_STATUS.CREATED, sourceKey: null, errorMessage: hint })
          .where(and(eq(assets.id, asset.id), eq(assets.status, ASSET_STATUS.CREATED)))
          .catch(() => {});
        request.log.warn({ err, assetId: asset.id }, 'direct upload aborted');
        if (typeof (err as { statusCode?: number }).statusCode === 'number') throw err;
        throw new AppError(400, hint);
      }

      // Size, storage, the claim and the file's publication are committed together,
      // once ({@link commitUploadedSource}): under the org lock (storage) and the
      // asset row lock, the asset must still be `created` and the real size must
      // fit; this attempt's file name is recorded, the file is moved into place,
      // and only then is `uploaded` committed. Until that commit every other reader
      // (a process request included) still sees `created`, a concurrent upload
      // waits on the locks and then finds the asset taken, and any failure rolls
      // the claim back on the server side, even if this process dies.
      const { size } = await stat(stagingPath);
      let published = false;
      let outcome: SourceCommit | null = null;
      try {
        outcome = await commitUploadedSource(db, { orgId: asset.orgId, assetId: asset.id, sourceKey, bytes: size, cloud: isCloud }, {
          publish: async () => {
            if (published) return; // already moved by an attempt retried after a deadlock
            await rename(stagingPath, filePath);
            published = true;
          },
        });
      } catch (err) {
        // The file is in place but the commit failed or was not acknowledged:
        // keep it only if the database recorded this very attempt.
        if (published && await settleUnacknowledgedSource(asset.id, sourceKey, filePath, request.log)) {
          outcome = { ok: true };
        } else if (!isLockContention(err)) {
          throw err;
        }
      } finally {
        // This request's own staging file, on every outcome (already gone once
        // renamed), removed before anything is answered
        await removeStaging();
      }

      if (outcome?.ok !== true && published) await rm(filePath, { force: true }).catch(() => {});
      if (!outcome || (!outcome.ok && outcome.reason === 'state')) {
        return reply.code(409).send({ error: 'Asset was modified concurrently' });
      }
      if (!outcome.ok) {
        await db.update(assets)
          .set({ errorMessage: outcome.message.slice(0, 1024) })
          .where(and(eq(assets.id, asset.id), eq(assets.status, ASSET_STATUS.CREATED)))
          .catch(() => {});
        throw new LimitError('storage_limit', outcome.message);
      }

      return { data: { id: asset.id, sourceKey, status: ASSET_STATUS.UPLOADED } };
    });
  });

  /* Import from URL */
  app.post<{ Params: { id: string }; Body: z.infer<typeof importAssetBody> }>('/v1/assets/:id/import', async (request) => {
    const { id } = request.params;
    const body = importAssetBody.parse(request.body);

    const asset = await findAssetOrFail(id, request.orgId);

    // The worker will fetch this URL from inside the network — refuse anything
    // that resolves to a private/loopback/link-local address (SSRF).
    try {
      await assertPublicHttpUrl(body.sourceUrl);
    } catch (err) {
      if (err instanceof BlockedUrlError) throw new AppError(400, err.message);
      throw err;
    }

    await db
      .update(assets)
      .set({ sourceType: SOURCE_TYPE.URL, sourceUrl: body.sourceUrl, status: ASSET_STATUS.UPLOADED, errorMessage: null })
      .where(and(eq(assets.id, asset.id), eq(assets.orgId, request.orgId!)));

    return { data: { id, sourceUrl: body.sourceUrl, status: ASSET_STATUS.UPLOADED } };
  });

  /* Start processing */
  const processBody = z.object({
    aiOptions: z.object({
      transcription: z.boolean().default(true),
      subtitles: z.boolean().default(true),
      chapters: z.boolean().default(true),
    }).optional(),
  }).optional();

  // `ready` is included so a finished asset can be run through again — the only
  // way to regenerate AI output (a transcript, subtitles, chapters) when the run
  // failed or the provider changed. It re-encodes everything, and the asset is
  // not `ready` while it does, so playback is unavailable for the duration:
  // callers are expected to warn before asking for it.
  const PROCESSABLE_STATUSES: string[] = [ASSET_STATUS.UPLOADED, ASSET_STATUS.ERROR, ASSET_STATUS.READY];
  const LIVE_QUEUE_STATES = new Set(['active', 'waiting', 'delayed', 'prioritized', 'waiting-children']);

  app.post<{ Params: { id: string } }>('/v1/assets/:id/process', async (request) => {
    const body = processBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);

    if (!PROCESSABLE_STATUSES.includes(asset.status)) {
      throw new AppError(409, `Asset cannot be processed while its status is "${asset.status}"`);
    }

    // Cloud plan limits — the worker re-checks with the probed duration.
    await assertCanStartEncoding(request.orgId!, await getOrgEntitlement(request.orgId!));

    // One in-flight transcode per asset: refuse when a job row is still pending…
    const [pendingJob] = await db.select({ id: jobs.id, status: jobs.status })
      .from(jobs)
      .where(and(eq(jobs.assetId, asset.id), inArray(jobs.status, [JOB_STATUS.QUEUED, JOB_STATUS.PROCESSING])))
      .limit(1);
    if (pendingJob) {
      throw new AppError(409, `Asset already has a ${pendingJob.status} job (${pendingJob.id})`);
    }

    // …or when the deterministic BullMQ job is still alive (e.g. waiting out a retry backoff)
    const bullJobId = transcodeJobId(asset.id);
    const existingJob = await transcodeQueue.getJob(bullJobId);
    if (existingJob) {
      const state = await existingJob.getState();
      if (LIVE_QUEUE_STATES.has(state)) {
        throw new AppError(409, `Asset is already being processed (job ${state})`);
      }
      // Finished job with the same id would make the new add a no-op — clear it first
      await existingJob.remove().catch(() => {});
    }

    // Store AI options in asset metadata
    if (body?.aiOptions) {
      const existing = asset.metadata ? (typeof asset.metadata === 'string' ? JSON.parse(asset.metadata) : asset.metadata) as Record<string, unknown> : {};
      // Drizzle's json() column serialises on write — stringifying here double-encoded the column.
      await db.update(assets).set({ metadata: { ...existing, aiOptions: body.aiOptions } }).where(eq(assets.id, asset.id));
    }

    const jobId = nanoid(ID_LENGTH.JOB);

    await db.insert(jobs).values({
      id: jobId,
      assetId: asset.id,
      type: JOB_TYPE.TRANSCODE,
      status: JOB_STATUS.QUEUED,
      attempts: 0,
    });
    await db.update(assets).set({ status: ASSET_STATUS.QUEUED, errorMessage: null }).where(eq(assets.id, asset.id));
    try {
      await transcodeQueue.add('transcode', { assetId: asset.id, jobId }, { jobId: bullJobId });
    } catch (err) {
      // Never leave the asset "queued" without a queue job behind it
      await db.delete(jobs).where(eq(jobs.id, jobId)).catch(() => {});
      await db.update(assets).set({ status: asset.status, errorMessage: asset.errorMessage }).where(eq(assets.id, asset.id)).catch(() => {});
      throw new AppError(503, `Could not enqueue processing job: ${(err as Error).message}`);
    }

    return { data: { assetId: asset.id, jobId, status: JOB_STATUS.QUEUED } };
  });

  /* Delete asset (hard delete: DB + S3) */
  app.delete<{ Params: { id: string } }>('/v1/assets/:id', async (request) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);

    // An unfinished multipart upload holds parts that no listing shows, and the
    // sweep only knows assets that still exist: abort it now.
    if (asset.status === ASSET_STATUS.CREATED && sourceKeyAsset(asset.sourceKey) === asset.id) {
      await abortMultipartUploadsAt(asset.sourceKey!);
    }

    // Delete all S3 objects under sources/{id}/, playback/{id}/ and uploads/{id}/
    const prefixes = [
      `${S3_PATHS.SOURCES_PREFIX}/${asset.id}/`,
      `${S3_PATHS.PLAYBACK_PREFIX}/${asset.id}/`,
      `${S3_PATHS.UPLOADS_PREFIX}/${asset.id}/`,
    ];

    for (const prefix of prefixes) {
      let continuationToken: string | undefined;
      do {
        const list = await s3Client.send(new ListObjectsV2Command({
          Bucket: env.S3_BUCKET,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }));

        if (list.Contents && list.Contents.length > 0) {
          await s3Client.send(new DeleteObjectsCommand({
            Bucket: env.S3_BUCKET,
            Delete: { Objects: list.Contents.map((o) => ({ Key: o.Key })) },
          }));
        }

        continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
      } while (continuationToken);
    }

    // Hard delete from DB (FK CASCADE removes renditions + jobs)
    await db.delete(assets).where(eq(assets.id, asset.id));

    // Dispatch webhook (fire-and-forget)
    dispatchWebhook(WEBHOOK_EVENT.ASSET_DELETED, { assetId: asset.id, title: asset.title }, asset.orgId).catch(() => {});

    return { data: { id: asset.id, deleted: true } };
  });

  /* ─── Inline editing endpoints ─────────────────────────── */

  const publicSettingsSchema = z.object({
    allowDownload: z.boolean(),
    showTranscript: z.boolean(),
    showChapters: z.boolean(),
    showComments: z.boolean(),
  });

  const updateAssetBody = z.object({
    title: z.string().min(1).max(255).optional(),
    description: z.string().max(10000).optional(),
    publicSettings: publicSettingsSchema.optional(),
    metadata: customMetadataSchema.optional(),
  });

  /* Update asset (title + description + public settings + metadata) */
  app.patch<{ Params: { id: string } }>('/v1/assets/:id', async (request) => {
    const body = updateAssetBody.parse(request.body);
    if (!body.title && body.description === undefined && !body.publicSettings && body.metadata === undefined) {
      throw new AppError(400, 'Nothing to update');
    }
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const updates: Record<string, unknown> = {};
    if (body.title) updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description || null;
    if (body.publicSettings) updates.publicSettings = body.publicSettings;
    if (body.metadata !== undefined) updates.customMetadata = body.metadata;
    await db.update(assets).set(updates).where(eq(assets.id, asset.id));
    return { data: { id: asset.id, ...updates } };
  });

  /* Upload custom thumbnail */
  app.register(async function thumbnailUpload(scope) {
    useRawBufferParser(scope);

    scope.put<{ Params: { id: string }; Body: Buffer }>('/v1/assets/:id/thumbnail', {
      bodyLimit: BODY_LIMITS.THUMBNAIL,
    }, async (request) => {
      const asset = await findAssetOrFail(request.params.id, request.orgId);
      // Type and dimensions come from the file itself, never from the Content-Type header
      const image = inspectImage(request.body);
      // Unique key per upload so the public URL changes on every replacement (cache-bust by design)
      const thumbnailKey = `${S3_PATHS.PLAYBACK_PREFIX}/${asset.id}/custom-thumbnail-${nanoid(8)}.${image.ext}`;

      await s3Client.send(new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: thumbnailKey,
        Body: request.body,
        ContentType: image.mime,
        ACL: 'public-read',
      }));

      // Remove the previous custom thumbnail to avoid orphaned objects
      if (asset.customThumbnailKey && asset.customThumbnailKey !== thumbnailKey) {
        const previousKey = asset.customThumbnailKey;
        await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: previousKey }))
          .catch((err) => request.log.warn({ key: previousKey, reason: (err as Error).message }, 'could not delete a replaced thumbnail object'));
      }

      await db.update(assets).set({ customThumbnailKey: thumbnailKey }).where(eq(assets.id, asset.id));

      return {
        data: { thumbnailUrl: `${env.S3_PUBLIC_BASE_URL}/${thumbnailKey}`, hasCustomThumbnail: true },
      };
    });
  });

  /* Reset thumbnail to the auto-generated frame (removes the custom override) */
  app.delete<{ Params: { id: string } }>('/v1/assets/:id/thumbnail', async (request) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    if (asset.customThumbnailKey) {
      await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: asset.customThumbnailKey })).catch(() => {});
      await db.update(assets).set({ customThumbnailKey: null }).where(eq(assets.id, asset.id));
    }
    return {
      data: {
        thumbnailUrl: getThumbnailUrl(asset.id, asset.status, null),
        hasCustomThumbnail: false,
      },
    };
  });

  /* Download original source file or rendition */
  app.get<{ Params: { id: string }; Querystring: { quality?: string } }>('/v1/assets/:id/download', async (request) => {
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const { quality } = request.query;

    if (quality) {
      if (!/^[a-z0-9]+$/i.test(quality)) throw new AppError(400, 'Invalid quality');
      // Per-rendition MP4 (legacy assets) → single download.mp4 from the highest rung (current worker)
      const playbackPrefix = `${S3_PATHS.PLAYBACK_PREFIX}/${asset.id}`;
      const candidates = [
        { key: `${playbackPrefix}/${quality}/download.mp4`, suffix: `-${quality}` },
        { key: `${playbackPrefix}/download.mp4`, suffix: '' },
      ];
      for (const candidate of candidates) {
        const headResult = await s3Client.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: candidate.key })).catch(() => null);
        if (!headResult) continue;
        const downloadUrl = await getSignedUrl(s3PublicClient, new GetObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: candidate.key,
          ResponseContentDisposition: `attachment; filename="${encodeURIComponent(asset.title)}${candidate.suffix}.mp4"`,
        }), { expiresIn: 3600 });
        return { data: { downloadUrl, fileSizeBytes: headResult.ContentLength ?? null } };
      }
      throw new NotFoundError('Rendition download not available');
    }

    // Download original source
    if (!asset.sourceKey) throw new NotFoundError('No source file available');

    const [headResult, downloadUrl] = await Promise.all([
      s3Client.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: asset.sourceKey })).catch(() => null),
      getSignedUrl(s3PublicClient, new GetObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: asset.sourceKey,
        ResponseContentDisposition: `attachment; filename="${encodeURIComponent(asset.title)}.mp4"`,
      }), { expiresIn: 3600 }),
    ]);

    return { data: { downloadUrl, fileSizeBytes: headResult?.ContentLength ?? null } };
  });

  const updateTranscriptBody = z.object({
    transcript: z.object({
      language: z.string(),
      duration: z.number(),
      text: z.string(),
      segments: z.array(z.object({
        id: z.number(),
        start: z.number(),
        end: z.number(),
        text: z.string(),
        words: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })).optional(),
      })),
    }),
  });

  /* Update transcript + regenerate subtitles */
  app.patch<{ Params: { id: string }; Body: z.infer<typeof updateTranscriptBody> }>('/v1/assets/:id/transcript', {
    bodyLimit: TEXT_TRACK_BODY_LIMIT,
  }, async (request) => {
    const { transcript } = updateTranscriptBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const prefix = `${S3_PATHS.PLAYBACK_PREFIX}/${asset.id}`;

    // Upload updated transcript.json
    await s3Client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: `${prefix}/${S3_PATHS.AI_TRANSCRIPT}`,
      Body: JSON.stringify(transcript, null, 2),
      ContentType: 'application/json',
      ACL: 'public-read',
    }));

    // Regenerate and upload subtitles.vtt
    const vtt = generateVttFromSegments(transcript.segments);
    await s3Client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: `${prefix}/${S3_PATHS.AI_SUBTITLES}`,
      Body: vtt,
      ContentType: 'text/vtt',
      ACL: 'public-read',
    }));

    return { data: { id: asset.id, updated: ['transcript', 'subtitles'] } };
  });

  const updateChaptersBody = z.object({
    chapters: z.array(z.object({
      title: z.string(),
      startTime: z.number(),
      endTime: z.number(),
    })),
  });

  /* Update chapters */
  app.patch<{ Params: { id: string }; Body: z.infer<typeof updateChaptersBody> }>('/v1/assets/:id/chapters', {
    bodyLimit: TEXT_TRACK_BODY_LIMIT,
  }, async (request) => {
    const { chapters } = updateChaptersBody.parse(request.body);
    const asset = await findAssetOrFail(request.params.id, request.orgId);
    const prefix = `${S3_PATHS.PLAYBACK_PREFIX}/${asset.id}`;

    await s3Client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: `${prefix}/${S3_PATHS.AI_CHAPTERS}`,
      Body: JSON.stringify({ chapters }, null, 2),
      ContentType: 'application/json',
      ACL: 'public-read',
    }));

    return { data: { id: asset.id, updated: ['chapters'] } };
  });
}

/* ─── Direct upload publication ──────────────────────────── */

/** Lock wait timeout or deadlock: another request holds the asset row. */
function isLockContention(err: unknown): boolean {
  const errno = (err as { errno?: unknown })?.errno;
  return errno === 1205 || errno === 1213;
}

/**
 * After a failed or unacknowledged commit, read back which attempt the asset
 * records. The read is a locking one, so it waits for a commit of this attempt
 * still in flight on the server; once it gets the row, this attempt's
 * transaction has either committed (the upload succeeded) or rolled back. In the
 * second case the file belongs to no claim and is removed: its name is unique to
 * this attempt, so the committed source (another attempt's file) is never
 * touched. If the database cannot be read the file is left in place; the worker
 * never reads a file the asset does not name, and the asset's upload directory
 * is removed once it has been processed.
 */
async function settleUnacknowledgedSource(assetId: string, sourceKey: string, filePath: string, log: FastifyBaseLogger): Promise<boolean> {
  try {
    const [row] = await db.select({ status: assets.status, sourceKey: assets.sourceKey })
      .from(assets)
      .where(eq(assets.id, assetId))
      .for('update');
    if (row && row.status !== ASSET_STATUS.CREATED && row.sourceKey === sourceKey) return true;
    await rm(filePath, { force: true });
    return false;
  } catch (err) {
    log.warn({ err, assetId, sourceKey }, 'could not settle an unacknowledged upload; its file is never read and goes with the upload directory');
    return false;
  }
}
