import type { Rendition } from '../../lib/types.js';

/** Renditions from the tallest to the shortest; at one size, the lightest first. */
export function sortedRenditions(renditions: readonly Rendition[] | undefined): Rendition[] {
  return [...(renditions ?? [])].sort((a, b) => b.height - a.height || a.bitrateKbps - b.bitrateKbps);
}

const CODEC_NAMES: Record<string, string> = { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' };

/** `h264` → "H.264". */
export const codecName = (codec: string): string => CODEC_NAMES[codec] ?? codec;

export interface QualityGroup {
  quality: string;
  width: number;
  height: number;
  /** Names of the codecs this quality exists in, lightest first. */
  codecs: string[];
}

/** One entry per quality, highest first: a video has as many files per quality as it has codecs. */
export function qualityGroups(renditions: readonly Rendition[] | undefined): QualityGroup[] {
  const groups = new Map<string, QualityGroup>();
  for (const r of sortedRenditions(renditions)) {
    const group = groups.get(r.quality);
    if (group) group.codecs.push(codecName(r.codec));
    else groups.set(r.quality, { quality: r.quality, width: r.width, height: r.height, codecs: [codecName(r.codec)] });
  }
  return [...groups.values()];
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * The video's real shape from its largest rendition: `ratio` (width / height)
 * for sizing, `css` (`9/16`, `16/9`…) for an `aspect-ratio` declaration.
 * Null until a rendition exists.
 */
export function videoAspect(renditions: readonly Rendition[] | undefined): { ratio: number; css: string } | null {
  const best = sortedRenditions(renditions).find((r) => r.width > 0 && r.height > 0);
  if (!best) return null;
  const d = gcd(best.width, best.height);
  return { ratio: best.width / best.height, css: `${best.width / d}/${best.height / d}` };
}

/** "1.8 Mbps" / "800 kbps" with the locale's decimal mark. */
export function formatBitrate(kbps: number, locale: string): string {
  if (kbps >= 1000) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(kbps / 1000)} Mbps`;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(kbps)} kbps`;
}

/* ─── Processing steps ───────────────────────────────────── */

/** Worker steps in the order they run (`jobs.current_step`). */
export const STEP_ORDER = [
  'downloading',
  'probing',
  'transcoding',
  'thumbnails',
  'uploading',
] as const;

export type StepKey = (typeof STEP_ORDER)[number];

export type StepState = 'done' | 'active' | 'pending';

export interface ChecklistStep {
  key: StepKey;
  state: StepState;
}

/** The checklist shown while a video is processed. A step this list does not know leaves everything pending. */
export function processingSteps(currentStep: string | null | undefined): ChecklistStep[] {
  const active = currentStep ? STEP_ORDER.indexOf(currentStep as StepKey) : -1;
  return STEP_ORDER.map((key, i) => ({
    key,
    state: active < 0 || i > active ? 'pending' : i === active ? 'active' : 'done',
  }));
}
