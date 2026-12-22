/** Counted permits; a caller asking for more than the total gets the total. */
export class Semaphore {
  private free: number;
  private readonly waiting: { count: number; resolve: () => void }[] = [];

  constructor(private readonly total: number) {
    this.free = total;
  }

  /** Waits for `count` permits, first come first served, and returns their release. */
  async acquire(count: number): Promise<() => void> {
    const wanted = Math.min(Math.max(0, count), this.total);
    if (wanted > 0) {
      await new Promise<void>((resolve) => {
        this.waiting.push({ count: wanted, resolve });
        this.wake();
      });
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.free += wanted;
      this.wake();
    };
  }

  private wake(): void {
    while (this.waiting.length > 0 && this.waiting[0].count <= this.free) {
      const next = this.waiting.shift()!;
      this.free -= next.count;
      next.resolve();
    }
  }
}
