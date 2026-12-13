import type { Rendition } from '../../lib/types.js';

/** Renditions from the tallest to the shortest. */
export function sortedRenditions(renditions: readonly Rendition[] | undefined): Rendition[] {
  return [...(renditions ?? [])].sort((a, b) => b.height - a.height);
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

/** `{count}` replaced in the singular or plural form the locale's rules pick. */
export function plural(locale: string, count: number, forms: { one: string; other: string }, formatted?: string): string {
  const rule = new Intl.PluralRules(locale).select(count);
  return (rule === 'one' ? forms.one : forms.other).replace('{count}', formatted ?? new Intl.NumberFormat(locale).format(count));
}

/* ─── Processing steps ───────────────────────────────────── */

/** Worker steps in the order they run (`jobs.current_step`). */
export const STEP_ORDER = [
  'downloading',
  'probing',
  'transcoding_360p',
  'transcoding_480p',
  'transcoding_720p',
  'transcoding_1080p',
  'transcoding_1440p',
  'transcoding_2160p',
  'transcoding_4320p',
  'thumbnails',
  'uploading',
  'ai_processing',
  'finalizing',
] as const;

export type StepKey = (typeof STEP_ORDER)[number];

export type StepState = 'done' | 'active' | 'pending';

export interface LadderStep {
  key: StepKey;
  state: StepState;
}

const isRung = (key: string) => key.startsWith('transcoding_');

/**
 * The checklist shown while a video is processed. Rungs are listed up to the
 * highest one reached so far plus the next one, so a 720p source never shows a
 * 4320p row; already finished renditions count as reached too. A step the
 * worker reports that this list does not know is ignored (the list stays
 * stable instead of jumping back).
 */
export function processingLadder(currentStep: string | null | undefined, finishedQualities: readonly string[] = []): LadderStep[] {
  const activeIdx = currentStep ? STEP_ORDER.indexOf(currentStep as StepKey) : -1;
  let highestRung = -1;
  STEP_ORDER.forEach((key, i) => {
    if (!isRung(key)) return;
    if ((activeIdx >= 0 && i <= activeIdx) || finishedQualities.includes(key.slice('transcoding_'.length))) highestRung = i;
  });
  // Before the first rung is known, show the smallest one as the next expected step.
  const lastShownRung = highestRung === -1 ? STEP_ORDER.indexOf('transcoding_360p') : highestRung + (activeIdx > highestRung ? 0 : 1);
  return STEP_ORDER
    .map((key, i) => ({ key, i }))
    .filter(({ key, i }) => !isRung(key) || i <= lastShownRung)
    .map(({ key, i }) => ({
      key,
      state: activeIdx < 0 ? 'pending' : i < activeIdx ? 'done' : i === activeIdx ? 'active' : 'pending',
    }));
}
