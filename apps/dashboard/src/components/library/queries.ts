import { useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, apiEnvelope, ApiError, type PaginatedResponse, type Pagination } from '../../lib/api.js';
import { getCurrentOrgId } from '../../lib/auth.js';
import type { Asset, AssetDetail, OverviewAnalytics } from '../../lib/types.js';
import type { SortKey, StatusFilter } from './params.js';
import { MOVING, NOT_READY, SORT_PARAM, STATUS_QUERY, countFromRows, listInclude, readCounts, type ServerCounts } from './counts.js';
import { sortAssets } from './sort.js';

export const POLL_INTERVAL = 5000;
/** Slower refresh when keeping a list fresh costs several requests. */
const SLOW_POLL_INTERVAL = 15_000;
/** Assets per page (and per "Show more" step). */
export const PAGE_SIZE = 48;
/** The API's largest page; used when every row is needed (counts, sorts). */
const BIG_PAGE = 200;
/** Without server-side sorting, other orders load at most this many pages of 200. */
const MAX_SORT_PAGES = 5;
/** Without server-side counts, the tabs walk the not-yet-ready videos, up to this many pages of 200. */
const MAX_COUNT_PAGES = 10;


/** A list row; `views30d` when the API adds per-video views to the list. */
export type ListAsset = Asset & { views30d?: number };

type ListEnvelope = PaginatedResponse<ListAsset> & { counts: ServerCounts | null };

export interface ListPage extends PaginatedResponse<ListAsset> {
  /** Sorted here, from a partial walk of the library: older videos are left out. */
  capped?: boolean;
  /** Sorted here rather than by the API (the whole result is in this one page). */
  clientSorted?: boolean;
}

function listPath(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) qs.set(key, value);
  return `/v1/assets?${qs.toString()}`;
}

/** A list page with the extra fields newer APIs add (`counts`). */
async function fetchList(params: Record<string, string | undefined>): Promise<ListEnvelope> {
  const envelope = await apiEnvelope<ListAsset[]>(listPath(params));
  const data = Array.isArray(envelope.data) ? envelope.data : [];
  const pagination = (envelope.pagination as Pagination | undefined) ?? { limit: data.length, hasMore: false, nextCursor: null };
  return { data, pagination, counts: readCounts(envelope.counts) };
}

/**
 * Whether this API sorts and counts on its side. An API that answers
 * `include=counts` also takes `sort`; one that ignores it does neither.
 * Learned from the first response that asked, then kept for the session.
 */
let serverLists: boolean | null = null;

/** Every page of a list, following the cursor; `capped` when it stopped early. */
async function fetchAll(params: Record<string, string | undefined>, maxPages: number): Promise<{ rows: ListAsset[]; capped: boolean }> {
  const rows: ListAsset[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await fetchList({ ...params, limit: String(BIG_PAGE), cursor });
    rows.push(...res.data);
    if (!res.pagination.hasMore || !res.pagination.nextCursor) return { rows, capped: false };
    cursor = res.pagination.nextCursor;
  }
  return { rows, capped: true };
}

/**
 * The visible list, page by page in the API's order. When the API cannot sort,
 * another order loads the most recent videos (up to 1,000) and sorts them
 * here; the page says so (`capped`) instead of hiding the rest.
 */
