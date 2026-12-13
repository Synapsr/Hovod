import { and, eq, ne, sql } from 'drizzle-orm';
import {
  assets,
  usageMonthly,
  ASSET_STATUS,
  usageMonthKey,
  storageLimitBytes,
  quotaReached,
  quotaMessage,
  trialQuotaMessage,
  storageLimitMessage,
  reserveStorage,
  TRIAL_LIMIT_HINT,
  type PlanLimits,
} from '@hovod/db';
import { db } from '../db.js';
import { isCloud } from '../env.js';
import { LimitError, type Entitlement } from './entitlements.js';

/**
 * Usage counters of an organization.
 *
 * `encodingSec` / `aiSec` come from `usage_monthly` (written by the worker): the
 * current UTC month, or every month while the org is on its free trial (an org
 * only trials before its first paid period, so all of its usage is trial usage).
 * `storageBytes` is the live sum of `assets.storage_bytes`.
 */
export interface OrgUsage {
  month: string;
  /** What `encodingSec` / `aiSec` cover. */
  period: 'month' | 'trial';
  encodingSec: number;
  aiSec: number;
  storageBytes: number;
}

/** Shape exposed by `/v1/auth/me` and the org endpoints. */
export interface UsageSummary {
  /** `trial`: the minutes count since the free trial started; `month`: the current UTC month. */
  period: 'month' | 'trial';
  encodingMinutes: number;
  aiMinutes: number;
  storageBytes: number;
}

export async function getOrgUsage(orgId: string, now: Date = new Date(), opts: { trial?: boolean } = {}): Promise<OrgUsage> {
  const month = usageMonthKey(now);
  const trial = opts.trial === true;

  const [[monthly], [storage]] = await Promise.all([
    db
      .select({
        encodingSec: sql<string | number | null>`COALESCE(SUM(${usageMonthly.encodingSec}), 0)`,
        aiSec: sql<string | number | null>`COALESCE(SUM(${usageMonthly.aiSec}), 0)`,
      })
      .from(usageMonthly)
      .where(trial
        ? eq(usageMonthly.orgId, orgId)
        : and(eq(usageMonthly.orgId, orgId), eq(usageMonthly.month, month))),
    db
      .select({ total: sql<string | number | null>`COALESCE(SUM(${assets.storageBytes}), 0)` })
      .from(assets)
      .where(and(eq(assets.orgId, orgId), ne(assets.status, ASSET_STATUS.DELETED))),
  ]);

  return {
    month,
    period: trial ? 'trial' : 'month',
    encodingSec: Number(monthly?.encodingSec ?? 0),
    aiSec: Number(monthly?.aiSec ?? 0),
    storageBytes: Number(storage?.total ?? 0),
  };
}

export function summarizeUsage(usage: OrgUsage): UsageSummary {
  return {
    period: usage.period,
    encodingMinutes: Math.round((usage.encodingSec / 60) * 10) / 10,
    aiMinutes: Math.round((usage.aiSec / 60) * 10) / 10,
    storageBytes: usage.storageBytes,
  };
}

/** Usage of an org as `/me` and the org endpoints show it (trial-wide while trialing). */
export async function getUsageSummary(orgId: string, entitlement?: Pick<Entitlement, 'trial'>): Promise<UsageSummary> {
  return summarizeUsage(await getOrgUsage(orgId, new Date(), { trial: !!entitlement?.trial }));
}

/** 402 text for a count limit (API keys, members), worded for the trial when it applies. */
export function countLimitMessage(
  what: 'api_keys' | 'members',
  entitlement: Pick<Entitlement, 'plan' | 'trial'>,
  limit: number,
): string {
  if (entitlement.trial) {
    return what === 'api_keys'
      ? `Free-trial API key limit reached (${limit} keys). ${TRIAL_LIMIT_HINT}`
      : `Free-trial member limit reached (${limit}, pending invitations included). ${TRIAL_LIMIT_HINT}`;
  }
  return what === 'api_keys'
    ? `API key limit reached (${limit} keys on the ${entitlement.plan} plan). Revoke one or upgrade.`
    : `Member limit reached (${limit} on the ${entitlement.plan} plan). Remove a member, revoke an invitation or upgrade.`;
}

/* ─── Limit checks (cloud only; the worker re-checks with the real duration) ─── */

export function storageLimitReached(usage: Pick<OrgUsage, 'storageBytes'>, limits: PlanLimits): boolean {
  return usage.storageBytes >= storageLimitBytes(limits.storageGb);
}

export function encodingLimitReached(usage: Pick<OrgUsage, 'encodingSec'>, limits: PlanLimits): boolean {
  return quotaReached(usage.encodingSec, limits.encodingMinutes);
}

/**
 * Refuse to start new work when the org is at its storage or monthly encoding
 * ceiling. Cheap pre-check used by `POST /v1/assets` and `/process` — the worker
 * remains authoritative once the duration is known.
 */
export async function assertCanStartEncoding(orgId: string, entitlement: Entitlement): Promise<void> {
  if (!isCloud || !entitlement.limits) return;
  const limits = entitlement.limits;
  const trial = !!entitlement.trial;
  const usage = await getOrgUsage(orgId, new Date(), { trial });

  if (storageLimitReached(usage, limits)) {
    throw new LimitError('storage_limit', storageLimitMessage(limits.storageGb, trial));
  }
  if (encodingLimitReached(usage, limits)) {
    throw new LimitError(
      'encoding_limit',
      trial ? trialQuotaMessage('encoding', limits.encodingMinutes) : quotaMessage('encoding', limits.encodingMinutes),
    );
  }
}

/** Refuse to open an upload when the org has no storage left (cloud only). */
export async function assertStorageHeadroom(orgId: string, entitlement: Entitlement): Promise<void> {
  if (!isCloud || !entitlement.limits) return;
  const usage = await getOrgUsage(orgId, new Date(), { trial: !!entitlement.trial });
  if (storageLimitReached(usage, entitlement.limits)) {
    throw new LimitError('storage_limit', storageLimitMessage(entitlement.limits.storageGb, !!entitlement.trial));
  }
}

/**
 * Account an uploaded source as soon as it lands: `assets.storage_bytes` takes
 * its real size under the org's storage lock, so an unprocessed upload counts
 * against the plan and two uploads cannot both take the last bytes. Throws a
 * 402 `storage_limit` (the caller deletes the object) when it does not fit.
 * Self-host only records the size.
 */
export async function accountUploadedSource(orgId: string, assetId: string, bytes: number): Promise<void> {
  const outcome = await reserveStorage(db, { orgId, assetId, bytes });
  if (!outcome.ok && isCloud) throw new LimitError('storage_limit', outcome.message);
}
