/**
 * Transcoding progress as the library shows it, derived only from what the API
 * reports: the job's current step and the renditions already written (the
 * worker inserts one row as each rung of the ladder finishes).
 *
 * The ladder's length is only known to the worker (it stops at the source's
 * short side), so the estimate assumes a ladder up to 1080p, or up to the
 * highest rung seen so far, and weights each rung by its pixel count. A rung in
 * progress counts as not done: the figure is a lower bound, and the library
 * never lets it go backwards (see `ratchetPercent`).
 */

export const LADDER = ['360p', '480p', '720p', '1080p', '1440p', '2160p', '4320p'] as const;
export type Rung = (typeof LADDER)[number];

const PIXELS: Record<Rung, number> = {
  '360p': 640 * 360,
  '480p': 854 * 480,
  '720p': 1280 * 720,
  '1080p': 1920 * 1080,
  '1440p': 2560 * 1440,
  '2160p': 3840 * 2160,
  '4320p': 7680 * 4320,
};

/** The rung most sources stop at; a higher one extends the assumption once seen. */
const ASSUMED_TOP: Rung = '1080p';

/** Share of the whole job reached when each step starts (percent). */
const STEP_START = {
  downloading: 1,
  probing: 5,
  transcodingFrom: 8,
  transcodingTo: 86,
  thumbnails: 88,
  uploading: 93,
  finalizing: 98,
} as const;

export function isRung(value: string): value is Rung {
  return (LADDER as readonly string[]).includes(value);
}

export interface ProgressInput {
  status: string;
  /** `downloading`, `probing`, `transcoding_720p`, `thumbnails`, `uploading`, … */
  currentStep?: string | null;
  /** Qualities already written (`720p`, …), in any order. */
  renditions?: readonly string[];
}

export type ProgressPhase = 'waiting' | 'downloading' | 'probing' | 'transcoding' | 'thumbnails' | 'uploading' | 'finalizing' | 'done';

export interface ProgressEstimate {
  /** 0–100, or null when nothing has started yet. */
  percent: number | null;
  phase: ProgressPhase;
  /** Rungs finished, lowest first. */
  done: Rung[];
  /** Rung being encoded right now. */
  current: Rung | null;
}

export function estimateProgress({ status, currentStep, renditions = [] }: ProgressInput): ProgressEstimate {
  const done = LADDER.filter((r) => renditions.includes(r));
  if (status === 'ready') return { percent: 100, phase: 'done', done, current: null };
  if (status !== 'processing') return { percent: null, phase: 'waiting', done, current: null };

  const step = currentStep ?? '';
  if (step.startsWith('transcoding_')) {
    const rung = step.slice('transcoding_'.length);
    const current = isRung(rung) ? rung : null;
    const highestSeen = Math.max(
      LADDER.indexOf(ASSUMED_TOP),
      current ? LADDER.indexOf(current) : -1,
      ...done.map((r) => LADDER.indexOf(r)),
    );
    const assumed = LADDER.slice(0, highestSeen + 1);
    const total = assumed.reduce((sum, r) => sum + PIXELS[r], 0);
    const finished = done.reduce((sum, r) => sum + PIXELS[r], 0);
    const span = STEP_START.transcodingTo - STEP_START.transcodingFrom;
    return {
      percent: STEP_START.transcodingFrom + span * Math.min(1, finished / total),
      phase: 'transcoding',
      done,
      current: current && !done.includes(current) ? current : null,
    };
  }
  switch (step) {
    case 'downloading':
      return { percent: STEP_START.downloading, phase: 'downloading', done, current: null };
    case 'probing':
      return { percent: STEP_START.probing, phase: 'probing', done, current: null };
    case 'thumbnails':
      return { percent: STEP_START.thumbnails, phase: 'thumbnails', done, current: null };
    case 'uploading':
      return { percent: STEP_START.uploading, phase: 'uploading', done, current: null };
    case 'ai_processing':
    case 'finalizing':
      return { percent: STEP_START.finalizing, phase: 'finalizing', done, current: null };
    default:
      // Processing, but the job has not reported a step yet.
      return { percent: 0, phase: 'waiting', done, current: null };
  }
}

/* ─── A percentage that only moves forward ─────────────────────────────── */

const highest = new Map<string, number>();

/**
 * The highest percentage shown so far for this asset's current run. A fresh
 * estimate that is lower (a higher rung appeared and widened the ladder) keeps
 * the previous figure. Anything but `processing` ends the run, so a retry
 * starts again from its own first step.
 */
export function ratchetPercent(assetId: string, status: string, percent: number | null, store: Map<string, number> = highest): number | null {
  if (status !== 'processing') {
    store.delete(assetId);
    return percent;
  }
  if (percent === null) return store.get(assetId) ?? null;
  const shown = Math.max(percent, store.get(assetId) ?? 0);
  store.set(assetId, shown);
  return shown;
}

/* ─── Failed jobs ──────────────────────────────────────────────────────── */

/**
 * Failures that would happen again with the same source: the file itself is
 * unusable, too big, or its URL is refused. Anything else (a crash, a timeout,
 * a storage hiccup, a worker restart) is worth another run.
 */
const NOT_REUSABLE = [
  /no video stream/i,
  /could not be decoded/i,
  /invalid data found/i,
  /source file (is )?(too large|exceeds)/i,
  /exceeds (the )?size limit/i,
  /file is empty/i,
  /no source available/i,
  /redirect/i,
  /without a Location header/i,
  // The address answered that the file is not there or not for us; 5xx and 429 are worth a retry.
  /source URL: (400|401|403|404|405|410|451)\b/i,
  /not allowed|blocked|private address|non-public/i,
];

export interface RetryInput {
  status: string;
  sourceType?: string | null;
  sourceKey?: string | null;
  sourceUrl?: string | null;
  errorMessage?: string | null;
}

/** Whether "Retry" can run the job again from the original upload or URL. */
export function canRetryFromSource(asset: RetryInput): boolean {
  if (asset.status !== 'error') return false;
  const hasSource = asset.sourceType === 'url' ? !!asset.sourceUrl : !!asset.sourceKey;
  if (!hasSource) return false;
  const message = asset.errorMessage ?? '';
  return !NOT_REUSABLE.some((re) => re.test(message));
}
