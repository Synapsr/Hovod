/**
 * In-process sliding-window counter (per replica, like the other rate limits).
 * `hit()` records an event and says whether it fits in the window; refused
 * events are not recorded, so a client that keeps retrying is let in again as
 * soon as its oldest event leaves the window.
 */
export class SlidingWindowLimiter {
  private readonly events = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  private recent(key: string, at: number): number[] {
    const list = (this.events.get(key) ?? []).filter((t) => t > at - this.windowMs);
    if (list.length === 0) this.events.delete(key);
    else this.events.set(key, list);
    return list;
  }

  /** Record one event for `key`; false (nothing recorded) when the window is full. */
  hit(key: string): boolean {
    const at = this.now();
    const list = this.recent(key, at);
    if (list.length >= this.max) return false;
    if (!this.events.has(key) && this.events.size >= this.maxKeys) this.sweep(at);
    list.push(at);
    this.events.set(key, list);
    return true;
  }

  /** Milliseconds until `key` may hit again (0 when it may now). */
  retryAfterMs(key: string): number {
    const at = this.now();
    const list = this.recent(key, at);
    if (list.length < this.max) return 0;
    return Math.max(0, list[0]! + this.windowMs - at);
  }

  private sweep(at: number): void {
    for (const key of [...this.events.keys()]) this.recent(key, at);
    if (this.events.size >= this.maxKeys) this.events.clear();
  }
}
