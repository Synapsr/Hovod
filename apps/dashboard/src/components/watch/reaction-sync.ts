/** Same list as REACTION_EMOJIS in packages/db (the API rejects any other). */
export const REACTION_KEYS = ['heart', 'fire', 'clap', 'laugh', 'mindblown', 'sad'] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

export interface ReactionState {
  counts: Partial<Record<ReactionKey, number>>;
  userReactions: ReactionKey[];
}

export interface ReactionSyncOptions {
  /** Sets one reaction to an explicit state and answers with the server's state. */
  send: (emoji: ReactionKey, active: boolean) => Promise<ReactionState>;
  /** A write succeeded: the server's state, to store as the confirmed one. */
  onConfirmed?: (state: ReactionState) => void;
  /** A write failed: its optimistic change was dropped. */
  onFailed?: (emoji: ReactionKey) => void;
  /** The view changed (re-render). */
  onChange?: () => void;
  /** Clicks within this delay are coalesced before anything is sent. */
  debounceMs?: number;
}

const EMPTY: ReactionState = { counts: {}, userReactions: [] };

/**
 * One viewer's reactions on one video, kept consistent under fast clicks.
 *
 * A click records the state the viewer wants for that emoji and shows it at
 * once. Writes then go out one at a time, across every emoji, each carrying the
 * wanted state (`active: true | false`) rather than "toggle": replies cannot
 * overtake each other, and a double click that ends where it started sends
 * nothing. Each reply becomes the confirmed state; only a wanted state that
 * still differs from it is shown on top. A failed write drops its change, so
 * the view falls back to the last confirmed state (or to nothing when none was
 * ever loaded).
 */
export class ReactionSync {
  private base: ReactionState | null = null;
  private readonly wanted = new Map<ReactionKey, boolean>();
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private readonly options: ReactionSyncOptions;

  constructor(options: ReactionSyncOptions) {
    this.options = options;
  }

  /** True while a change is waiting or being written (periodic refreshes pause). */
  get busy(): boolean {
    return this.running || this.timer !== null || this.wanted.size > 0;
  }

  /** A fresh read from the server; ignored while writes are pending, whose replies are newer. */
  receive(state: ReactionState): void {
    if (this.busy || state === this.base) return;
    this.base = state;
    this.options.onChange?.();
  }

  /** What to show: the confirmed state (or `fallback` before any) with the pending wishes applied. */
  view(fallback?: ReactionState): ReactionState {
    const base = this.base ?? fallback ?? EMPTY;
    const counts = { ...base.counts };
    const mine = new Set(base.userReactions);
    for (const [emoji, want] of this.wanted) {
      const had = mine.has(emoji);
      if (want && !had) {
        counts[emoji] = (counts[emoji] ?? 0) + 1;
        mine.add(emoji);
      } else if (!want && had) {
        counts[emoji] = Math.max(0, (counts[emoji] ?? 0) - 1);
        mine.delete(emoji);
      }
    }
    return { counts, userReactions: [...mine] };
  }

  toggle(emoji: ReactionKey): void {
    if (this.disposed) return;
    const selected = this.view().userReactions.includes(emoji);
    this.wanted.set(emoji, !selected);
    this.options.onChange?.();
    this.schedule();
  }

  /** Mounted again after {@link dispose} (React may unmount and remount the same instance). */
  resume(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.wanted.clear();
  }

  private schedule(): void {
    if (this.running) return; // the running loop picks the change up
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, this.options.debounceMs ?? 250);
  }

  /** The next wish that differs from the confirmed state, if any. */
  private nextChange(): [ReactionKey, boolean] | null {
    const mine = new Set((this.base ?? EMPTY).userReactions);
    for (const [emoji, want] of this.wanted) {
      if (want !== mine.has(emoji)) return [emoji, want];
      this.wanted.delete(emoji); // already true on the server
    }
    return null;
  }

  private async run(): Promise<void> {
    this.running = true;
    try {
      for (let next = this.nextChange(); next && !this.disposed; next = this.nextChange()) {
        const [emoji, want] = next;
        try {
          const state = await this.options.send(emoji, want);
          if (this.disposed) return;
          this.base = state;
          this.options.onConfirmed?.(state);
        } catch {
          if (this.disposed) return;
          // Drop the change only if no newer click asked for something else meanwhile.
          if (this.wanted.get(emoji) === want) this.wanted.delete(emoji);
          this.options.onFailed?.(emoji);
        }
        this.options.onChange?.();
      }
    } finally {
      this.running = false;
      if (!this.disposed) this.options.onChange?.();
    }
  }
}
