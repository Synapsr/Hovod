import { DrizzleQueryError } from 'drizzle-orm';
import type { QueryError } from 'mysql2';

/**
 * Drizzle includes bindings in the message and mysql2 can echo them in SQL,
 * duplicate-key messages and stacks. Only copy diagnostics onto a fresh error.
 */
export function unwrapDbError(error: Error): Error;
export function unwrapDbError(error: unknown): unknown;
export function unwrapDbError(error: unknown): unknown {
  const wrapped = error instanceof DrizzleQueryError;
  if (!wrapped && !(error instanceof Error && ('sql' in error || 'sqlMessage' in error))) return error;

  const cause = (wrapped ? error.cause : error) as QueryError | undefined;
  const { code, errno, sqlState } = cause ?? {};
  return Object.assign(new Error(code ? `Database query failed (${code})` : 'Database query failed'), {
    code, errno, sqlState,
  });
}
