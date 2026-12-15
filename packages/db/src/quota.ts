/**
 * Atomic quota bookkeeping shared by the API and the worker.
 *
 * Every admission decision locks the organization row (`SELECT … FOR UPDATE`)
 * and reads the recorded usage *plus* what other jobs already reserved, so two
 * jobs running side by side can never both fit in the same remaining minutes or
 * bytes.
 *
 * Plans only exist in cloud mode. Every entry point takes `cloud` (the caller's
 * `HOVOD_CLOUD`) and, without it, enforces nothing and takes no org lock,
 * whatever the org row says: a self-host install upgraded from an older version
 * can still carry a `pro` / `business` value in `organizations.plan`, and no
 * subscription (which would read as `pending`).
 */
import { and, eq, gt, inArray, lt, ne, sql } from 'drizzle-orm';
import type { MySql2Database } from 'drizzle-orm/mysql2';
import * as schema from './schema.js';
import { assets, organizations, usageMonthly, usageReservations } from './schema.js';
import { ASSET_STATUS } from './constants.js';
import { withDeadlockRetry } from './retry.js';
import {
  INACTIVE_SUBSCRIPTION_MESSAGE,
  isTrialing,
  limitsForSubscription,
  minutesQuotaRefusal,
  modeAllowsWrites,
  storageWouldExceed,
  storageLimitMessage,
  subscriptionMode,
  usageMonthKey,
} from './usage.js';

export type HovodDb = MySql2Database<typeof schema>;
type Tx = Parameters<Parameters<HovodDb['transaction']>[0]>[0];

export type UsageKind = 'encoding' | 'ai';

/** A reservation older than this no longer counts (a crashed worker must not block the org forever). */
export const USAGE_RESERVATION_TTL_MS = 24 * 3_600_000;
/**
 * Expired reservations are deleted this long after they stopped counting (a job
 * running past the TTL can still settle its own), by
 * {@link sweepExpiredUsageReservations} — never during an admission, where a
 * range DELETE would gap-lock the index every other organization inserts into.
 */
export const RESERVATION_SWEEP_AFTER_MS = 7 * 86_400_000;

export type Admission =
  | { ok: true; /** False when nothing is enforced for the org (no plan): settle without a reservation. */ reserved: boolean }
  | { ok: false; reason: 'inactive' | 'quota'; message: string };

async function lockOrg(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({
      plan: organizations.plan,
      subscriptionStatus: organizations.subscriptionStatus,
      graceUntil: organizations.graceUntil,
      currentPeriodEnd: organizations.currentPeriodEnd,
    })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .for('update');
  return org ?? null;
}

/**
 * Why the org may not start new work right now, or `null` when it may (same
 * state machine as the API's entitlement guard; always `null` outside cloud
 * mode). Not locking: a cheap check before downloading or probing a source.
 */
export async function orgWriteRefusal(db: HovodDb, orgId: string, opts: { cloud: boolean; now?: Date }): Promise<string | null> {
  if (!opts.cloud) return null;
  const now = opts.now ?? new Date();
  const [org] = await db
    .select({
      subscriptionStatus: organizations.subscriptionStatus,
      graceUntil: organizations.graceUntil,
      currentPeriodEnd: organizations.currentPeriodEnd,
    })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  if (!org) return INACTIVE_SUBSCRIPTION_MESSAGE;
  return modeAllowsWrites(subscriptionMode(org, now)) ? null : INACTIVE_SUBSCRIPTION_MESSAGE;
}

/**
 * Admit `seconds` of encoding or transcription for the org: refuses when the
 * subscription no longer allows writes or when recorded usage + live
 * reservations + `seconds` would cross the ceiling (the trial counts every
 * month, a paid plan the current UTC month). Otherwise records a reservation
 * under `id` — deterministic per job, so a retried job replaces its own.
 * Outside cloud mode every job is admitted without a reservation.
 */
