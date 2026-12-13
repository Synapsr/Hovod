/**
 * Bounded retry of database transactions that InnoDB picked as a deadlock
 * victim (ER_LOCK_DEADLOCK, errno 1213, on MySQL and MariaDB alike). The
 * victim's transaction is rolled back entirely, so running it again is safe —
 * provided it has no effect outside the database. Never wrap a transaction that
 * calls Stripe, S3 or anything else with side effects.
 */

const ER_LOCK_DEADLOCK = 1213;
/** Total attempts, the first one included. */
export const DEADLOCK_ATTEMPTS = 5;

/** True when `err` (or one of its causes) is an InnoDB deadlock. */
export function isDeadlock(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 5; depth++) {
    const e = current as { errno?: unknown; code?: unknown; cause?: unknown };
    if (e.errno === ER_LOCK_DEADLOCK || e.code === 'ER_LOCK_DEADLOCK') return true;
    current = e.cause;
  }
  return false;
}

/**
 * Run `fn` (one whole database transaction) again when it fails with a
 * deadlock, up to {@link DEADLOCK_ATTEMPTS} times with a short jittered pause.
 * Any other error, and the last deadlock, is rethrown unchanged.
 */
export async function withDeadlockRetry<T>(fn: () => Promise<T>, attempts: number = DEADLOCK_ATTEMPTS): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || !isDeadlock(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 5 + Math.floor(Math.random() * 20 * attempt)));
    }
  }
}
