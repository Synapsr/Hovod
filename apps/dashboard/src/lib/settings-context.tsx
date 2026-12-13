import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { api } from './api.js';
import type { PlatformSettings } from './types.js';
import { applyAccentColor, DEFAULT_ORG_ACCENT } from './accent.js';

const DEFAULT_SETTINGS: PlatformSettings = {
  primaryColor: DEFAULT_ORG_ACCENT,
  theme: 'dark',
  logoUrl: null,
  aiAutoTranscribe: true,
  aiAutoChapter: true,
};

interface SettingsContextValue {
  settings: PlatformSettings;
  loading: boolean;
  refetch: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  loading: true,
  refetch: async () => {},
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
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(enabled);

  const refetch = useCallback(async () => {
    try {
      const data = await api<PlatformSettings>('/v1/settings');
      setSettings(data);
      applyAccentColor(data.primaryColor);
    } catch {
      applyAccentColor(DEFAULT_SETTINGS.primaryColor);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) refetch();
  }, [enabled, refetch]);

  return (
    <SettingsContext.Provider value={{ settings, loading, refetch }}>
      {children}
    </SettingsContext.Provider>
  );
}