export async function reserveUsage(
  db: HovodDb,
  input: { id: string; orgId: string; kind: UsageKind; seconds: number; cloud: boolean; now?: Date },
): Promise<Admission> {
  if (!input.cloud) return { ok: true, reserved: false };
  const now = input.now ?? new Date();
  const seconds = Math.max(0, Math.round(input.seconds));
  return withDeadlockRetry(() => db.transaction(async (tx) => {
    const org = await lockOrg(tx, input.orgId);
    if (!org || !modeAllowsWrites(subscriptionMode(org, now))) {
      return { ok: false, reason: 'inactive', message: INACTIVE_SUBSCRIPTION_MESSAGE } as const;
    }
    const limits = limitsForSubscription(org.plan, org.subscriptionStatus);
    if (!limits) return { ok: true, reserved: false } as const;

    const trial = isTrialing(org.subscriptionStatus);
    const month = usageMonthKey(now);
    const column = input.kind === 'encoding' ? usageMonthly.encodingSec : usageMonthly.aiSec;

    // Plain (non-locking) reads: the org row lock already serialises every
    // admission of this org, and a locking read here would gap-lock the indexes
    // the other organizations insert into.
    const [recorded] = await tx
      .select({ total: sql<string | number | null>`COALESCE(SUM(${column}), 0)` })
      .from(usageMonthly)
      .where(trial
        ? eq(usageMonthly.orgId, input.orgId)
        : and(eq(usageMonthly.orgId, input.orgId), eq(usageMonthly.month, month)));
    const [held] = await tx
      .select({ total: sql<string | number | null>`COALESCE(SUM(${usageReservations.seconds}), 0)` })
      .from(usageReservations)
      .where(and(
        eq(usageReservations.orgId, input.orgId),
        eq(usageReservations.kind, input.kind),
        ne(usageReservations.id, input.id),
        gt(usageReservations.expiresAt, now),
        ...(trial ? [] : [eq(usageReservations.month, month)]),
      ));

    const usedSec = Number(recorded?.total ?? 0) + Number(held?.total ?? 0);
    const message = minutesQuotaRefusal(
      input.kind === 'encoding' ? 'encoding' : 'AI',
      { usedSec, limitMinutes: input.kind === 'encoding' ? limits.encodingMinutes : limits.aiMinutes, trial },
      seconds,
      now,
    );
    if (message) return { ok: false, reason: 'quota', message } as const;

    const expiresAt = new Date(now.getTime() + USAGE_RESERVATION_TTL_MS);
    await tx.insert(usageReservations)
      .values({ id: input.id, orgId: input.orgId, kind: input.kind, month, seconds, expiresAt })
      .onDuplicateKeyUpdate({ set: { seconds, month, expiresAt } });
    return { ok: true, reserved: true } as const;
  }));
}

/**
 * Turn a reservation into recorded usage, exactly once: the reservation row is
 * deleted in the same transaction that increments `usage_monthly` (in the month
 * the job was admitted). `reserved: false` (nothing was enforced) records
 * directly in the current month. Resolves to whether anything was recorded.
 */
export async function settleUsage(
  db: HovodDb,
  input: { id: string; orgId: string; kind: UsageKind; seconds: number; reserved: boolean; now?: Date },
): Promise<boolean> {
  const seconds = Math.max(0, Math.round(input.seconds));
  return withDeadlockRetry(() => db.transaction(async (tx) => {
    let month = usageMonthKey(input.now ?? new Date());
    if (input.reserved) {
      const [row] = await tx.select({ month: usageReservations.month })
        .from(usageReservations)
        .where(eq(usageReservations.id, input.id))
        .for('update');
      if (!row) return false; // already settled — never count a job twice
      await tx.delete(usageReservations).where(eq(usageReservations.id, input.id));
      month = row.month;
    }
    if (seconds === 0) return false;
    const encodingSec = input.kind === 'encoding' ? seconds : 0;
    const aiSec = input.kind === 'ai' ? seconds : 0;
    await tx.insert(usageMonthly)
      .values({ orgId: input.orgId, month, encodingSec, aiSec })
      .onDuplicateKeyUpdate({
        set: {
          encodingSec: sql`${usageMonthly.encodingSec} + ${encodingSec}`,
          aiSec: sql`${usageMonthly.aiSec} + ${aiSec}`,
        },
      });
    return true;
  }));
}

/** Drop a reservation (job failed or skipped the step). Idempotent. */
export async function releaseUsage(db: HovodDb, id: string): Promise<void> {
  await withDeadlockRetry(() => db.delete(usageReservations).where(eq(usageReservations.id, id)));
}

/**
 * Delete reservations that expired more than {@link RESERVATION_SWEEP_AFTER_MS}
 * ago, by primary key in small batches (the periodic maintenance job of the
 * worker). Safe to run from several replicas at once. Resolves to the number of
 * rows removed.
 */
export async function sweepExpiredUsageReservations(db: HovodDb, now: Date = new Date(), batchSize = 500): Promise<number> {
  const cutoff = new Date(now.getTime() - RESERVATION_SWEEP_AFTER_MS);
  let removed = 0;
  for (;;) {
    const rows = await db.select({ id: usageReservations.id })
      .from(usageReservations)
      .where(lt(usageReservations.expiresAt, cutoff))
      .limit(batchSize);
    if (rows.length === 0) break;
    const [result] = await withDeadlockRetry(() => db.delete(usageReservations).where(and(
      inArray(usageReservations.id, rows.map((r) => r.id)),
      lt(usageReservations.expiresAt, cutoff),
    )));
    removed += result.affectedRows;
    if (rows.length < batchSize) break;
  }
  return removed;
}

