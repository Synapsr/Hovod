import type { PlatformSettings } from './types.js';

/**
 * What the dashboard knows about the organization's settings. A failed read
 * keeps the last known values (never the defaults in their place), and the
 * defaults are never presented as real values: `loaded` stays false until the
 * server has answered once.
 */
export interface SettingsState {
  settings: PlatformSettings;
  loading: boolean;
  loaded: boolean;
  error: boolean;
}

export function initialSettingsState(defaults: PlatformSettings, enabled: boolean): SettingsState {
  return { settings: defaults, loading: enabled, loaded: false, error: false };
}

/** The server answered with these values (a read, or a write's response). */
export function settingsLoaded(_prev: SettingsState, settings: PlatformSettings): SettingsState {
  return { settings, loading: false, loaded: true, error: false };
}

/** A read failed: the last known values stay. */
export function settingsLoadFailed(prev: SettingsState): SettingsState {
  return { ...prev, loading: false, error: true };
}
