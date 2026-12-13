import type { FastifyBaseLogger } from 'fastify';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { settings, S3_PATHS } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';
import { s3Client } from '../s3.js';

/**
 * Logo objects that may no longer be referenced: a displaced logo whose deletion
 * failed, and the keys involved in a settings write whose outcome is unknown.
 *
 * They wait in a Redis sorted set (member = object key, score = earliest time to
 * look at it). A pass deletes the objects no settings row references and forgets
 * the ones still in use, so it never removes a live logo. Passes run at boot,
 * every 10 minutes, and after each logo replacement or deletion.
 */
export const LOGO_CLEANUP_KEY = 'hovod:settings:logo-cleanup';
/** A write whose outcome is unknown may still commit: give it time before checking. */
export const UNCERTAIN_WRITE_DELAY_MS = 60_000;
const CLEANUP_INTERVAL_MS = 10 * 60_000;
const CLEANUP_BATCH = 100;

type Log = Pick<FastifyBaseLogger, 'warn' | 'error'>;

let client: Redis | null = null;
function redis(): Redis {
  if (!client) {
    client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
    client.on('error', () => { /* surfaced by the failing command */ });
  }
  return client;
}

/** Objects of one settings row live under this prefix. */
export function logoPrefix(settingsId: string): string {
  return `${S3_PATHS.SETTINGS_PREFIX}/${settingsId}/`;
}

/** Delete one logo object; false (and a warning) when storage refused. */
export async function deleteLogoObject(key: string, log: Log): Promise<boolean> {
  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return true;
  } catch (err) {
    log.warn({ key, reason: (err as Error).message }, 'could not delete a logo object');
    return false;
  }
}

/** Remember objects to check later. Without Redis, log them for a manual cleanup. */
export async function queueLogoCleanup(keys: string[], log: Log, delayMs = 0): Promise<boolean> {
  if (keys.length === 0) return true;
  const at = Date.now() + delayMs;
  try {
    await redis().zadd(LOGO_CLEANUP_KEY, ...keys.flatMap((key) => [at, key]));
    return true;
  } catch (err) {
    log.error({ keys, reason: (err as Error).message },
      'could not queue logo objects for cleanup: delete them from the bucket if no settings row references them');
    return false;
  }
}

// Forget a key only if nobody queued it again since it was read
const REMOVE_IF_UNCHANGED = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) == ARGV[2] then
  return redis.call('ZREM', KEYS[1], ARGV[1])
end
return 0`;

/**
 * One pass over the due keys (only those under `prefix` when given). Returns the
 * keys still waiting under `prefix` (or in total), or null when the queue could
 * not be read.
 */
export async function runLogoCleanup(log: Log, prefix?: string): Promise<string[] | null> {
  try {
    const due = await redis().zrangebyscore(LOGO_CLEANUP_KEY, '-inf', Date.now(), 'WITHSCORES', 'LIMIT', 0, CLEANUP_BATCH);
    for (let i = 0; i < due.length; i += 2) {
      const key = due[i]!;
      const score = due[i + 1]!;
      if (prefix && !key.startsWith(prefix)) continue;
      const [referenced] = await db.select({ id: settings.id }).from(settings).where(eq(settings.logoKey, key)).limit(1);
      if (referenced || await deleteLogoObject(key, log)) {
        await redis().eval(REMOVE_IF_UNCHANGED, 1, LOGO_CLEANUP_KEY, key, score);
      }
    }
    const waiting = await redis().zrange(LOGO_CLEANUP_KEY, 0, -1);
    return prefix ? waiting.filter((key) => key.startsWith(prefix)) : waiting;
  } catch (err) {
    log.warn({ reason: (err as Error).message }, 'logo cleanup pass failed');
    return null;
  }
}

export interface LogoCleanupScheduler {
  stop(): Promise<void>;
}

/** Run a pass now and every 10 minutes (several replicas doing so is harmless). */
export function startLogoCleanup(log: Log): LogoCleanupScheduler {
  let stopped = false;
  const tick = () => { if (!stopped) void runLogoCleanup(log); };
  tick();
  const timer = setInterval(tick, CLEANUP_INTERVAL_MS);
  timer.unref();
  return {
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      await client?.quit().catch(() => {});
      client = null;
    },
  };
}
