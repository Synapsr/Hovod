import { Worker } from 'bullmq';
import type { ResultSetHeader } from 'mysql2/promise';
import { ANALYTICS, createDb, purgeMcpConfirmations, purgeOAuthState, unwrapDbError } from '@hovod/db';
import { env } from './env.js';

/**
 * Analytics maintenance worker.
 *
 * Analytics are computed on read from `playback_sessions` (see
 * apps/api/src/services/analytics.ts); the only background job left is the
 * daily retention cleanup scheduled by the API (apps/api/src/queue.ts), which
 * also runs the OAuth housekeeping of AI-assistant connections and purges
 * their expired action confirmations.
 */

const { pool } = createDb(env.DATABASE_URL, { connectionLimit: 2 });

interface CleanupJob {
  type: 'cleanup';
  retentionDays?: number;
}

/** Expired single-use confirmations of AI-assistant actions. Never fails the job. */
export async function cleanupMcpConfirmations(): Promise<void> {
  try {
    const removed = await purgeMcpConfirmations(pool);
    console.log(`[mcp] Cleanup: removed ${removed} expired confirmation(s)`);
  } catch (error) {
    console.warn(`[mcp] Cleanup failed: ${error instanceof Error ? unwrapDbError(error).message : String(error)}`);
  }
}

/**
 * Delete sessions that started more than `retentionDays` ago, in batches of
 * {@link ANALYTICS.CLEANUP_BATCH_SIZE} rows until drained (a single huge DELETE
 * would hold locks for minutes on a busy install).
 */
export async function cleanupOldSessions(retentionDays: number): Promise<number> {
  const days = Number.isFinite(retentionDays) && retentionDays > 0 ? retentionDays : ANALYTICS.RETENTION_DAYS_DEFAULT;
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const batch = ANALYTICS.CLEANUP_BATCH_SIZE;

  let removed = 0;
  for (;;) {
    const [res] = await pool.query<ResultSetHeader>(
      'DELETE FROM playback_sessions WHERE started_at < ? LIMIT ?',
      [cutoff, batch],
    );
    removed += res.affectedRows;
    if (res.affectedRows < batch) break;
  }

  console.log(`[analytics] Cleanup: removed ${removed} session(s) older than ${days} days`);
  return removed;
}

/** Expired OAuth codes and tokens, ended connections, unused registrations, old assistant activity. Never fails the job. */
export async function cleanupOAuth(): Promise<void> {
  try {
    const summary = await purgeOAuthState(pool);
    console.log(`[oauth] Cleanup: ${summary.codes} code(s), ${summary.tokens} token(s), ${summary.endedGrants} connection(s) ended, ${summary.deletedGrants} deleted, ${summary.clients} client(s), ${summary.activity} activity row(s)`);
  } catch (error) {
    console.warn(`[oauth] Cleanup failed: ${error instanceof Error ? unwrapDbError(error).message : String(error)}`);
  }
}

export function createAnalyticsWorker(redisUrl: string) {
  const worker = new Worker(
    ANALYTICS.QUEUE_NAME,
    async (job) => {
      const data = job.data as CleanupJob;
      if (data.type !== 'cleanup') {
        console.warn(`[analytics] Ignoring unknown job type "${String(data.type)}"`);
        return;
      }
      await cleanupMcpConfirmations();
      try {
        await cleanupOldSessions(data.retentionDays ?? ANALYTICS.RETENTION_DAYS_DEFAULT);
      } catch (error) {
        throw unwrapDbError(error);
      }
      await cleanupOAuth();
    },
    { connection: { url: redisUrl }, concurrency: 1 },
  );

  worker.on('ready', () => {
    console.log('[analytics] Analytics worker ready');
  });

  worker.on('failed', (job, err) => {
    console.error(`[analytics] Job ${job?.id} failed:`, unwrapDbError(err).message);
  });

  return worker;
}