export function useAssetList({ status, q, sort, locale, keepPolling }: { status: StatusFilter; q: string; sort: SortKey; locale: string; keepPolling: boolean }) {
  const statusParam = status === 'all' ? undefined : STATUS_QUERY[status].join(',');
  return useInfiniteQuery<ListPage, Error>({
    queryKey: ['assets', 'list', { status, q, sort, locale }],
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      const base = { status: statusParam, q: q || undefined };
      if (sort === 'newest') {
        return fetchList({ ...base, include: listInclude(false), limit: String(PAGE_SIZE), cursor });
      }
      if (serverLists !== false) {
        const probe = serverLists === null && !cursor;
        const res = await fetchList({
          ...base,
          sort: SORT_PARAM[sort],
          include: listInclude(probe),
          limit: String(PAGE_SIZE),
          cursor,
        });
        if (probe) serverLists = res.counts !== null;
        if (serverLists) return res;
      }
      const { rows, capped } = await fetchAll(base, MAX_SORT_PAGES);
      return {
        data: sortAssets(rows, sort, locale),
        pagination: { limit: rows.length, hasMore: false, nextCursor: null },
        capped,
        clientSorted: true,
      };
    },
    getNextPageParam: (last) => last.pagination.nextCursor ?? undefined,
    // Keep the previous list on screen while a new filter loads (it is dimmed meanwhile).
    placeholderData: (previous) => previous,
    refetchInterval: (query) => {
      const pages = query.state.data?.pages ?? [];
      if (!keepPolling && !pages.some((p) => p.data.some((a) => MOVING.has(a.status)))) return false;
      // A list sorted here reloads up to five big pages: refresh it less often.
      return pages.some((p) => p.clientSorted && p.data.length > BIG_PAGE) ? SLOW_POLL_INTERVAL : POLL_INTERVAL;
    },
    refetchIntervalInBackground: false,
  });
}

export interface StatusCounts extends ServerCounts {
  /** Exact totals from the API; false when counted here. */
  exact: boolean;
  /**
   * Counted here and the walk stopped early: processing, error and waiting are
   * lower bounds and ready is an upper bound.
   */
  capped: boolean;
  /** Something is still moving: keep the counts fresh. */
  moving: boolean;
  /** Not-ready videos listed to count them here (0 when the API counted). */
  walked: number;
}

/**
 * Counts for the status tabs, across the whole library. Newer APIs return them
 * in one call (`include=counts`). Otherwise the API gives the total of an
 * unfiltered list; the videos that are not ready (normally few) are listed and
 * counted by status, and ready is the difference.
 */
export function useStatusCounts({ keepPolling }: { keepPolling: boolean }) {
  return useQuery<StatusCounts | null, Error>({
    queryKey: ['assets', 'counts'],
    queryFn: async () => {
      const first = await fetchList({ limit: '1', include: 'counts' });
      serverLists = first.counts !== null;
      if (first.counts) {
        return { ...first.counts, exact: true, capped: false, moving: first.counts.processing > 0, walked: 0 };
      }
      const total = first.pagination.total;
      if (typeof total !== 'number') return null;
      // `created` is walked too: otherwise ready (the difference) would count it.
      const { rows, capped } = await fetchAll({ status: NOT_READY.join(',') }, MAX_COUNT_PAGES);
      return {
        ...countFromRows(total, rows),
        exact: false,
        capped,
        moving: rows.some((a) => MOVING.has(a.status)),
        walked: rows.length,
      };
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!keepPolling && !data?.moving) return false;
      // Counting here takes a walk through pages of 200: do it less often when it is long.
      return data && !data.exact && data.walked > BIG_PAGE ? SLOW_POLL_INTERVAL : POLL_INTERVAL;
    },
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
 * Views of each video over the last 30 days. Newer APIs put them on every list
 * row (`views30d`). Otherwise the 30-day overview (already loaded for the
 * analytics strip) lists the ten most viewed videos: when it lists fewer than
 * ten, every other video has none; otherwise the rest stay unknown ("—").
 */
export function useViewCounts(): (asset: ListAsset) => number | undefined {
  const { data } = useOverview('30d');
  const top = useMemo(() => new Map(data?.topAssets.map((x) => [x.assetId, x.views]) ?? []), [data]);
  const complete = !!data && data.topAssets.length < 10;
  return useMemo(() => (asset: ListAsset) => {
    if (asset.status !== 'ready') return undefined;
    if (typeof asset.views30d === 'number') return asset.views30d;
    if (!data) return undefined;
    return top.get(asset.id) ?? (complete ? 0 : undefined);
  }, [data, top, complete]);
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
