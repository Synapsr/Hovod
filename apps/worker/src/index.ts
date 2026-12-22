import { createWriteStream } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { eq, and, inArray, isNull, sql } from 'drizzle-orm';
import type { AnyMySqlColumn } from 'drizzle-orm/mysql-core';
import { z } from 'zod/v3';
import { nanoid } from 'nanoid';
import {
  assets, organizations, settings, aiJobs, usageMonthly, createDb, unwrapDbError, jobs, renditions,
  ASSET_STATUS, JOB_STATUS, AI_JOB_STATUS, AI_STEP_STATUS, S3_PATHS, ID_LENGTH, WEBHOOK_EVENT, PROCESSING_STEP,
  deliverWebhook, type WebhookEvent, assertPublicHttpUrl, publicLookup, BlockedUrlError, MAX_IMPORT_REDIRECTS,
  usageMonthKey, orgWriteRefusal, reserveUsage, settleUsage, releaseUsage, reserveStorage,
  GENERATION_LENGTH, readEncodingOptions, resolveEncoding, VIDEO_CODEC, type EncodingSettings,
  type UsageKind,
} from '@hovod/db';
import { initialArchiveMetadata, retryArchives } from './archive.js';
import { localUploadPath } from './source-path.js';
import { encodingDefaults, env } from './env.js';
import { createAnalyticsWorker } from './analytics-worker.js';
import { startMaintenance } from './maintenance.js';
import { ffprobe, getFfmpegCapabilities, type SourceProbe } from './ffmpeg.js';
import { computeWorkerConfig, detectHardware, threadsForJob } from './hardware.js';
import { ensureFreeSpace, sweepStaleJobDirs, JOB_DIR_PREFIX } from './scratch.js';
import { s3, uploadDirectory, uploadFiles, publicAcl } from './s3.js';
import { computeSpriteLayout, extractPoster, spritePath, writeSpriteVtt, type SpriteLayout } from './thumbnails.js';
import { createDownloadableMp4 } from './encoding/download.js';
import { encodeRenditions, sourceFrameRate } from './encoding/encode.js';
import { getAvailableEncoders } from './encoding/encoders.js';
import { shouldToneMap } from './encoding/filters.js';
import { fpsOf } from './encoding/ladder.js';
import { writeMasterPlaylist } from './encoding/playlist.js';
import { deleteGeneration } from './playback-cleanup.js';
import { createProgressReporter } from './progress.js';
import { isAiConfigured } from './ai/provider-factory.js';
import { processAi } from './ai/process.js';

const TRANSCODE_QUEUE = 'transcode';
const MAX_SOURCE_SIZE_BYTES = 50 * 1024 * 1024 * 1024; // 50 GB
/** assets.error_message / jobs.error_message are VARCHAR(1024) */
const MAX_ERROR_MESSAGE_LENGTH = 1000;
/** Scratch space required relative to the source size (source + HLS renditions of every codec + MP4) */
const SCRATCH_MULTIPLIER = 4;
const INTERRUPTED_MESSAGE = 'Processing was interrupted — click Retry';
/** BullMQ states in which a job is still going to run (or is running) */
const LIVE_JOB_STATES = new Set(['active', 'waiting', 'delayed', 'prioritized', 'waiting-children']);

/** Mirrors transcodeJobId() in apps/api/src/queue.ts (BullMQ forbids ':' in custom ids). */
const transcodeJobIdFor = (assetId: string) => `${TRANSCODE_QUEUE}-${assetId}`;

const jobDataSchema = z.object({
  assetId: z.string().min(1).max(36),
  jobId: z.string().min(1).max(36),
});

function sanitizeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? unwrapDbError(error).message : 'Unknown worker error';
  return raw.replace(/https?:\/\/\S+/gi, '[URL]').replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_MESSAGE_LENGTH) || 'Unknown worker error';
}

function describeEncoding({ codecs, encoder, quality, maxResolution }: EncodingSettings): string {
  return `${codecs.join(' + ')}, encoder=${encoder}, quality=${quality}${maxResolution ? `, up to ${maxResolution}` : ''}`;
}

/* ─── Hardware-adaptive configuration ─────────────────────── */

const hardware = detectHardware();
const workerConfig = {
  ...computeWorkerConfig(hardware, {
    concurrency: env.WORKER_CONCURRENCY,
    ffmpegThreads: env.FFMPEG_THREADS,
    dbPoolSize: env.DB_POOL_SIZE,
  }),
  hardware,
};
const workDir = path.resolve(env.WORK_DIR ?? os.tmpdir());

console.log('[worker] Hardware-adaptive config:');
console.log(`  CPU cores:      ${workerConfig.cpuCores} (${workerConfig.hardware.cpuSource})`);
console.log(`  Total RAM:      ${workerConfig.totalMemGB.toFixed(1)} GB (${workerConfig.hardware.memSource})`);
console.log(`  Concurrency:    ${workerConfig.concurrency} job(s)${env.WORKER_CONCURRENCY ? ' (override)' : ''}`);
console.log(`  FFmpeg threads: ${workerConfig.ffmpegThreads} per job${env.FFMPEG_THREADS !== undefined ? ' (override)' : ', more when other slots are free'}`);
console.log(`  Encoder memory: ${workerConfig.memoryBudgetMiB} MiB per job`);
console.log(`  DB pool size:   ${workerConfig.dbPoolSize}${env.DB_POOL_SIZE ? ' (override)' : ''}`);
console.log(`  Work dir:       ${workDir}${env.WORK_DIR ? '' : ' (os tmpdir)'}`);
console.log(`  S3 public ACL:  ${publicAcl ? 'public-read' : 'disabled'}`);
console.log(`  Encoding:       ${describeEncoding(encodingDefaults)}`);
console.log(`  Mode:           ${env.HOVOD_CLOUD ? 'cloud (plan quotas enforced)' : 'self-host (unlimited)'}`);

