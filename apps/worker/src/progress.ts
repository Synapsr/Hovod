/** Progress of a job, written to `jobs.progress` a few times a minute at most. */
import { PROCESSING_STEP, type ProcessingStep } from '@hovod/db';

/** Part of the bar each step covers, in percent: encoding is nearly all of the time. */
const STEP_RANGE: Partial<Record<ProcessingStep, readonly [from: number, to: number]>> = {
  [PROCESSING_STEP.DOWNLOADING]: [0, 2],
  [PROCESSING_STEP.PROBING]: [2, 3],
  [PROCESSING_STEP.TRANSCODING]: [3, 92],
  [PROCESSING_STEP.THUMBNAILS]: [92, 94],
  [PROCESSING_STEP.UPLOADING]: [94, 99],
};

const MIN_INTERVAL_MS = 2_000;

export interface ProgressValues {
  currentStep: ProcessingStep;
  progress: number;
}

export interface ProgressReporter {
  /** Enter a step; resolves once it is written. */
  step: (step: ProcessingStep) => Promise<void>;
  /** How much of the current step is done, from 0 to 1. Never goes back. */
  fraction: (fraction: number) => void;
  /** Ignore everything from now on, and wait for the write in flight. */
  stop: () => Promise<void>;
}

/** `write` failures are ignored: a bookkeeping error never fails a job. */
export function createProgressReporter(write: (values: ProgressValues) => PromiseLike<unknown>, now: () => number = Date.now): ProgressReporter {
  let current: ProcessingStep = PROCESSING_STEP.DOWNLOADING;
  let percent = 0;
  let written = 0;
  let writtenAt = 0;
  let stopped = false;
  let inFlight: Promise<void> = Promise.resolve();

  const flush = () => {
    written = percent;
    writtenAt = now();
    const values = { currentStep: current, progress: percent };
    // One after the other: an older value never lands after a newer one.
    inFlight = inFlight.then(() => write(values)).then(() => {}, () => {});
    return inFlight;
  };

  return {
    step: (step) => {
      if (stopped) return inFlight;
      current = step;
      percent = Math.max(percent, STEP_RANGE[step]?.[0] ?? percent);
      return flush();
    },
    fraction: (fraction) => {
      const range = STEP_RANGE[current];
      if (stopped || !range || !Number.isFinite(fraction)) return;
      const [from, to] = range;
      percent = Math.max(percent, Math.floor(from + (to - from) * Math.min(1, Math.max(0, fraction))));
      if (percent > written && now() - writtenAt >= MIN_INTERVAL_MS) void flush();
    },
    stop: () => {
      stopped = true;
      return inFlight;
    },
  };
}
