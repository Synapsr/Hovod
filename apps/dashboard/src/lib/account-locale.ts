import { useCallback, useEffect, useRef } from 'react';
import { api } from './api.js';
import { isLocale, LOCALE_INFO, useT, type Locale } from './i18n/index.js';
import { chooseLocale, createAccountLocaleQueue, type AccountLocaleTarget, type LocaleChangeResult } from './i18n/switcher.js';
import { useToast } from '../components/ui/Toast.js';

/** Saves the interface language on the signed-in account (`PATCH /v1/auth/me`). */
export function saveAccountLocale(locale: Locale): Promise<{ user: { id: string; locale: string | null } }> {
  return api('/v1/auth/me', { method: 'PATCH', body: JSON.stringify({ locale }) });
}

/* Shared by every picker and kept for the page's lifetime, so closing a dialog never drops a write. */
const accountQueue = createAccountLocaleQueue();

export type { AccountLocaleTarget };

/**
 * Switches the interface language from a picker. The choice is remembered in
 * this browser, and saved on `account` when given, only once it is on screen;
 * a failed load keeps the current language and offers a retry.
 */
export function useLanguageChoice() {
  const { t, setLocale } = useT();
  const { toast } = useToast();
  // The toast is worded in the language on screen when the failure is known.
  const current = useRef(t);
  current.current = t;

  return useCallback((locale: Locale, account?: AccountLocaleTarget): Promise<LocaleChangeResult> => chooseLocale(locale, {
    setLocale,
    queue: accountQueue,
    save: saveAccountLocale,
    onFailed: (failed, retry) => {
      const messages = current.current;
      toast({
        tone: 'danger',
        title: messages.language.loadFailed.replace('{language}', LOCALE_INFO[failed].native),
        action: { label: messages.common.retry, onClick: retry },
      });
    },
    // The language still applies in this browser; the account keeps its previous one.
    onSaveFailed: (error) => {
      console.warn('[i18n] Could not save the language on the account', error);
      const messages = current.current;
      toast({ tone: 'danger', title: messages.language.saveFailed, description: messages.language.saveFailedDesc });
    },
  }, account), [setLocale, toast]);
}

/* Applied once per page load and account: a later choice made on this page wins. */
let appliedForUser: string | null = null;

/**
 * Switches to the language saved on the account when it differs from this
 * browser's, so a choice made on one device follows the user to the next.
 */
export function useAccountLocale(user: { id: string; locale?: string | null } | null | undefined) {
  const { locale } = useT();
  const choose = useLanguageChoice();
  const userId = user?.id ?? null;
  const accountLocale = user?.locale ?? null;
  useEffect(() => {
    if (!userId || appliedForUser === userId) return;
    appliedForUser = userId;
    if (isLocale(accountLocale) && accountLocale !== locale) void choose(accountLocale);
    // Only when the account (or its saved language) is first known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, accountLocale]);
}
