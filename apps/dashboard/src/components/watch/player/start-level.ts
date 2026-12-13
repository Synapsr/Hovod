/**
 * The first quality a video starts at. hls.js on its own first downloads a
 * segment of the lowest rendition to measure the connection, so every video
 * opened at 360p for its first seconds. Instead the player starts from a
 * bandwidth estimate (this browser's last measured one, else a broadband
 * guess the browser's network hint can raise, or lower on a slow connection),
 * capped to the player's size. When the browser reports a slow connection right
 * now, that report also caps an earlier, faster measurement.
 */

const STORAGE_KEY = 'hovod-bandwidth';
/** Without any measurement: enough for 720p on Hovod's ladder, never more than the player shows. */
export const DEFAULT_ESTIMATE_BPS = 4_000_000;
const MIN_ESTIMATE_BPS = 500_000;
const MAX_ESTIMATE_BPS = 50_000_000;
/** A measurement older than this says little about the current connection. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface EstimateInputs {
  /** `{ bps, at }` saved after an earlier playback, if any. */
  saved?: string | null;
  /** `navigator.connection.downlink`, in Mbit/s (Chromium only, capped at 10 by the spec). */
  downlinkMbps?: number;
  /** `navigator.connection.effectiveType`: `slow-2g`, `2g`, `3g` or `4g`. */
  effectiveType?: string;
  /** `navigator.connection.saveData`. */
  saveData?: boolean;
  now?: number;
}

const clamp = (bps: number) => Math.min(MAX_ESTIMATE_BPS, Math.max(MIN_ESTIMATE_BPS, Math.round(bps)));

/** Without a downlink value, what each slow connection type is assumed to carry. */
const SLOW_TYPE_FALLBACK_BPS: Record<string, number> = {
  'slow-2g': MIN_ESTIMATE_BPS,
  '2g': MIN_ESTIMATE_BPS,
  '3g': 1_500_000,
};

/** A usable part of the browser's downlink hint, in bit/s. */
const fromHint = (downlinkMbps: number) => downlinkMbps * 1_000_000 * 0.8;

const hasDownlink = (downlinkMbps: number | undefined): downlinkMbps is number =>
  typeof downlinkMbps === 'number' && downlinkMbps > 0;

/**
 * The most a connection the browser explicitly reports as slow can be assumed
 * to carry, or `undefined` when it does not report one.
 */
function slowConnectionCap(downlinkMbps: number | undefined, effectiveType: string | undefined): number | undefined {
  if (!effectiveType || !(effectiveType in SLOW_TYPE_FALLBACK_BPS)) return undefined;
  return hasDownlink(downlinkMbps)
    ? Math.min(fromHint(downlinkMbps), DEFAULT_ESTIMATE_BPS)
    : SLOW_TYPE_FALLBACK_BPS[effectiveType];
}

/** The saved measurement, if it is valid and recent enough. */
function savedEstimate(saved: string | null | undefined, now: number): number | undefined {
  if (!saved) return undefined;
  try {
    const parsed = JSON.parse(saved) as { bps?: unknown; at?: unknown };
    if (
      typeof parsed.bps === 'number' && Number.isFinite(parsed.bps) && parsed.bps > 0 &&
      typeof parsed.at === 'number' && now - parsed.at < MAX_AGE_MS
    ) {
      return parsed.bps;
    }
  } catch {
    /* corrupt entry: ignore */
  }
  return undefined;
}

/** The bandwidth (bit/s) hls.js should assume before its first measurement. */
export function initialEstimate({ saved, downlinkMbps, effectiveType, saveData, now = Date.now() }: EstimateInputs): number {
  if (saveData) return MIN_ESTIMATE_BPS;
  // A measurement from an earlier, faster network must not outweigh a slow one reported now.
  const slowCap = slowConnectionCap(downlinkMbps, effectiveType);
  const measured = savedEstimate(saved, now);
  if (measured !== undefined) return clamp(slowCap === undefined ? measured : Math.min(measured, slowCap));
  if (slowCap !== undefined) return clamp(slowCap);
  if (!hasDownlink(downlinkMbps)) return DEFAULT_ESTIMATE_BPS;
  // The hint is rounded, capped at 10 Mbit/s and often low before any traffic (a fresh
  // browser reports ~1.5 on a fast line): on a fast connection type it only raises the guess.
  return clamp(Math.max(fromHint(downlinkMbps), DEFAULT_ESTIMATE_BPS));
}

interface NetworkInformationLike {
  downlink?: number;
  effectiveType?: string;
  saveData?: boolean;
}

/** Reads the browser's inputs and returns the hls.js options for the first level. */
export function startLevelConfig() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  const estimate = initialEstimate({
    saved,
    downlinkMbps: connection?.downlink,
    effectiveType: connection?.effectiveType,
    saveData: connection?.saveData,
  });
  return {
    // Pick the first level from the estimate instead of a test download at the lowest one.
    testBandwidth: false,
    abrEwmaDefaultEstimate: estimate,
    abrEwmaDefaultEstimateMax: MAX_ESTIMATE_BPS,
    // Never fetch more pixels than the player can show (device pixel ratio included).
    capLevelToPlayerSize: true,
  };
}

/** Keep the latest measurement for the next video this browser opens. */
export function rememberBandwidth(bps: number, now = Date.now()): void {
  if (!Number.isFinite(bps) || bps <= 0) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ bps: Math.round(bps), at: now }));
  } catch {
    /* storage blocked */
  }
}