const { db } = createDb(env.DATABASE_URL, {
  connectionLimit: workerConfig.dbPoolSize,
  idleTimeout: 60_000,
});

/* ─── Usage & quotas (cloud mode) ─────────────────────────── */

/**
 * `usage_monthly` counters for the current UTC month (self-host, where nothing
 * is enforced). Written with INSERT … ON DUPLICATE KEY UPDATE so concurrent jobs
 * never lose an increment. Best effort: a failure here must never fail the job.
 */
async function recordUsage(orgId: string | null, delta: { encodingSec?: number; aiSec?: number }): Promise<void> {
  if (!orgId) return;
  const encodingSec = Math.max(0, Math.round(delta.encodingSec ?? 0));
  const aiSec = Math.max(0, Math.round(delta.aiSec ?? 0));
  if (encodingSec === 0 && aiSec === 0) return;
  try {
    await db.insert(usageMonthly)
      .values({ orgId, month: usageMonthKey(), encodingSec, aiSec })
      .onDuplicateKeyUpdate({
        set: {
          encodingSec: sql`${usageMonthly.encodingSec} + ${encodingSec}`,
          aiSec: sql`${usageMonthly.aiSec} + ${aiSec}`,
        },
      });
  } catch (err) {
    console.warn(`[worker] Could not record usage for org ${orgId}: ${sanitizeErrorMessage(err)}`);
  }
}

/** Reservation of minutes for one job step (cloud). `null` = nothing enforced, record directly. */
interface MinutesTicket {
  id: string;
  orgId: string;
  kind: UsageKind;
  seconds: number;
  reserved: boolean;
}

/**
 * Cloud: admit `seconds` of `kind` for the org atomically (subscription state +
 * recorded usage + other jobs' reservations, under a lock on the org row).
 * Throws/returns the refusal message; self-host always admits.
 */
async function admitMinutes(orgId: string | null, jobKey: string, kind: UsageKind, seconds: number): Promise<{ ticket: MinutesTicket | null; refusal: string | null }> {
  if (!env.HOVOD_CLOUD || !orgId) return { ticket: null, refusal: null };
  const id = `${kind}:${jobKey}`;
  const admission = await reserveUsage(db, { id, orgId, kind, seconds, cloud: env.HOVOD_CLOUD });
  if (!admission.ok) return { ticket: null, refusal: admission.message };
  return { ticket: { id, orgId, kind, seconds, reserved: admission.reserved }, refusal: null };
}

/** Record the minutes of a finished step exactly once. Best effort: never fails the job. */
async function settleMinutes(orgId: string | null, ticket: MinutesTicket | null, kind: UsageKind, seconds: number): Promise<void> {
  if (!ticket) {
    await recordUsage(orgId, kind === 'encoding' ? { encodingSec: seconds } : { aiSec: seconds });
    return;
  }
  try {
    await settleUsage(db, { ...ticket, seconds });
  } catch (err) {
    console.warn(`[worker] Could not record usage for org ${ticket.orgId}: ${(err as Error).message}`);
  }
}

async function releaseMinutes(ticket: MinutesTicket | null): Promise<void> {
  if (!ticket?.reserved) return;
  await releaseUsage(db, ticket.id).catch((err) => {
    console.warn(`[worker] Could not release reservation ${ticket.id}: ${(err as Error).message}`);
  });
}

/**
 * Set `assets.storage_bytes`, refusing (cloud) when the org's other assets plus
 * `bytes` would cross its storage limit. Atomic with every other storage
 * decision of the org. Returns the refusal message, or `null` once written.
 */
async function claimStorage(orgId: string | null, assetId: string, bytes: number): Promise<string | null> {
  if (!env.HOVOD_CLOUD || !orgId) {
    await writeStorageBytes(assetId, bytes);
    return null;
  }
  const outcome = await reserveStorage(db, { orgId, assetId, bytes, cloud: env.HOVOD_CLOUD });
  return outcome.ok ? null : outcome.message;
}

/** Total size of every regular file under `dir` (what `uploadDirectory` ships to S3). */
async function directorySize(dir: string): Promise<number> {
  let total = 0;
  let entries: string[];
  try {
    entries = (await readdir(dir, { recursive: true })).map(String);
  } catch {
    return 0;
  }
  for (const entry of entries) {
    try {
      const info = await stat(path.join(dir, entry));
      if (info.isFile()) total += info.size;
    } catch { /* vanished between readdir and stat */ }
  }
  return total;
}

/** Total size of the listed files under `root` (what `uploadFiles` ships to S3). */
async function filesSize(root: string, entries: string[]): Promise<number> {
  let total = 0;
  for (const entry of entries) {
    try {
      const info = await stat(path.join(root, entry));
      if (info.isFile()) total += info.size;
    } catch { /* missing: not uploaded either */ }
  }
  return total;
}

/** Persist `assets.storage_bytes` (source + renditions + thumbnails + AI outputs). Best effort. */
async function writeStorageBytes(assetId: string, bytes: number): Promise<void> {
  try {
    await db.update(assets).set({ storageBytes: Math.max(0, Math.round(bytes)) }).where(eq(assets.id, assetId));
  } catch (err) {
    console.warn(`[worker] Could not write storage_bytes for asset ${assetId}: ${sanitizeErrorMessage(err)}`);
  }
}

/* ─── Webhooks helpers ────────────────────────────────────── */

