import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify';
import { and, eq, isNull, type SQL } from 'drizzle-orm';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { settings, ID_LENGTH, DEFAULT_SETTINGS } from '@hovod/db';
import { db } from '../db.js';
import { env } from '../env.js';
import { s3Client } from '../s3.js';
import { BODY_LIMITS, useRawBufferParser } from '../services/body-limit.js';
import { inspectImage } from '../services/image-sniff.js';
import { AppError } from '../middleware/error-handler.js';
import { UNCERTAIN_WRITE_DELAY_MS, deleteLogoObject, logoPrefix, queueLogoCleanup, runLogoCleanup } from '../services/logo-cleanup.js';

/* ─── Helpers ────────────────────────────────────────────── */

function orgCondition(orgId: string | null | undefined): SQL {
  return orgId ? eq(settings.orgId, orgId) : isNull(settings.orgId);
}

function formatRow(row: typeof settings.$inferSelect) {
  return {
    primaryColor: row.primaryColor,
    theme: row.theme,
    logoUrl: row.logoKey ? `${env.S3_PUBLIC_BASE_URL}/${row.logoKey}` : null,
    aiAutoTranscribe: row.aiAutoTranscribe === 'true',
    aiAutoChapter: row.aiAutoChapter === 'true',
  };
}

async function ensureSettingsRow(orgId: string | null | undefined) {
  const condition = orgCondition(orgId);
  const [existing] = await db.select().from(settings).where(condition).limit(1);
  if (existing) return existing;

  const id = nanoid(ID_LENGTH.SETTINGS);
  await db.insert(settings).values({
    id,
    orgId: orgId ?? null,
    primaryColor: DEFAULT_SETTINGS.PRIMARY_COLOR,
    theme: DEFAULT_SETTINGS.THEME,
    aiAutoTranscribe: String(DEFAULT_SETTINGS.AI_AUTO_TRANSCRIBE),
    aiAutoChapter: String(DEFAULT_SETTINGS.AI_AUTO_CHAPTER),
  });
  const [row] = await db.select().from(settings).where(condition).limit(1);
  return row!;
}

/* ─── Validation ─────────────────────────────────────────── */

const updateBody = z.object({
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a valid hex color').optional(),
  theme: z.enum(['light', 'dark']).optional(),
  aiAutoTranscribe: z.boolean().optional(),
  aiAutoChapter: z.boolean().optional(),
});

/* ─── Routes ─────────────────────────────────────────────── */

export async function settingsRoutes(app: FastifyInstance) {

  /* ── Public endpoint (no auth) for embed/watch pages ────── */
  app.get('/v1/settings/public', async () => {
    const [row] = await db.select().from(settings).where(isNull(settings.orgId)).limit(1);
    return {
      data: {
        primaryColor: row?.primaryColor ?? DEFAULT_SETTINGS.PRIMARY_COLOR,
        theme: row?.theme ?? DEFAULT_SETTINGS.THEME,
        logoUrl: row?.logoKey ? `${env.S3_PUBLIC_BASE_URL}/${row.logoKey}` : null,
      },
    };
  });

  /* ── GET settings ──────────────────────────────────────── */
  app.get('/v1/settings', async (request: FastifyRequest) => {
    const row = await ensureSettingsRow(request.orgId);
    return { data: formatRow(row) };
  });

  /* ── PATCH settings ────────────────────────────────────── */
  app.patch('/v1/settings', async (request: FastifyRequest) => {
    const body = updateBody.parse(request.body);
    const row = await ensureSettingsRow(request.orgId);

    const updates: Record<string, string> = {};
    if (body.primaryColor !== undefined) updates.primaryColor = body.primaryColor;
    if (body.theme !== undefined) updates.theme = body.theme;
    if (body.aiAutoTranscribe !== undefined) updates.aiAutoTranscribe = String(body.aiAutoTranscribe);
    if (body.aiAutoChapter !== undefined) updates.aiAutoChapter = String(body.aiAutoChapter);

    if (Object.keys(updates).length > 0) {
      await db.update(settings).set(updates).where(eq(settings.id, row.id));
    }

    const [updated] = await db.select().from(settings).where(eq(settings.id, row.id)).limit(1);
    return { data: formatRow(updated!) };
  });

  /* ── PUT logo upload (binary) ──────────────────────────── */
  app.register(async function logoUpload(scope) {
    useRawBufferParser(scope);

    scope.put<{ Body: Buffer }>('/v1/settings/logo', {
      bodyLimit: BODY_LIMITS.LOGO,
    }, async (request) => {
      // Type and dimensions come from the file itself (PNG, JPEG or WebP only —
      // SVG is refused because it can carry scripts once served publicly)
      const image = inspectImage(request.body);
      const row = await ensureSettingsRow(request.orgId);
      // A new key for every upload: a replacement never overwrites the object
      // another request is publishing or about to delete (and busts caches).
      const logoKey = `${logoPrefix(row.id)}logo-${nanoid(8)}.${image.ext}`;

      await s3Client.send(new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: logoKey,
        Body: request.body,
        ContentType: image.mime,
        ACL: 'public-read',
      }));

      const previousKey = await publishLogoKey(row, logoKey, request.log);
      if (previousKey === LOST_RACE) {
        await discardLogoObject(logoKey, request.log);
        throw new AppError(409, 'The logo was changed concurrently — please retry');
      }
      // Only the request that displaced a key deletes it, once nothing points to it
      if (previousKey) await discardLogoObject(previousKey, request.log);
      await runLogoCleanup(request.log, logoPrefix(row.id));

      return {
        data: { logoUrl: `${env.S3_PUBLIC_BASE_URL}/${logoKey}` },
      };
    });
  });

  /* ── DELETE logo ───────────────────────────────────────── */
  // `deleted`: this request removed the logo from the settings.
  // `cleanupPending`: a previous logo object of these settings could not be
  // deleted from storage yet; it is retried automatically and on every DELETE.
  app.delete('/v1/settings/logo', async (request: FastifyRequest) => {
    const condition = orgCondition(request.orgId);
    const [row] = await db.select().from(settings).where(condition).limit(1);
    if (!row) return { data: { deleted: false, cleanupPending: false } };

    let deleted = false;
    let removed = true;
    if (row.logoKey) {
      const previousKey = await publishLogoKey(row, null, request.log);
      if (previousKey === LOST_RACE) {
        throw new AppError(409, 'The logo was changed concurrently — please retry');
      }
      if (previousKey) {
        deleted = true;
        removed = await discardLogoObject(previousKey, request.log);
      }
    }
    const waiting = await runLogoCleanup(request.log, logoPrefix(row.id));
    return { data: { deleted, cleanupPending: waiting ? waiting.length > 0 : !removed } };
  });
}

