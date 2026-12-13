import type { SortKey } from './params.js';

/** Statuses that change on their own; `created` waits for a person, so it is not polled. */
export const MOVING = new Set(['uploaded', 'queued', 'processing']);

/**
 * API statuses behind each tab. "Processing" covers what is on its way to
 * ready by itself; a video whose upload never finished (`created`) waits for a
 * person, so it shows under All only.
 */
export const STATUS_QUERY = {
  ready: ['ready'],
  processing: ['uploaded', 'queued', 'processing'],
  error: ['error'],
} as const satisfies Record<'ready' | 'processing' | 'error', readonly string[]>;

/** Every status that is not ready, `created` included. */
export const NOT_READY = ['created', ...STATUS_QUERY.processing, 'error'];

/**
 * What a list request asks the API to add: each video's 30-day views always,
 * and the per-tab totals on the request that checks whether the API sorts and
 * counts. APIs without these options ignore the parameter.
 */
export const listInclude = (probe: boolean): string => (probe ? 'counts,views' : 'views');

/** The API's `sort` value for each library order. */
export const SORT_PARAM: Record<SortKey, string> = {
  newest: '-created_at',
  oldest: 'created_at',
  title: 'title',
  duration: '-duration',
};

/** Totals per tab, as the API returns them with `include=counts`. */
export interface ServerCounts {
  all: number;
  ready: number;
  /** Uploaded, queued or processing (never `created`). */
  processing: number;
  error: number;
  /** Created but never uploaded: listed under All only. */
  waiting: number;
}

/** The `counts` block of a list response, or null when the API did not send a usable one. */
export function readCounts(value: unknown): ServerCounts | null {
  if (!value || typeof value !== 'object') return null;
  const c = value as Record<string, unknown>;
  const num = (key: string) => {
    const v = c[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const all = num('all');
  const ready = num('ready');
  const processing = num('processing');
  const error = num('error');
  if (all === null || ready === null || processing === null || error === null) return null;
  return { all, ready, processing, error, waiting: num('waiting') ?? Math.max(0, all - ready - processing - error) };
}

/**
 * Tab counts worked out here: `total` is the whole library, `rows` the videos
 * that are not ready (every one of them unless the walk was `capped`). Ready is
 * the difference, so `created` rows must be in `rows` without counting as
 * processing.
 */
export function countFromRows(total: number, rows: ReadonlyArray<{ status: string }>): ServerCounts {
  const processingSet = new Set<string>(STATUS_QUERY.processing);
  let processing = 0;
  let error = 0;
  let waiting = 0;
  for (const row of rows) {
    if (processingSet.has(row.status)) processing++;
    else if (row.status === 'error') error++;
    else if (row.status === 'created') waiting++;
  }
  return { all: total, ready: Math.max(0, total - rows.length), processing, error, waiting };
}