async function resolveWebhookUrls(orgId: string | null): Promise<string[]> {
  const urls: string[] = [];
  if (orgId) {
    try {
      const [org] = await db.select({ webhookUrl: organizations.webhookUrl }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
      if (org?.webhookUrl) urls.push(org.webhookUrl);
    } catch { /* non-fatal: org table may not exist in self-hosted */ }
  }
  if (env.WEBHOOK_URL) urls.push(env.WEBHOOK_URL);
  return urls;
}

async function fireWebhook(event: WebhookEvent, data: Record<string, unknown>, orgId?: string | null): Promise<void> {
  const urls = await resolveWebhookUrls(orgId ?? null);
  if (urls.length === 0) return;

  const payload = JSON.stringify({ type: event, data, timestamp: new Date().toISOString() });
  await Promise.all(urls.map((url) => deliverWebhook(url, event, payload)));
}

/* ─── Terminal-state helpers ──────────────────────────────── */

const transcodeQueue = new Queue(TRANSCODE_QUEUE, { connection: { url: env.REDIS_URL } });
transcodeQueue.on('error', (err) => console.warn(`[worker] Queue error: ${err.message}`));

/** Writes the failed terminal state for an asset and its pending job row(s). Idempotent. */
async function markAssetFailed(assetId: string, jobId: string | null, message: string): Promise<void> {
  try {
    await db.update(assets)
      .set({ status: ASSET_STATUS.ERROR, errorMessage: message })
      .where(and(eq(assets.id, assetId), inArray(assets.status, [ASSET_STATUS.QUEUED, ASSET_STATUS.PROCESSING, ASSET_STATUS.ERROR])));
    const jobCondition = jobId
      ? and(eq(jobs.id, jobId), eq(jobs.assetId, assetId))
      : and(eq(jobs.assetId, assetId), inArray(jobs.status, [JOB_STATUS.QUEUED, JOB_STATUS.PROCESSING]));
    await db.update(jobs)
      .set({ status: JOB_STATUS.FAILED, currentStep: null, progress: null, errorMessage: message })
      .where(jobCondition);
  } catch (dbError) {
    console.error(`[worker] Failed to write error state for asset ${assetId}: ${sanitizeErrorMessage(dbError)}`);
  }
}

/** Marks the asset as queued again while BullMQ waits out the retry backoff. */
async function markRetryPending(assetId: string, jobId: string, message: string, attempt: number): Promise<void> {
  try {
    await db.update(assets).set({ status: ASSET_STATUS.QUEUED, errorMessage: message }).where(eq(assets.id, assetId));
    await db.update(jobs)
      .set({ status: JOB_STATUS.QUEUED, currentStep: null, progress: null, errorMessage: message, attempts: attempt })
      .where(and(eq(jobs.id, jobId), eq(jobs.assetId, assetId)));
  } catch (dbError) {
    console.error(`[worker] Failed to write retry state for asset ${assetId}: ${sanitizeErrorMessage(dbError)}`);
  }
}

async function isJobLive(bullJobId: string): Promise<boolean> {
  const bullJob = await transcodeQueue.getJob(bullJobId);
  if (!bullJob) return false;
  const state = await bullJob.getState();
  return LIVE_JOB_STATES.has(state);
}

/**
 * Startup reconciliation: assets left in `queued`/`processing` by a previous
 * worker whose BullMQ job no longer exists (or already finished) can never
 * make progress — flag them so the user can retry.
 */
async function reconcileInterruptedAssets(): Promise<void> {
  const stuck = await db.select({ id: assets.id, status: assets.status })
    .from(assets)
    .where(inArray(assets.status, [ASSET_STATUS.QUEUED, ASSET_STATUS.PROCESSING]));
  if (stuck.length === 0) return;

  let interrupted = 0;
  for (const asset of stuck) {
    const pendingJobs = await db.select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.assetId, asset.id), inArray(jobs.status, [JOB_STATUS.QUEUED, JOB_STATUS.PROCESSING])));

    // Deterministic id (new) + legacy ids (jobs.id) from before deterministic ids existed
    const candidates = [transcodeJobIdFor(asset.id), ...pendingJobs.map((j) => j.id)];
    let live = false;
    for (const candidate of candidates) {
      try {
        if (await isJobLive(candidate)) { live = true; break; }
      } catch (err) {
        console.warn(`[worker] Could not inspect queue job ${candidate}: ${(err as Error).message}`);
        live = true; // don't flag an asset on a Redis hiccup
        break;
      }
    }
    if (live) continue;

    await markAssetFailed(asset.id, null, INTERRUPTED_MESSAGE);
    interrupted += 1;
    console.warn(`[worker] Asset ${asset.id} was ${asset.status} with no live job — marked as error`);
  }
  console.log(`[worker] Reconciliation: ${stuck.length} in-flight asset(s) checked, ${interrupted} marked interrupted`);

  await reconcileInterruptedAiJobs();
}

/**
 * AI rows left in flight by a worker that died mid-run. The AI pipeline runs
 * inside the transcode job, so once the asset is no longer queued or processing
 * nothing will ever advance them. A step left at `processing` is not a harmless
 * stale row: it is the only thing the dashboard reads, so the video shows a
 * spinner turning forever on a run that ended long ago.
 */
