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

/* ─── Text tracks (transcript, chapters) ────────────────── */

/**
 * Read through the API, so a read is always fresh (never a cached storage
 * copy), and keyed by asset so nothing leaks from one video to another. Each
 * read carries the stored file's `version`; a save sends it back and the API
 * refuses it (409 `version_conflict`) when the file changed in the meantime.
 */
export const transcriptKey = (assetId: string) => ['transcript', assetId] as const;
export const chaptersKey = (assetId: string) => ['chapters', assetId] as const;

export interface TranscriptData { transcript: Transcript | null; version: string | null }
export interface ChaptersData { chapters: Chapter[]; version: string | null }

const TRACK_QUERY = {
  // Fetched again on every mount of the tab, never served stale from an earlier visit.
  staleTime: 0,
  // A background refetch while someone types would only be noise: the save checks the version.
  refetchOnWindowFocus: false,
  retry: 1,
} as const;

export function useTranscript(assetId: string, enabled: boolean) {
  return useQuery({
    queryKey: transcriptKey(assetId),
    queryFn: () => api<TranscriptData>(`/v1/assets/${assetId}/transcript`),
    enabled,
    ...TRACK_QUERY,
  });
}

export function useChapters(assetId: string, enabled: boolean) {
  return useQuery({
    queryKey: chaptersKey(assetId),
    queryFn: async () => {
      const data = await api<ChaptersData>(`/v1/assets/${assetId}/chapters`);
      return { chapters: Array.isArray(data.chapters) ? data.chapters : [], version: data.version ?? null };
    },
    enabled,
    ...TRACK_QUERY,
  });
}

/** True for the API's answer to a save made from an outdated copy. */
export function isVersionConflict(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409 && (err.code === 'version_conflict' || err.code === 'save_in_progress');
}

/**
 * Saves a transcript (and the subtitles made from it) from the version it was
 * edited from. On success the cache holds what was saved and is read back
 * fresh; on a conflict the latest copy is loaded so the edit can be redone on it.
 */
export function useSaveTranscript(assetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ transcript, version }: { transcript: Transcript; version: string | null }) => {
      const res = await api<{ version: string | null }>(`/v1/assets/${assetId}/transcript`, {
        method: 'PATCH',
        body: JSON.stringify({ transcript, version }),
      });
      return { transcript, version: res.version ?? null };
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<TranscriptData>(transcriptKey(assetId), saved);
      void queryClient.invalidateQueries({ queryKey: transcriptKey(assetId) });
      void queryClient.invalidateQueries({ queryKey: ['playback-info'] });
    },
    onError: (err) => {
      if (isVersionConflict(err)) void queryClient.invalidateQueries({ queryKey: transcriptKey(assetId) });
    },
  });
}

export function useSaveChapters(assetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ chapters, version }: { chapters: Chapter[]; version: string | null }) => {
      const res = await api<{ version: string | null }>(`/v1/assets/${assetId}/chapters`, {
        method: 'PATCH',
        body: JSON.stringify({ chapters, version }),
      });
      return { chapters, version: res.version ?? null };
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<ChaptersData>(chaptersKey(assetId), saved);
      void queryClient.invalidateQueries({ queryKey: chaptersKey(assetId) });
      // The first save of a video without AI records a run: the player and the AI card read it.
      void queryClient.invalidateQueries({ queryKey: ['playback-info'] });
      void queryClient.invalidateQueries({ queryKey: assetKey(assetId) });
    },
    onError: (err) => {
      if (isVersionConflict(err)) void queryClient.invalidateQueries({ queryKey: chaptersKey(assetId) });
    },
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
