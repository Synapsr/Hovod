/**
 * Transfer speed and time left for an upload, from the byte counts the
 * multipart engine reports. Speed is a moving average over samples at least
 * `minIntervalMs` apart, so one fast or stalled progress event does not make
 * the figures jump.
 */

export interface TransferSample {
  /** Bytes acknowledged so far. */
  loaded: number;
  /** Milliseconds (performance.now() or Date.now()). */
  at: number;
}

export interface TransferMeter {
  /** Feed a progress event; returns the current estimate. */
  update(loaded: number, total: number, at: number): TransferEstimate;
  reset(): void;
}

export interface TransferEstimate {
  /** Bytes per second, or null until there is enough data. */
  bytesPerSecond: number | null;
  /** Whole seconds left, or null while unknown. */
  secondsLeft: number | null;
}

export function createTransferMeter({ minIntervalMs = 500, smoothing = 0.3 } = {}): TransferMeter {
  let last: TransferSample | null = null;
  let speed: number | null = null;

  return {
    update(loaded, total, at) {
      if (!last) {
        last = { loaded, at };
      } else if (loaded < last.loaded) {
        // A part was retried from zero: restart the window, keep the speed.
        last = { loaded, at };
      } else if (at - last.at >= minIntervalMs) {
        const instant = ((loaded - last.loaded) * 1000) / (at - last.at);
        speed = speed === null ? instant : smoothing * instant + (1 - smoothing) * speed;
        last = { loaded, at };
      }
      const remaining = Math.max(0, total - loaded);
      const secondsLeft = speed && speed > 0 ? Math.ceil(remaining / speed) : remaining === 0 ? 0 : null;
      return { bytesPerSecond: speed, secondsLeft };
    },
    reset() {
      last = null;
      speed = null;
    },
  };
}