async function reconcileInterruptedAiJobs(): Promise<void> {
  const failIfRunning = (column: AnyMySqlColumn) =>
    sql`CASE WHEN ${column} = ${AI_STEP_STATUS.PROCESSING} THEN ${AI_STEP_STATUS.FAILED} ELSE ${column} END`;

  const inFlightAssets = db.select({ id: assets.id })
    .from(assets)
    .where(inArray(assets.status, [ASSET_STATUS.QUEUED, ASSET_STATUS.PROCESSING]));

  const stuck = await db.select({ id: aiJobs.id, assetId: aiJobs.assetId })
    .from(aiJobs)
    .where(and(
      inArray(aiJobs.status, [AI_JOB_STATUS.QUEUED, AI_JOB_STATUS.PROCESSING]),
      sql`${aiJobs.assetId} NOT IN ${inFlightAssets}`,
    ));
  if (stuck.length === 0) return;

  await db.update(aiJobs).set({
    status: AI_JOB_STATUS.FAILED,
    errorMessage: INTERRUPTED_MESSAGE,
    transcriptionStatus: failIfRunning(aiJobs.transcriptionStatus),
    subtitlesStatus: failIfRunning(aiJobs.subtitlesStatus),
    chaptersStatus: failIfRunning(aiJobs.chaptersStatus),
  }).where(inArray(aiJobs.id, stuck.map((j) => j.id)));

  console.warn(`[worker] Reconciliation: ${stuck.length} AI job(s) had no live asset — marked interrupted`);
}

/* ─── Source resolution ───────────────────────────────────── */

interface ResolvedSource {
  sourcePath: string;
  sizeBytes: number;
  localUpload: boolean;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/**
 * GET `url` with `publicLookup`, so the socket can only reach the public
 * addresses the guard accepts (no DNS rebinding between check and connect).
 * No content decoding: the source is stored byte for byte.
 */
function requestPublicUrl(url: URL, signal: AbortSignal): Promise<Response> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(url, { method: 'GET', lookup: publicLookup, agent: false, signal }, (res) => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        if (value === undefined) continue;
        for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
      }
      const status = res.statusCode ?? 502;
      const body = NULL_BODY_STATUSES.has(status) ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>);
      if (!body) res.resume();
      resolve(new Response(body, { status, statusText: res.statusMessage, headers }));
    });
    req.on('error', (err) => {
      if (err instanceof BlockedUrlError) reject(new UnrecoverableError(err.message));
      else reject(err);
    });
    req.end();
  });
}

/**
 * Fetch a user-supplied URL with the SSRF guard applied to every hop.
 *
 * Redirects are followed by hand: an automatic follow would connect to each
 * target itself, so a public host could 302 the worker onto
 * `http://169.254.169.254/…` or an internal service and the guard would only
 * ever have seen the first URL.
 */
async function fetchPublicUrl(rawUrl: string, signal: AbortSignal): Promise<Response> {
  let target = rawUrl;

  for (let hop = 0; hop <= MAX_IMPORT_REDIRECTS; hop++) {
    let checked: URL;
    try {
      checked = (await assertPublicHttpUrl(target)).url;
    } catch (err) {
      if (err instanceof BlockedUrlError) throw new UnrecoverableError(err.message);
      throw err;
    }

    const response = await requestPublicUrl(checked, signal);
    if (!REDIRECT_STATUSES.has(response.status)) return response;

    const location = response.headers.get('location');
    await response.body?.cancel().catch(() => {});
    if (!location) throw new UnrecoverableError(`Source URL returned ${response.status} without a Location header`);
    target = new URL(location, checked).toString();
  }

  throw new UnrecoverableError(`Source URL redirected more than ${MAX_IMPORT_REDIRECTS} times`);
}

async function resolveSource(asset: typeof assets.$inferSelect, tmpDir: string): Promise<ResolvedSource> {
  /* Local shared volume → URL → S3 fallback */
  // Reprocessing an unarchived original must prefer the local copy and restart archival on success.
  const localSourcePath = localUploadPath(env.UPLOAD_DIR, asset.id, asset.sourceKey);
  if (localSourcePath) {
    try {
      const localStat = await stat(localSourcePath);
      if (localStat.size === 0) throw new UnrecoverableError('Local source file is empty');
      if (localStat.size > MAX_SOURCE_SIZE_BYTES) throw new UnrecoverableError('Source file exceeds size limit');
      console.log(`[worker] Using local source (${(localStat.size / (1024 * 1024)).toFixed(1)} MB)`);
      return { sourcePath: localSourcePath, sizeBytes: localStat.size, localUpload: true };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  const sourcePath = path.join(tmpDir, 'source.mp4');

  if (asset.sourceUrl) {
    console.log('[worker] Downloading from URL...');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10 * 60 * 1000);
    try {
      const response = await fetchPublicUrl(asset.sourceUrl, controller.signal);
      if (!response.ok) throw new Error(`Failed to fetch source URL: ${response.status}`);
      if (!response.body) throw new Error('Response body is empty');

      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > MAX_SOURCE_SIZE_BYTES) {
        throw new UnrecoverableError(`Source file too large: ${(contentLength / (1024 * 1024 * 1024)).toFixed(1)} GB exceeds limit`);
      }
      if (contentLength > 0) await ensureFreeSpace(workDir, contentLength * (1 + SCRATCH_MULTIPLIER), 'downloading the source');

      await pipeline(Readable.fromWeb(response.body as never), createWriteStream(sourcePath));
    } finally {
      clearTimeout(timeout);
    }
  } else if (asset.sourceKey) {
    console.log('[worker] Downloading from S3 (fallback)...');
    const sourceObject = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: asset.sourceKey }));
    if (sourceObject.ContentLength && sourceObject.ContentLength > MAX_SOURCE_SIZE_BYTES) {
      throw new UnrecoverableError(`Source file too large: ${(sourceObject.ContentLength / (1024 * 1024 * 1024)).toFixed(1)} GB exceeds limit`);
    }
    if (sourceObject.ContentLength) await ensureFreeSpace(workDir, sourceObject.ContentLength * (1 + SCRATCH_MULTIPLIER), 'downloading the source');
    await pipeline(Readable.from(sourceObject.Body as AsyncIterable<Uint8Array>), createWriteStream(sourcePath));
  } else {
    throw new UnrecoverableError('No source available for asset');
  }

  const fileStat = await stat(sourcePath);
  if (fileStat.size > MAX_SOURCE_SIZE_BYTES) throw new UnrecoverableError('Downloaded source file exceeds size limit');
  if (fileStat.size === 0) throw new Error('Downloaded source file is empty');
  return { sourcePath, sizeBytes: fileStat.size, localUpload: false };
}