/**
 * Set `assets.storage_bytes` of one asset to `bytes`, refusing when the org's
 * other assets plus `bytes` would cross its storage ceiling. Atomic with every
 * other storage decision of the org (lock on the organization row), so two
 * uploads or jobs finishing together cannot both take the last gigabytes.
 * Outside cloud mode, and for an org without a plan, never refused.
 */
export async function reserveStorage(
  db: HovodDb,
  input: { orgId: string; assetId: string; bytes: number; cloud: boolean },
): Promise<{ ok: true } | { ok: false; message: string }> {
  const bytes = Math.max(0, Math.round(input.bytes));
  return withDeadlockRetry(() => db.transaction(async (tx) => {
    const refusal = input.cloud ? await storageRefusal(tx, input.orgId, input.assetId, bytes) : null;
    if (refusal) return { ok: false, message: refusal } as const;
    await tx.update(assets).set({ storageBytes: bytes }).where(eq(assets.id, input.assetId));
    return { ok: true } as const;
  }));
}

/**
 * Cloud mode only. Under the org lock (taken here): why `bytes` for `assetId`
 * would cross the org's storage ceiling given every other asset, or `null`
 * when it fits (always for an org without a plan).
 */
async function storageRefusal(tx: Tx, orgId: string, assetId: string, bytes: number): Promise<string | null> {
  const org = await lockOrg(tx, orgId);
  const limits = org ? limitsForSubscription(org.plan, org.subscriptionStatus) : null;
  if (!limits || limits.storageGb === null) return null;
  const [others] = await tx
    .select({ total: sql<string | number | null>`COALESCE(SUM(${assets.storageBytes}), 0)` })
    .from(assets)
    .where(and(
      eq(assets.orgId, orgId),
      ne(assets.id, assetId),
      ne(assets.status, ASSET_STATUS.DELETED),
    ));
  if (storageWouldExceed(Number(others?.total ?? 0) + bytes, limits.storageGb)) {
    return storageLimitMessage(limits.storageGb, isTrialing(org?.subscriptionStatus));
  }
  return null;
}

export type SourceCommit =
  | { ok: true }
  /** The asset is no longer waiting for a source: someone else committed one (or it was processed). */
  | { ok: false; reason: 'state'; status: string | null; sourceKey: string | null }
  /** The source does not fit in the org's storage. */
  | { ok: false; reason: 'storage'; message: string };

/**
 * Commit an uploaded source in one transaction: lock the org (storage
 * decisions, cloud mode only) then the asset, check the asset is still
 * `created`, check the measured size fits the org's storage (cloud mode only),
 * and only then record the size and the source key and move the asset to
 * `uploaded`. A repeated or concurrent
 * completion finds the asset already past `created` and changes nothing, so a
 * replay can never lower the bytes recorded for an asset. Deadlocks are
 * retried; the caller measures and cleans up the object.
 *
 * `publish` runs inside the transaction once the asset is claimed, before the
 * commit (a direct upload moves its file into place there, so the file and the
 * `uploaded` status appear together). It must be safe to call again: a
 * transaction retried after a deadlock calls it a second time.
 */
export async function commitUploadedSource(
  db: HovodDb,
  input: { orgId: string; assetId: string; sourceKey: string; bytes: number; cloud: boolean },
  opts: { publish?: () => Promise<void> } = {},
): Promise<SourceCommit> {
  const bytes = Math.max(0, Math.round(input.bytes));
  return withDeadlockRetry(() => db.transaction(async (tx): Promise<SourceCommit> => {
    const refusal = input.cloud ? await storageRefusal(tx, input.orgId, input.assetId, bytes) : null;
    const [asset] = await tx
      .select({ status: assets.status, sourceKey: assets.sourceKey })
      .from(assets)
      .where(and(eq(assets.id, input.assetId), eq(assets.orgId, input.orgId)))
      .for('update');
    if (!asset || asset.status !== ASSET_STATUS.CREATED) {
      return { ok: false, reason: 'state', status: asset?.status ?? null, sourceKey: asset?.sourceKey ?? null };
    }
    if (refusal) return { ok: false, reason: 'storage', message: refusal };
    await tx.update(assets)
      .set({ status: ASSET_STATUS.UPLOADED, sourceKey: input.sourceKey, storageBytes: bytes, errorMessage: null })
      .where(eq(assets.id, input.assetId));
    if (opts.publish) await opts.publish();
    return { ok: true };
  }));
}
