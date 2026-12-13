import { eq } from 'drizzle-orm';
import { z } from 'zod/v3';
import { APP_LOCALES, users, type AppLocale, type createDb } from '@hovod/db';

type Database = ReturnType<typeof createDb>['db'];

/** An interface language the dashboard ships (see `APP_LOCALES`). */
export const appLocaleSchema = z.enum(APP_LOCALES);

/** `PATCH /v1/auth/me`: only the language today; `null` clears it (the browser's applies again). */
export const updateMeBody = z.object({
  locale: appLocaleSchema.nullable(),
}).strict();

/** A stored value the API no longer supports reads as "not chosen". */
export function publicLocale(value: string | null | undefined): AppLocale | null {
  const parsed = appLocaleSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Saves the user's interface language and returns the stored value (null when the user does not exist). */
export async function setUserLocale(database: Database, userId: string, locale: AppLocale | null): Promise<{ found: boolean; locale: AppLocale | null }> {
  await database.update(users).set({ locale }).where(eq(users.id, userId));
  const [row] = await database.select({ locale: users.locale }).from(users).where(eq(users.id, userId)).limit(1);
  return { found: !!row, locale: publicLocale(row?.locale) };
}