function describeSource(probe: SourceProbe, toneMap: boolean): string {
  const parts = [
    `${probe.width}x${probe.height}`,
    `${fpsOf(sourceFrameRate(probe)).toFixed(2)} fps${probe.interlaced ? ' (interlaced)' : ''}`,
    `${probe.duration.toFixed(1)}s`,
    `video=${probe.videoCodec ?? '?'}#${probe.videoStreamIndex}`,
    probe.hasAudio ? `audio=${probe.audioCodec ?? '?'}#${probe.audioStreamIndex}` : 'no audio',
  ];
  if (probe.rotation) parts.push(`rotation=${probe.rotation}`);
  if (probe.isHdr) parts.push(`HDR(${probe.colorTransfer}) tone-map=${toneMap ? 'on' : 'off (filters unavailable)'}`);
  return parts.join(', ');
}

/* ─── Post-ready phase (tracks, usage, webhooks) ─── */

interface PostReadyContext {
  asset: typeof assets.$inferSelect;
  assetId: string;
  /** Job id: keys the job's usage reservations. */
  jobKey: string;
  sourcePath: string;
  tmpDir: string;
  probe: SourceProbe;
  /** Source + playback output bytes already accounted for (AI outputs are added here). */
  storageBytes: number;
}

/**
 * Everything that happens after the asset is READY. Nothing in here may flip
 * the asset back to error — every step is individually guarded.
 */
async function runPostReadyPhase({ asset, assetId, jobKey, sourcePath, tmpDir, probe, storageBytes }: PostReadyContext): Promise<void> {
  /* AI Processing — enrichment only */
  let aiTicket: MinutesTicket | null = null;
  try {
    // The column type decodes the JSON on both engines; malformed metadata reads as null.
    const meta = asset.metadata ?? {};
    let aiOptions = meta.aiOptions as { transcription?: boolean; subtitles?: boolean; chapters?: boolean } | undefined;

    /* Read platform AI defaults from settings table if no per-asset override */
    if (!aiOptions) {
      try {
        const condition = asset.orgId ? eq(settings.orgId, asset.orgId) : isNull(settings.orgId);
        const [settingsRow] = await db.select({ aiAutoTranscribe: settings.aiAutoTranscribe, aiAutoChapter: settings.aiAutoChapter }).from(settings).where(condition).limit(1);
        if (settingsRow) {
          const transcribe = settingsRow.aiAutoTranscribe === 'true';
          const chapter = settingsRow.aiAutoChapter === 'true';
          if (!transcribe && !chapter) {
            console.log('[worker] AI processing disabled in platform settings, skipping');
          }
          aiOptions = { transcription: transcribe, subtitles: transcribe, chapters: chapter };
        }
      } catch { /* settings table may not exist yet — default to running AI */ }
    }

    if (isAiConfigured()) {
      // Cloud: the AI phase has its own budget, reserved atomically like encoding —
      // skip (never fail) when exhausted or when the subscription lapsed meanwhile.
      const admission = aiOptions?.transcription === false
        ? { ticket: null, refusal: null }
        : await admitMinutes(asset.orgId, jobKey, 'ai', probe.duration);
      aiTicket = admission.ticket;
      if (admission.refusal) {
        console.warn(`[worker] ${admission.refusal} — skipping AI for asset ${assetId}`);
        await db.insert(aiJobs).values({ id: nanoid(ID_LENGTH.AI_JOB), assetId, status: AI_JOB_STATUS.SKIPPED, errorMessage: admission.refusal });
      } else {
        const aiJobId = nanoid(ID_LENGTH.AI_JOB);
        await db.insert(aiJobs).values({ id: aiJobId, assetId, status: AI_JOB_STATUS.QUEUED });
        const tracks = await processAi({
          assetId, aiJobId, sourcePath, outputDir: tmpDir, durationSec: probe.duration,
          audioStreamIndex: probe.audioStreamIndex, db, aiOptions,
        });
        if (tracks.length) {
          // The outputs are published only if they fit in the org's storage.
          const refusal = await claimStorage(asset.orgId, assetId, storageBytes + await filesSize(tmpDir, tracks));
          if (refusal) {
            console.warn(`[worker] ${refusal} — AI outputs of asset ${assetId} not published`);
            await db.update(aiJobs).set({ status: AI_JOB_STATUS.FAILED, errorMessage: refusal }).where(eq(aiJobs.id, aiJobId)).catch(() => {});
          } else {
            await uploadFiles(tmpDir, `${S3_PATHS.PLAYBACK_PREFIX}/${assetId}`, tracks);
            console.log(`[worker] AI outputs uploaded for asset ${assetId}`);

            // Transcription minutes count only when Whisper actually transcribed the source.
            const [aiJob] = await db.select({ transcriptionStatus: aiJobs.transcriptionStatus }).from(aiJobs).where(eq(aiJobs.id, aiJobId)).limit(1);
            if (aiJob?.transcriptionStatus === AI_STEP_STATUS.COMPLETED) {
              await settleMinutes(asset.orgId, aiTicket, 'ai', probe.duration);
            }
          }
        }
      }
    }
  } catch (aiError) {
    console.error('[worker] AI processing failed (non-fatal):', sanitizeErrorMessage(aiError));
  } finally {
    // Whatever was not settled above (skipped, failed, nothing transcribed) is given back.
    await releaseMinutes(aiTicket);
  }

  /* Fire webhook (fire-and-forget) */
  fireWebhook(WEBHOOK_EVENT.ASSET_READY, {
    assetId,
    playbackId: asset.playbackId,
    duration: Math.round(probe.duration),
  }, asset.orgId).catch(() => {});
}

