import type { FastifyBaseLogger } from 'fastify';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { inArray } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { settings, S3_PATHS } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';
import { s3Client } from '../s3.js';
import { deleteObjectKeys, listObjectPages, reconcileLogoObjects, type LogoReconcileSummary } from './logo-reconcile.js';

/**
 * Logo objects are deleted right away when a request knows it can (its own
 * upload was certainly not saved, or it displaced the previous logo). Anything
 * else (a failed deletion, a settings write whose outcome is unknown, a crash in
 * between) is reclaimed by the reconcile below: hourly and at boot, it deletes
 * the objects under `settings/<id>/` of this database's settings rows that no
 * row references and that are more than a day old. See logo-reconcile.ts for
 * why that never removes a live logo, nor another installation's.
 */
export const LOGO_ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
export const LOGO_RECONCILE_INTERVAL_MS = 60 * 60 * 1000;
export const LOGO_RECONCILE_LOCK_KEY = 'hovod:logo-reconcile';
/** Shorter than the interval, so the next hourly run finds it expired. */
export const LOGO_RECONCILE_LOCK_TTL_SEC = 50 * 60;

type Log = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;

/** Objects of one settings row live under this prefix. */
export function logoPrefix(settingsId: string): string {
  return `${S3_PATHS.SETTINGS_PREFIX}/${settingsId}/`;
}

/** Delete one logo object; false (and a warning) when storage refused. */
export async function deleteLogoObject(key: string, log: Pick<Log, 'warn'>): Promise<boolean> {
  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return true;
  } catch (err) {
    log.warn({ key, reason: (err as Error).message }, 'could not delete a logo object; it is reclaimed by the next reconcile after a day');
    return false;
  }
}

/** One reconcile pass over the whole settings prefix (no locking). */
export async function runLogoReconcile(log: Log, minAgeMs = LOGO_ORPHAN_MIN_AGE_MS): Promise<LogoReconcileSummary> {
  const prefix = `${S3_PATHS.SETTINGS_PREFIX}/`;
  return reconcileLogoObjects({
    prefix,
    listPages: () => listObjectPages(s3Client, env.S3_BUCKET, prefix),
    knownSettingsIds: async (ids) => {
      const rows = await db.select({ id: settings.id }).from(settings).where(inArray(settings.id, ids));
      return new Set(rows.map((r) => r.id));
    },
    referenced: async (keys) => {
      const rows = await db.select({ logoKey: settings.logoKey }).from(settings).where(inArray(settings.logoKey, keys));
      return new Set(rows.map((r) => r.logoKey).filter((k): k is string => k !== null));
    },
    deleteKeys: (keys) => deleteObjectKeys(s3Client, env.S3_BUCKET, keys,
      (key, reason) => log.warn({ key, reason }, 'could not delete an unreferenced logo object')),
    now: () => Date.now(),
    minAgeMs,
  });
}

export interface LogoReconcileScheduler {
  stop(): Promise<void>;
}

/**
 * Run the reconcile at boot and every hour, under a Redis lock (`SET NX EX`, as
 * the billing reconcile does) so replicas do not repeat each other's work. The
 * lock only saves work: two passes at once are still correct.
 */
export function startLogoReconcile(log: Log): LogoReconcileScheduler {
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
  redis.on('error', () => { /* surfaced by the failing command */ });
  redis.connect().catch(() => { /* retried on the next tick */ });

  let running = false;
  let stopped = false;
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      const locked = await redis.set(LOGO_RECONCILE_LOCK_KEY, String(process.pid), 'EX', LOGO_RECONCILE_LOCK_TTL_SEC, 'NX');
      if (locked !== 'OK') return;
      const summary = await runLogoReconcile(log);
      log.info(summary, 'logo reconcile pass');
    } catch (err) {
      log.warn({ reason: (err as Error).message }, 'logo reconcile pass failed; retried within the hour');
    } finally {
      running = false;
    }
  };

  void tick();
  const timer = setInterval(() => { void tick(); }, LOGO_RECONCILE_INTERVAL_MS);
  timer.unref();
  return {
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await redis.quit().catch(() => {});
    },
  };
}