/* ─── Logo replacement ───────────────────────────────────── */

const LOST_RACE = Symbol('lost-race');
const MAX_LOGO_SWAP_ATTEMPTS = 5;

/** A settings write failed; `uncertain` is set when it may still have been applied. */
class LogoWriteError extends Error {
  constructor(readonly original: unknown, readonly uncertain: { displaced: string | null } | null) {
    super((original as Error)?.message ?? 'logo write failed');
  }
}

/**
 * MySQL reports a rejected statement with its SQLSTATE over a live connection:
 * nothing was applied. A lost connection or a timeout says nothing about it.
 */
function outcomeUnknown(err: unknown): boolean {
  const e = err as { sqlState?: unknown; fatal?: unknown } | null;
  return !(typeof e?.sqlState === 'string' && e.fatal !== true);
}

/**
 * Point the settings row at `nextKey`, but only while it still holds the key
 * last observed: a concurrent replacement in between is re-read and the swap
 * retried, so the key returned is exactly the one this call displaced (and
 * therefore the only object this call may delete).
 */
async function swapLogoKey(row: typeof settings.$inferSelect, nextKey: string | null): Promise<string | null | typeof LOST_RACE> {
  let observed = row.logoKey;
  for (let attempt = 0; attempt < MAX_LOGO_SWAP_ATTEMPTS; attempt++) {
    if (observed === nextKey) return null; // already in the requested state: nothing displaced
    let result;
    try {
      [result] = await db.update(settings)
        .set({ logoKey: nextKey })
        .where(and(eq(settings.id, row.id), observed === null ? isNull(settings.logoKey) : eq(settings.logoKey, observed)));
    } catch (err) {
      throw new LogoWriteError(err, outcomeUnknown(err) ? { displaced: observed } : null);
    }
    if (result.affectedRows > 0) return observed;
    let current;
    try {
      [current] = await db.select({ logoKey: settings.logoKey }).from(settings).where(eq(settings.id, row.id)).limit(1);
    } catch (err) {
      throw new LogoWriteError(err, null); // every write so far matched no row
    }
    if (!current) return LOST_RACE;
    observed = current.logoKey;
  }
  return LOST_RACE;
}

/**
 * `swapLogoKey`, plus the cleanup of a failed write. A write that was certainly
 * not applied deletes the new object (it was never referenced). A write whose
 * outcome is unknown is settled by reading the reference back: when it shows the
 * new key the swap is complete; otherwise, or when the database cannot be read,
 * both the new and the displaced keys go to the cleanup queue, which deletes
 * whichever ends up unreferenced once a late commit had time to land.
 */
async function publishLogoKey(row: typeof settings.$inferSelect, nextKey: string | null, log: FastifyBaseLogger): Promise<string | null | typeof LOST_RACE> {
  try {
    return await swapLogoKey(row, nextKey);
  } catch (err) {
    if (!(err instanceof LogoWriteError)) throw err;
    if (!err.uncertain) {
      if (nextKey) await discardLogoObject(nextKey, log);
      throw err.original;
    }
    const { displaced } = err.uncertain;
    let current: string | null | undefined;
    try {
      const [read] = await db.select({ logoKey: settings.logoKey }).from(settings).where(eq(settings.id, row.id)).limit(1);
      current = read ? read.logoKey : undefined;
    } catch {
      current = undefined;
    }
    if (current !== undefined && current === nextKey) return displaced;
    const candidates = [nextKey, displaced].filter((key): key is string => key !== null);
    await queueLogoCleanup(candidates, log, UNCERTAIN_WRITE_DELAY_MS);
    throw err.original;
  }
}

/** Delete an object no settings row references; on failure, queue it for a retry. */
async function discardLogoObject(key: string, log: FastifyBaseLogger): Promise<boolean> {
  if (await deleteLogoObject(key, log)) return true;
  await queueLogoCleanup([key], log);
  return false;
}