/* ─── Transcode processor ─────────────────────────────────── */

/** Jobs being processed by this worker right now. */
let runningJobs = 0;

async function processTranscodeJob(job: Job): Promise<void> {
  const { assetId, jobId } = jobDataSchema.parse(job.data);
  const attempt = job.attemptsMade + 1;
  const maxAttempts = job.opts.attempts ?? 1;

  console.log(`[worker] Starting job ${jobId} for asset ${assetId} (attempt ${attempt}/${maxAttempts})`);

  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  if (!asset) throw new UnrecoverableError(`Asset not found: ${assetId}`);

  // Skip if already processed (idempotency for re-delivered jobs)
  if (asset.status === ASSET_STATUS.READY) {
    console.log(`[worker] Asset ${assetId} already ready, skipping`);
    await db.update(jobs).set({ status: JOB_STATUS.COMPLETED, currentStep: null, progress: null }).where(eq(jobs.id, jobId)).catch(() => {});
    return;
  }

  // Cloud: a canceled / read-only / pending org gets no new processing, even for a
  // job queued while it was still active (same state machine as the API guard).
  if (env.HOVOD_CLOUD && asset.orgId) {
    const inactive = await orgWriteRefusal(db, asset.orgId, { cloud: env.HOVOD_CLOUD });
    if (inactive) {
      await markAssetFailed(assetId, jobId, inactive);
      throw new UnrecoverableError(inactive);
    }
  }

  const progress = createProgressReporter((values) =>
    db.update(jobs).set(values).where(and(eq(jobs.id, jobId), eq(jobs.status, JOB_STATUS.PROCESSING))));

  await db.update(jobs)
    .set({ status: JOB_STATUS.PROCESSING, currentStep: PROCESSING_STEP.DOWNLOADING, progress: 0, attempts: attempt, errorMessage: null })
    .where(eq(jobs.id, jobId));
  await db.update(assets).set({ status: ASSET_STATUS.PROCESSING, errorMessage: null }).where(eq(assets.id, assetId));
  // Idempotency: a re-delivered or retried job must not accumulate duplicate rows
  await db.delete(renditions).where(eq(renditions.assetId, assetId));

  const tmpDir = path.join(workDir, `${JOB_DIR_PREFIX}${assetId}-${randomUUID().slice(0, 8)}`);
  const outputDir = path.join(tmpDir, 'hls');
  await mkdir(outputDir, { recursive: true });

  const playbackPrefix = `${S3_PATHS.PLAYBACK_PREFIX}/${assetId}`;
  // This run's renditions live in directories of their own (see @hovod/db playback-keys).
  const generation = nanoid(GENERATION_LENGTH);
  let encodingTicket: MinutesTicket | null = null;
  let storageClaimed = false;
  let uploadStarted = false;
  runningJobs += 1;

  try {
    const source = await resolveSource(asset, tmpDir);
    const sourcePath = source.sourcePath;

    await ensureFreeSpace(workDir, source.sizeBytes * SCRATCH_MULTIPLIER, 'transcoding');

    /* Probe source video */
    await progress.step(PROCESSING_STEP.PROBING);
    const probe = await ffprobe(sourcePath);
    if (probe.videoStreamIndex === null || probe.width === 0 || probe.height === 0) {
      throw new UnrecoverableError('Source has no video stream');
    }
    const capabilities = await getFfmpegCapabilities();
    const toneMap = shouldToneMap(probe, capabilities);
    console.log(`[worker] Source: ${describeSource(probe, toneMap)}`);
    if (probe.duration <= 0) console.warn('[worker] Source duration unknown — timeouts fall back to defaults');

    /* Cloud: authoritative encoding admission now that the duration is known —
       reserved atomically so parallel jobs cannot share the same remaining minutes */
    const admission = await admitMinutes(asset.orgId, jobId, 'encoding', probe.duration);
    if (admission.refusal) throw new UnrecoverableError(admission.refusal);
    encodingTicket = admission.ticket;

    /* Every rendition of every codec, with the scrubber sprite, in as few FFmpeg passes as memory allows */
    const settings = resolveEncoding(encodingDefaults, readEncodingOptions(asset.metadata?.encoding));
    console.log(`[worker] Encoding: ${describeEncoding(settings)}`);
    await progress.step(PROCESSING_STEP.TRANSCODING);
    await mkdir(path.dirname(spritePath(outputDir)), { recursive: true });
    let sprite: SpriteLayout | null = null;
    try {
      sprite = computeSpriteLayout(probe.duration, probe.width, probe.height);
    } catch (err) {
      console.warn(`[worker] No scrubber preview: ${(err as Error).message}`);
    }
    const encoded = await encodeRenditions({
      sourcePath, source: probe, outputDir, generation, settings, capabilities,
      available: await getAvailableEncoders(),
      threads: threadsForJob(workerConfig, runningJobs, env.FFMPEG_THREADS),
      memoryBudgetMiB: workerConfig.memoryBudgetMiB,
      ...(sprite ? { sprite: { layout: sprite, file: spritePath(outputDir) } } : {}),
      onProgress: progress.fraction,
    });
    for (const r of encoded) {
      console.log(`[worker] ${r.quality} ${r.codec} (${r.encoder}): ${r.width}x${r.height}, avg ${(r.averageBandwidth / 1000).toFixed(0)} kbps, peak ${(r.bandwidth / 1000).toFixed(0)} kbps${r.hasAudio ? '' : ', no audio'}`);
    }
    await db.insert(renditions).values(encoded.map((r) => ({
      id: randomUUID(),
      assetId,
      quality: r.quality,
      width: r.width,
      height: r.height,
      bitrateKbps: r.bitrateKbps,
      fileSizeBytes: r.bytes,
      codec: r.codec,
      encoder: r.encoder,
      playlistPath: `${playbackPrefix}/${r.playlistPath}`,
    })));

    /* One downloadable MP4 from the best H.264 rendition (repackaged, no re-encoding) */
    await progress.step(PROCESSING_STEP.THUMBNAILS);
    const best = encoded.filter((r) => r.codec === VIDEO_CODEC.H264).at(-1)!;
    try {
      await createDownloadableMp4(outputDir, best.playlistPath, probe.duration);
    } catch (err) {
      console.warn(`[worker] Downloadable MP4 failed (non-fatal, download disabled): ${(err as Error).message}`);
      await rm(path.join(outputDir, 'download.mp4'), { force: true }).catch(() => {});
    }

    /* Thumbnails — a failure only disables the scrubber preview or the poster */
    try {
      if (!sprite) throw new Error('no layout');
      await stat(spritePath(outputDir));
      await writeSpriteVtt(outputDir, sprite, probe.duration);
      console.log(`[worker] Sprite: ${sprite.count} tiles every ${sprite.interval}s (${sprite.cols}x${sprite.rows})`);
    } catch (err) {
      if (sprite) console.warn(`[worker] Thumbnail sprite failed (non-fatal, scrubber preview disabled): ${(err as Error).message}`);
      await rm(path.dirname(spritePath(outputDir)), { recursive: true, force: true }).catch(() => {});
    }
    try {
      await extractPoster(sourcePath, outputDir, probe, capabilities);
      await stat(path.join(outputDir, S3_PATHS.THUMBNAIL));
    } catch (err) {
      console.warn(`[worker] Poster extraction failed, retrying at t=0: ${(err as Error).message}`);
      await extractPoster(sourcePath, outputDir, probe, capabilities, true).catch((retryErr: Error) => {
        console.warn(`[worker] Poster extraction failed (non-fatal): ${retryErr.message}`);
      });
    }

    await writeMasterPlaylist(path.join(outputDir, S3_PATHS.MASTER_PLAYLIST), encoded);

    /* Storage: source object + everything about to be published (AI outputs are added
       later). Checked against the org's limit before anything is uploaded; the local
       output is discarded with the job directory when it does not fit. */
    const storageBytes = source.sizeBytes + await directorySize(outputDir);
    const storageRefusal = await claimStorage(asset.orgId, assetId, storageBytes);
    if (storageRefusal) throw new UnrecoverableError(storageRefusal);
    storageClaimed = true;

    await progress.step(PROCESSING_STEP.UPLOADING);
    console.log('[worker] Uploading to S3...');
    uploadStarted = true;
    await uploadDirectory(outputDir, playbackPrefix, S3_PATHS.MASTER_PLAYLIST, progress.fraction);
    await progress.stop();

    /* Mark as ready — the job is complete from here on */
    await db.update(assets).set({
      status: ASSET_STATUS.READY,
      durationSec: Math.round(probe.duration),
      storageBytes,
      errorMessage: null,
      metadata: initialArchiveMetadata(source.localUpload ? source.sizeBytes : null),
    }).where(eq(assets.id, assetId));
    uploadStarted = false;
    await db.update(jobs).set({ status: JOB_STATUS.COMPLETED, currentStep: null, progress: null, errorMessage: null }).where(eq(jobs.id, jobId));
    console.log(`[worker] Asset ${assetId} is ready (${(storageBytes / (1024 * 1024)).toFixed(1)} MB stored)`);

    /* Encoding usage — the probed duration, settled once per successful transcode */
    await settleMinutes(asset.orgId, encodingTicket, 'encoding', probe.duration);
    encodingTicket = null;

    await runPostReadyPhase({ asset, assetId, jobKey: jobId, sourcePath, tmpDir, probe, storageBytes });

    console.log(`[worker] Job ${jobId} completed successfully`);
  } catch (error) {
    // Give back what this attempt reserved: a retry reserves again.
    await progress.stop();
    await releaseMinutes(encodingTicket);
    if (uploadStarted) {
      await deleteGeneration(s3, env.S3_BUCKET, assetId, generation).catch((err: Error) => {
        console.warn(`[worker] Could not remove the partial upload of asset ${assetId}: ${err.message}`);
      });
    }
    if (storageClaimed) await writeStorageBytes(assetId, asset.storageBytes);

    const message = sanitizeErrorMessage(error);
    const willRetry = !(error instanceof UnrecoverableError) && attempt < maxAttempts;
    console.error(`[worker] Job ${jobId} failed (attempt ${attempt}/${maxAttempts}${willRetry ? ', will retry' : ''}):`, message);

    if (willRetry) {
      await markRetryPending(assetId, jobId, message, attempt);
    } else {
      await markAssetFailed(assetId, jobId, message);
      fireWebhook(WEBHOOK_EVENT.ASSET_ERROR, { assetId, errorMessage: message }, asset.orgId).catch(() => {});
    }

    throw error;
  } finally {
    runningJobs -= 1;
    try {
      await rm(tmpDir, { recursive: true, force: true });
    } catch (cleanupError) {
      console.error(`[worker] Failed to clean up temp directory: ${tmpDir}`);
    }
  }
}

