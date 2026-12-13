import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, apiPaginated, ApiError, type PaginatedResponse } from '../../lib/api.js';
import { getCurrentOrgId } from '../../lib/auth.js';
import type { Asset, AssetDetail, OverviewAnalytics } from '../../lib/types.js';
import { STATUS_QUERY, type SortKey, type StatusFilter } from './params.js';
import { sortAssets } from './sort.js';

export const POLL_INTERVAL = 5000;
/** Assets per page in the default order. */
const PAGE_SIZE = 48;
/** The API's largest page; used when every row is needed (counts, sorts). */
const BIG_PAGE = 200;
/** Other sorts load the library in full, up to this many pages of 200. */
const MAX_SORT_PAGES = 5;
/** The tab counts walk the not-yet-ready videos, up to this many pages of 200. */
const MAX_COUNT_PAGES = 10;

/** Statuses that change on their own; `created` waits for a person, so it is not polled. */
export const MOVING = new Set(['uploaded', 'queued', 'processing']);

type ListPage = PaginatedResponse<Asset> & { capped?: boolean };

function listPath(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) qs.set(key, value);
  return `/v1/assets?${qs.toString()}`;
}

/** Every page of a list, following the cursor; `capped` when it stopped early. */
async function fetchAll(params: Record<string, string | undefined>, maxPages: number): Promise<{ rows: Asset[]; capped: boolean }> {
  const rows: Asset[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await apiPaginated<Asset>(listPath({ ...params, limit: String(BIG_PAGE), cursor }));
    rows.push(...res.data);
    if (!res.pagination.hasMore || !res.pagination.nextCursor) return { rows, capped: false };
    cursor = res.pagination.nextCursor;
  }
  return { rows, capped: true };
}


/**
 * The visible list. Newest first is the API's own order, read page by page;
 * any other order needs the whole (filtered) library, sorted here.
 */
export function useAssetList({ status, q, sort, locale, keepPolling }: { status: StatusFilter; q: string; sort: SortKey; locale: string; keepPolling: boolean }) {
  const statusParam = status === 'all' ? undefined : STATUS_QUERY[status].join(',');
  return useInfiniteQuery<ListPage, Error>({
    queryKey: ['assets', 'list', { status, q, sort }],
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      if (sort === 'newest') {
        return apiPaginated<Asset>(listPath({
          status: statusParam,
          q: q || undefined,
          limit: String(PAGE_SIZE),
          cursor: typeof pageParam === 'string' ? pageParam : undefined,
        }));
      }
      const { rows, capped } = await fetchAll({ status: statusParam, q: q || undefined }, MAX_SORT_PAGES);
      return {
        data: sortAssets(rows, sort, locale),
        pagination: { limit: rows.length, hasMore: false, nextCursor: null },
        capped,
      };
    },
    getNextPageParam: (last) => last.pagination.nextCursor ?? undefined,
    // Keep the previous list on screen while a new filter loads (it is dimmed meanwhile).
    placeholderData: (previous) => previous,
    refetchInterval: (query) =>
      keepPolling || query.state.data?.pages.some((p) => p.data.some((a) => MOVING.has(a.status))) ? POLL_INTERVAL : false,
    refetchIntervalInBackground: false,
  });
}

export interface StatusCounts {
  all: number;
  ready: number;
  processing: number;
  error: number;
  /** The walk stopped early: the non-ready figures are lower bounds. */
  capped: boolean;
  /** Something is still moving: keep the counts fresh. */
  moving: boolean;
}

/**
 * Counts for the status tabs, across every page. The API gives the total of an
 * unfiltered list; the videos that are not ready (normally few) are listed in
 * full and counted by status, and ready is the difference.
 */
export function useStatusCounts({ keepPolling }: { keepPolling: boolean }) {
  return useQuery<StatusCounts | null, Error>({
    queryKey: ['assets', 'counts'],
    queryFn: async () => {
      const first = await apiPaginated<Asset>(listPath({ limit: '1' }));
      const total = first.pagination.total;
      if (typeof total !== 'number') return null;
      const notReady = [...STATUS_QUERY.processing, 'error'].join(',');
      const { rows, capped } = await fetchAll({ status: notReady }, MAX_COUNT_PAGES);
      const processing = rows.filter((a) => STATUS_QUERY.processing.includes(a.status)).length;
      const error = rows.filter((a) => a.status === 'error').length;
      return {
        all: total,
        ready: Math.max(0, total - rows.length),
        processing,
        error,
        capped,
        moving: rows.some((a) => MOVING.has(a.status)),
      };
    },
    refetchInterval: (query) => (keepPolling || query.state.data?.moving ? POLL_INTERVAL : false),
    refetchIntervalInBackground: false,
  });
}

/** Organization analytics; shares its cache with the Analytics page. */
export function useOverview(period: '30d' | 'all') {
  return useQuery<OverviewAnalytics, Error>({
    queryKey: ['analytics', 'overview', period],
    queryFn: () => api<OverviewAnalytics>(`/v1/analytics/overview?period=${period}`),
    staleTime: 60_000,
  });
}

/**
 * Views per video, as far as they are known without one request per card: the
 * overview lists the ten most viewed videos. When it lists fewer than ten,
 * every other video has none; otherwise the rest stay unknown (not shown).
 */
export function useViewCounts(): (assetId: string) => number | undefined {
  const { data } = useOverview('all');
  return (assetId: string) => {
    if (!data) return undefined;
    const hit = data.topAssets.find((x) => x.assetId === assetId);
    if (hit) return hit.views;
    return data.topAssets.length < 10 ? 0 : undefined;
  };
}

/** Job step and finished renditions of a video being transcoded, polled while it runs. */
export function useAssetProgress(assetId: string, enabled: boolean) {
  return useQuery<Pick<AssetDetail, 'status' | 'currentStep' | 'renditions'>, Error>({
    queryKey: ['asset-progress', assetId],
    queryFn: async () => {
      const detail = await api<AssetDetail>(`/v1/assets/${assetId}`);
      return { status: detail.status, currentStep: detail.currentStep ?? null, renditions: detail.renditions ?? [] };
    },
    enabled,
    refetchInterval: (query) => (enabled && (query.state.data?.status ?? 'processing') === 'processing' ? 3000 : false),
    refetchIntervalInBackground: false,
  });
}

/** Whether the workspace has an API key; null when this member may not list them. */
export function useHasApiKey(enabled: boolean) {
  const orgId = getCurrentOrgId();
  return useQuery<boolean | null, Error>({
    queryKey: ['library', 'has-api-key', orgId],
    enabled: enabled && !!orgId,
    staleTime: 60_000,
    retry: (count, err) => !(err instanceof ApiError && (err.status === 403 || err.status === 404)) && count < 2,
    queryFn: async () => {
      try {
        const keys = await api<unknown[]>(`/v1/orgs/${orgId}/api-keys`);
        return Array.isArray(keys) && keys.length > 0;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return null;
        throw err;
      }
    },
  });
}
