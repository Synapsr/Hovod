import { Queue, type RedisClient } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import { ANALYTICS } from '@hovod/db';
import { env } from './env.js';
import { AppError } from './middleware/error-handler.js';

/** Keep finished jobs around for inspection, but never let Redis grow unbounded. */
const jobRetention = {
  removeOnComplete: { age: 86_400, count: 1000 },   // 1 day
  removeOnFail: { age: 604_800, count: 1000 },      // 7 days
};

const QUEUE_TIMEOUT_MS = 2_000;

export const transcodeQueue = new Queue('transcode', {
  connection: {
    url: env.REDIS_URL,
    // A timed-out enqueue or removal must not be replayed after reconnect.
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
    commandTimeout: QUEUE_TIMEOUT_MS,
  },
  defaultJobOptions: {
    ...jobRetention,
    // Safe because the worker is idempotent (renditions rows are reset at job start)
    attempts: 2,
    backoff: { type: 'exponential', delay: 30_000 },
  },
});

/** Bound initial connection as well as BullMQ calls. Never start a command after the deadline. */
export async function queueRequest<T>(log: FastifyBaseLogger, run: (redis: RedisClient) => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Queue request timed out after ${QUEUE_TIMEOUT_MS} ms`)), QUEUE_TIMEOUT_MS);
  });
  try {
    const redis = await Promise.race([transcodeQueue.client, deadline]);
    if (redis.status !== 'ready') throw new Error(`Redis connection is ${redis.status}`);
    return await Promise.race([run(redis), deadline]);
  } catch (err) {
    if (err instanceof Error && err.message.includes('locked by another worker')) {
      throw new AppError(409, 'Processing is still in progress. Retry when it finishes.', 'asset_busy');
    }
    log.warn({ err }, 'Processing queue request failed');
    throw new AppError(503, 'Processing queue unavailable. Retry shortly.', 'queue_unavailable');
  } finally {
    clearTimeout(timer!);
  }
}

/** Analytics maintenance (session retention cleanup). Consumed by apps/worker/src/analytics-worker.ts. */
export const analyticsQueue = new Queue(ANALYTICS.QUEUE_NAME, {
  connection: { url: env.REDIS_URL },
  defaultJobOptions: { ...jobRetention },
});

/**
 * Deterministic BullMQ job id for an asset's transcode job (one in-flight job
 * per asset). BullMQ forbids ':' in custom ids, hence the dash.
 * Mirrored in apps/worker/src/index.ts (transcodeJobIdFor).
 */
export function transcodeJobId(assetId: string): string {
  return `transcode-${assetId}`;
}

/**
 * Register the daily session cleanup and drop the v0.x aggregation schedulers
 * (hourly/daily rollups, 30-day event purge) that no longer have a consumer.
 */
export async function scheduleAnalyticsJobs() {
  await analyticsQueue.upsertJobScheduler(
    'analytics-cleanup',
    { every: 86_400_000 },
    { name: 'cleanup', data: { type: 'cleanup', retentionDays: env.ANALYTICS_RETENTION_DAYS } },
  );

  const legacy = new Queue(ANALYTICS.LEGACY_QUEUE_NAME, { connection: { url: env.REDIS_URL } });
  try {
    for (const id of ['hourly-aggregation', 'daily-aggregation', 'cleanup-events']) {
      await legacy.removeJobScheduler(id).catch(() => {});
    }
  } finally {
    await legacy.close();
  }
}
