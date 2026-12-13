import { createContext, useContext, useEffect, useMemo, useState, useCallback, type ReactNode } from 'react';
import { api } from './api.js';
import type { PlatformSettings } from './types.js';
import { applyAccentColor, DEFAULT_ORG_ACCENT } from './accent.js';
import { initialSettingsState, settingsLoaded, settingsLoadFailed, type SettingsState } from './settings-state.js';

const DEFAULT_SETTINGS: PlatformSettings = {
  primaryColor: DEFAULT_ORG_ACCENT,
  theme: 'dark',
  logoUrl: null,
  aiAutoTranscribe: true,
  aiAutoChapter: true,
};

interface SettingsContextValue {
  /** The last values read from or written to the server (defaults until the first answer). */
  settings: PlatformSettings;
  /** The first read is in flight. */
  loading: boolean;
  /** The values came from the server at least once: until then they are only defaults. */
  loaded: boolean;
  /** The last read failed (the last known values are kept). */
  error: boolean;
  /** Reads them again; resolves true when fresh values arrived. Never throws. */
  refetch: () => Promise<boolean>;
  /** Takes values the server just answered with (a write's response) as the current ones. */
  replace: (next: Partial<PlatformSettings>) => void;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  loading: true,
  loaded: false,
  error: false,
  refetch: async () => false,
  replace: () => {},
});

export function useSettings() {
  return useContext(SettingsContext);
}

/* ─── Accent ─────────────────────────────────────────────── */

// The derivation lives in lib/accent.ts; re-exported for existing callers.
export { applyAccentColor } from './accent.js';

/* ─── Provider ───────────────────────────────────────────── */

interface SettingsProviderProps {
  children: ReactNode;
  /**
   * When false, no /v1/settings request is made (public pages such as /embed and /watch get
   * their org settings from the playback response instead). Defaults to true.
   */
  enabled?: boolean;
}

export function SettingsProvider({ children, enabled = true }: SettingsProviderProps) {
  const [state, setState] = useState<SettingsState>(() => initialSettingsState(DEFAULT_SETTINGS, enabled));

  const refetch = useCallback(async () => {
    try {
      const data = await api<PlatformSettings>('/v1/settings');
      setState((prev) => settingsLoaded(prev, data));
      return true;
    } catch {
      setState(settingsLoadFailed);
      return false;
    }
  }, []);

  const replace = useCallback((next: Partial<PlatformSettings>) => {
    setState((prev) => settingsLoaded(prev, { ...prev.settings, ...next }));
  }, []);

  // The whole app follows the accent of the last known values; defaults until there are some.
  const accent = state.settings.primaryColor;
  useEffect(() => {
    if (enabled) applyAccentColor(accent);
  }, [enabled, accent]);

  useEffect(() => {
    if (enabled) void refetch();
  }, [enabled, refetch]);

  const value = useMemo(() => ({ ...state, refetch, replace }), [state, refetch, replace]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}
