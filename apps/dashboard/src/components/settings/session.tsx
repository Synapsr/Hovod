import { createContext, useContext, useEffect, useState } from 'react';
import { ApiError, SESSION_CHANGED_CODE } from '../../lib/api.js';
import { currentIdentity, sameIdentity, TOKEN_KEY, type SessionIdentity } from '../../lib/auth.js';
import type { Translations } from '../../lib/i18n/index.js';

/**
 * The account and organization the Settings page was loaded for. Every write
 * from the page is bound to it (`api(…, { session })`), so a draft never goes
 * to another organization, even after a switch in another browser tab.
 */
export interface SettingsSession {
  identity: SessionIdentity | null;
  /** The stored session now signs in as another account or organization. */
  changed: boolean;
}

const SettingsSessionContext = createContext<SettingsSession>({ identity: null, changed: false });

export const SettingsSessionProvider = SettingsSessionContext.Provider;

export function useSettingsSession(): SettingsSession {
  return useContext(SettingsSessionContext);
}

/** Captures the session once, then watches for a switch made elsewhere (another tab). */
export function useBoundSession(): SettingsSession {
  const [identity] = useState(currentIdentity);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    const check = () => setChanged(!sameIdentity(identity, currentIdentity()));
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === TOKEN_KEY) check();
    };
    check();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [identity]);

  return { identity, changed };
}

/** A failed write's message for the user: the session case is explained, other errors keep the API's text. */
export function writeErrorMessage(err: unknown, t: Translations): string | undefined {
  if (err instanceof ApiError && err.code === SESSION_CHANGED_CODE) return t.settings.sessionChanged;
  if (err instanceof ApiError && err.status === 403) return t.settings.membersReadOnly;
  return err instanceof Error && err.message ? err.message : undefined;
}
