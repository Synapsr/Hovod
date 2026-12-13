import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import type { CommentsResponse } from '../../lib/types.js';

/** New comments from other viewers appear on this period while the tab is visible. */
const REFRESH_MS = 60_000;

export function commentsQueryKey(playbackId: string) {
  return ['comments', playbackId] as const;
}

/** The video's comments (newest first, as the API returns them); shared by the panel and the seek-bar marks. */
export function useComments(playbackId: string, enabled = true) {
  return useQuery({
    queryKey: commentsQueryKey(playbackId),
    queryFn: () => api<CommentsResponse>(`/v1/playback/${playbackId}/comments?limit=200`),
    enabled,
    refetchInterval: REFRESH_MS,
    staleTime: 15_000,
  });
}