// BullMQ persists the thrown message and stack before emitting "failed".
const worker = new Worker(TRANSCODE_QUEUE, async (job) => {
  try {
    await processTranscodeJob(job);
  } catch (error) {
    throw unwrapDbError(error);
  }
}, {
  connection: { url: env.REDIS_URL },
  concurrency: workerConfig.concurrency,
  // FFmpeg jobs are long: renew the lock less often and tolerate slow event loops
  lockDuration: 120_000,
  stalledInterval: 60_000,
  autorun: false,
});

let archiving = false;
function scheduleArchives() {
  if (archiving || shuttingDown) return;
  archiving = true;
  retryArchives(db, s3, env.S3_BUCKET, env.UPLOAD_DIR, (id) => isJobLive(transcodeJobIdFor(id)))
    .catch((err) => console.warn(`[worker] Archive sweep failed: ${err.message}`))
    .finally(() => { archiving = false; });
}

worker.on('completed', scheduleArchives);
worker.on('ready', () => {
  console.log('[worker] Worker ready, waiting for jobs...');
});

worker.on('failed', (job, err) => {
  const message = sanitizeErrorMessage(err);
  if (!job) {
    console.error(`[worker] A job failed without job data: ${message}`);
    return;
  }
  const parsed = jobDataSchema.safeParse(job.data);
  // Only write terminal state when BullMQ will not retry the job
  job.getState().then(async (state) => {
    if (state !== 'failed') {
      console.warn(`[worker] Job ${job.id} failed, retry scheduled (${state}): ${message}`);
      return;
    }
    console.error(`[worker] Job ${job.id} failed permanently: ${message}`);
    if (parsed.success) await markAssetFailed(parsed.data.assetId, parsed.data.jobId, message);
  }).catch((stateErr) => {
    console.error(`[worker] Could not resolve state of failed job ${job.id}: ${sanitizeErrorMessage(stateErr)}`);
  });
});

