import { eq } from 'drizzle-orm';
import { z } from 'zod/v3';
import { APP_LOCALES, users, type AppLocale, type createDb } from '@hovod/db';

type Database = ReturnType<typeof createDb>['db'];

/** An interface language the dashboard ships (see `APP_LOCALES`). */
export const appLocaleSchema = z.enum(APP_LOCALES);

/** A display name: trimmed, never empty, as long as `users.name` allows. */
export const displayNameSchema = z.string().trim().min(1).max(255);

/**
 * `PATCH /v1/auth/me`: the display name and/or the interface language, at least
 * one of them. `locale: null` clears the language (the browser's applies again).
 */
export const updateMeBody = z.object({
  name: displayNameSchema.optional(),
  locale: appLocaleSchema.nullable().optional(),
}).strict().refine((body) => body.name !== undefined || body.locale !== undefined, {
  message: 'Nothing to update',
});

export type UpdateMe = z.infer<typeof updateMeBody>;

/** A stored value the API no longer supports reads as "not chosen". */
export function publicLocale(value: string | null | undefined): AppLocale | null {
  const parsed = appLocaleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Saves the user's interface language and returns the stored value (null when the user does not exist). */
export async function setUserLocale(database: Database, userId: string, locale: AppLocale | null): Promise<{ found: boolean; locale: AppLocale | null }> {
  const saved = await updateUserProfile(database, userId, { locale });
  return { found: saved.found, locale: saved.locale };
}

/**
 * Saves the fields present in `patch` (name, language) and returns what is
 * stored afterwards; `found` is false when the user does not exist.
 */
export async function updateUserProfile(
  database: Database,
  userId: string,
  patch: UpdateMe,
): Promise<{ found: boolean; name: string | null; locale: AppLocale | null }> {
  const updates: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) updates.name = patch.name;
  if (patch.locale !== undefined) updates.locale = patch.locale;
  if (Object.keys(updates).length > 0) {
    await database.update(users).set(updates).where(eq(users.id, userId));
  }
  const [row] = await database.select({ name: users.name, locale: users.locale }).from(users).where(eq(users.id, userId)).limit(1);
  return { found: !!row, name: row?.name ?? null, locale: publicLocale(row?.locale) };
}
