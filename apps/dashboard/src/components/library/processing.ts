/**
 * Transcoding progress as the library shows it: the job's current step and the
 * percentage its worker reports. The library never lets the figure go
 * backwards (see `ratchetPercent`).
 */

export interface ProgressInput {
  status: string;
  /** `downloading`, `probing`, `transcoding`, `thumbnails`, `uploading`, … */
  currentStep?: string | null;
  /** Percent of the whole job, from the worker. */
  progress?: number | null;
}

export type ProgressPhase = 'waiting' | 'downloading' | 'probing' | 'transcoding' | 'thumbnails' | 'uploading' | 'done';

export interface ProgressEstimate {
  /** 0–100, or null when nothing has started yet. */
  percent: number | null;
  phase: ProgressPhase;
}

const PHASES: Record<string, ProgressPhase> = {
  downloading: 'downloading',
  probing: 'probing',
  transcoding: 'transcoding',
  thumbnails: 'thumbnails',
  uploading: 'uploading',
};

export function estimateProgress({ status, currentStep, progress }: ProgressInput): ProgressEstimate {
  if (status === 'ready') return { percent: 100, phase: 'done' };
  if (status !== 'processing') return { percent: null, phase: 'waiting' };
  const percent = typeof progress === 'number' ? Math.min(100, Math.max(0, progress)) : 0;
  return { percent, phase: PHASES[currentStep ?? ''] ?? 'waiting' };
}

/* ─── A percentage that only moves forward ─────────────────────────────── */

const highest = new Map<string, number>();

/**
 * The highest percentage shown so far for this asset's current run: a poll that
 * answers late, or a run the queue started over, keeps the previous figure.
 * Anything but `processing` ends the run, so a retry starts from zero.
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
