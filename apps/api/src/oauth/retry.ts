import { DrizzleQueryError } from 'drizzle-orm';

/** MySQL / MariaDB error number of a database failure, if any. */
export function dbErrno(err: unknown): number | undefined {
  const cause = err instanceof DrizzleQueryError ? err.cause : err;
  const errno = (cause as { errno?: unknown } | null)?.errno;
  return typeof errno === 'number' ? errno : undefined;
}

const ER_LOCK_DEADLOCK = 1213;

/**
 * Run a transaction again when InnoDB chose it as a deadlock victim. Two
 * presentations of the same code or refresh token racing can deadlock (the
 * waiting one is rolled back); on the retry it sees the winner's result.
 */
export async function retryOnDeadlock<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (attempt >= attempts || dbErrno(err) !== ER_LOCK_DEADLOCK) throw err;
    }
  }
}
