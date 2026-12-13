import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api.js';
import { normalizeCustomMetadata } from '../../lib/metadata.js';
import type { AssetDetail, AssetPublicSettings, Chapter, CommentsResponse, PlaybackData, Transcript } from '../../lib/types.js';

/** Statuses that are still changing: the page polls while the asset is in one. */
export const MOVING_STATUSES = new Set(['created', 'uploaded', 'queued', 'processing']);
const POLL_INTERVAL = 4000;

export const DEFAULT_PUBLIC_SETTINGS: AssetPublicSettings = {
  allowDownload: false,
  showTranscript: true,
  showChapters: true,
  showComments: true,
};

export const assetKey = (id: string) => ['asset', id] as const;

/** The asset, polled only while it is still moving (and never in a hidden tab). */
export function useAsset(id: string | undefined) {
  return useQuery({
    queryKey: assetKey(id ?? ''),
    queryFn: async () => {
      const result = await api<AssetDetail>(`/v1/assets/${id}`);
      return { ...result, customMetadata: normalizeCustomMetadata(result.customMetadata) };
    },
    enabled: !!id,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
    refetchInterval: (query) => (query.state.data && MOVING_STATUSES.has(query.state.data.status) ? POLL_INTERVAL : false),
    refetchIntervalInBackground: false,
  });
}

/**
 * What the player needs (manifest, sprite, poster, org accent, caption and
 * chapter files). Sent with the session, so owner previews are never counted.
 */
export function usePlayback(asset: AssetDetail | undefined) {
  const ready = asset?.status === 'ready' && !!asset.playbackId;
  return useQuery({
    queryKey: ['playback-info', asset?.playbackId],
    queryFn: () => api<PlaybackData>(`/v1/playback/${asset!.playbackId}`),
    enabled: ready,
    staleTime: 60_000,
    retry: 1,
  });
}

export type AssetPatch = {
  title?: string;
  description?: string;
  publicSettings?: AssetPublicSettings;
  metadata?: Record<string, string>;
};

/** `PATCH /v1/assets/:id`, merged into the cached asset once the server accepts it. */
export function useUpdateAsset(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: AssetPatch) => {
      await api(`/v1/assets/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      return patch;
    },
    onSuccess: (patch) => {
      queryClient.setQueryData<AssetDetail>(assetKey(id), (prev) => {
        if (!prev) return prev;
        const next: AssetDetail = { ...prev };
        if (patch.title !== undefined) next.title = patch.title;
        if (patch.description !== undefined) next.description = patch.description || null;
        if (patch.publicSettings) next.publicSettings = patch.publicSettings;
        if (patch.metadata !== undefined) next.customMetadata = Object.keys(patch.metadata).length ? patch.metadata : null;
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      if (patch.title !== undefined || patch.description !== undefined || patch.publicSettings) {
        queryClient.invalidateQueries({ queryKey: ['playback-info'] });
      }
    },
  });
}

/** `POST /v1/assets/:id/process` (start, retry, or run a ready video through again). */
export function useProcessAsset(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body?: { aiOptions: { transcription: boolean; subtitles: boolean; chapters: boolean } }) =>
      api(`/v1/assets/${id}/process`, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: assetKey(id) });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      queryClient.invalidateQueries({ queryKey: ['playback-info'] });
    },
  });
}

/* ─── Text tracks (public files on the storage) ─────────── */

/** `?v=` busts the storage cache after an edit, so the new file is read back. */
async function fetchJson<T>(url: string, version: number): Promise<T> {
  const res = await fetch(version ? `${url}${url.includes('?') ? '&' : '?'}v=${version}` : url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

export function useTranscript(url: string | null | undefined, version: number) {
  return useQuery({
    queryKey: ['transcript', url, version],
    queryFn: () => fetchJson<Transcript>(url!, version),
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
}

export function useChapters(url: string | null | undefined, version: number) {
  return useQuery({
    queryKey: ['chapters', url, version],
    queryFn: async () => (await fetchJson<{ chapters?: Chapter[] }>(url!, version)).chapters ?? [],
    enabled: !!url,
    staleTime: Infinity,
    retry: 1,
  });
}

/* ─── Comments ───────────────────────────────────────────── */

export const COMMENTS_PAGE = 50;
export const commentsKey = (playbackId: string) => ['asset-comments', playbackId] as const;

/** Newest first, 50 per page, from the public list (the page only exists once the video is ready). */
export function useComments(playbackId: string | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: commentsKey(playbackId ?? ''),
    queryFn: ({ pageParam }) =>
      api<CommentsResponse>(`/v1/playback/${playbackId}/comments?limit=${COMMENTS_PAGE}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.comments.length, 0);
      return loaded < last.total && last.comments.length > 0 ? loaded : undefined;
    },
    enabled: enabled && !!playbackId,
  });
}
