import { useEffect } from 'react';
import { api } from './api.js';
import { isLocale, useT, type Locale } from './i18n/index.js';

/** Saves the interface language on the signed-in account (`PATCH /v1/auth/me`). */
export function saveAccountLocale(locale: Locale): Promise<{ user: { id: string; locale: string | null } }> {
  return api('/v1/auth/me', { method: 'PATCH', body: JSON.stringify({ locale }) });
}

/* Applied once per page load and account: a later choice made on this page wins. */
let appliedForUser: string | null = null;

/**
 * Switches to the language saved on the account when it differs from this
 * browser's, so a choice made on one device follows the user to the next.
 */
export function useAccountLocale(user: { id: string; locale?: string | null } | null | undefined) {
  const { locale, setLocale } = useT();
  const userId = user?.id ?? null;
  const accountLocale = user?.locale ?? null;
  useEffect(() => {
    if (!userId || appliedForUser === userId) return;
    appliedForUser = userId;
    if (isLocale(accountLocale) && accountLocale !== locale) void setLocale(accountLocale);
    // Only when the account (or its saved language) is first known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, accountLocale]);
}