// BullMQ emits Redis connection errors here — without a listener they crash the process
worker.on('error', (err) => {
  console.error(`[worker] Worker error: ${sanitizeErrorMessage(err)}`);
});

worker.on('stalled', (jobId) => {
  console.warn(`[worker] Job ${jobId} stalled (lock expired) — BullMQ will retry it or fail it`);
  // A job that stalled too often is moved straight to failed without a 'failed' event
  Job.fromId(transcodeQueue, jobId).then(async (job) => {
    if (!job) return;
    const state = await job.getState();
    if (state !== 'failed') return;
    const parsed = jobDataSchema.safeParse(job.data);
    if (!parsed.success) return;
    console.error(`[worker] Job ${jobId} exceeded the stall limit — marking asset ${parsed.data.assetId} as error`);
    await markAssetFailed(parsed.data.assetId, parsed.data.jobId, INTERRUPTED_MESSAGE);
  }).catch((err) => {
    console.error(`[worker] Could not inspect stalled job ${jobId}: ${(err as Error).message}`);
  });
});

/* ─── Analytics Worker ────────────────────────────────────── */

const analyticsWorker = createAnalyticsWorker(env.REDIS_URL);

/* ─── Maintenance (expired reservations, abandoned uploads) ── */

const maintenance = startMaintenance(db, s3, env.S3_BUCKET);

/* ─── Lifecycle ───────────────────────────────────────────── */

let shuttingDown = false;

async function shutdown(signal: string, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[worker] Received ${signal}, shutting down...`);
  const forceExit = setTimeout(() => {
    console.error('[worker] Shutdown timed out, exiting');
    process.exit(exitCode || 1);
  }, 30_000);
  forceExit.unref();
  maintenance.stop();
  try {
    await Promise.allSettled([worker.close(), analyticsWorker.close(), transcodeQueue.close()]);
  } finally {
    process.exit(exitCode);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (error) => {
  const reason = unwrapDbError(error);
  console.error('[worker] Unhandled promise rejection:', reason instanceof Error ? reason.stack ?? reason.message : reason);
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (error) => {
  const err = unwrapDbError(error);
  console.error('[worker] Uncaught exception:', err.stack ?? err.message);
  shutdown('uncaughtException', 1);
});

async function boot() {
  const capabilities = await getFfmpegCapabilities();
  console.log(`[worker] FFmpeg ${capabilities.version}, HDR tone-mapping ${capabilities.tonemapx ? 'fast (tonemapx)' : capabilities.hdrToneMapping ? 'slow (zscale)' : 'unavailable (plain 8-bit conversion)'}`);
  const available = await getAvailableEncoders();
  console.log(`[worker] Encoders: ${[...available.names].join(', ') || 'none'}`);
  if (!available.names.has('libx264')) console.error('[worker] This FFmpeg has no working libx264 encoder: videos cannot be processed');

  try {
    const removed = await sweepStaleJobDirs(workDir);
    if (removed > 0) console.log(`[worker] Swept ${removed} stale job director${removed === 1 ? 'y' : 'ies'} from ${workDir}`);
  } catch (err) {
    console.warn(`[worker] Stale directory sweep failed: ${(err as Error).message}`);
  }

  try {
    await reconcileInterruptedAssets();
  } catch (err) {
    console.error(`[worker] Startup reconciliation failed: ${sanitizeErrorMessage(err)}`);
  }

  scheduleArchives();
  setInterval(scheduleArchives, 60_000).unref();

  worker.run().catch((err) => {
    console.error(`[worker] Worker loop crashed: ${sanitizeErrorMessage(err)}`);
    shutdown('worker-crash', 1);
  });
}

boot().catch((err) => {
  console.error(`[worker] Boot failed: ${sanitizeErrorMessage(err)}`);
  shutdown('boot-failure', 1);
});
