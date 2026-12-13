import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { getViewerId } from '../../lib/analytics.js';

/** Same list as REACTION_EMOJIS in packages/db (the API rejects any other). */
export const REACTION_KEYS = ['heart', 'fire', 'clap', 'laugh', 'mindblown', 'sad'] as const;
export type ReactionKey = (typeof REACTION_KEYS)[number];

export interface ReactionState {
  counts: Partial<Record<ReactionKey, number>>;
  userReactions: ReactionKey[];
}

/** Counts refresh on this period while the tab is visible (TanStack pauses hidden tabs). */
const REFRESH_MS = 30_000;

/**
 * Reactions of one video for this browser: one click toggles, no identity
 * needed. The browser's analytics viewer id is the reaction session, so a
 * visitor sees their own reactions again on their next visit. The click shows
 * at once; the server's counts replace the guess when it answers.
 */
export function useReactions(playbackId: string, onError: () => void) {
  const queryClient = useQueryClient();
  const sessionId = useMemo(() => getViewerId(), []);
  const queryKey = useMemo(() => ['reactions', playbackId, sessionId], [playbackId, sessionId]);

  const query = useQuery({
    queryKey,
    queryFn: () => api<ReactionState>(`/v1/playback/${playbackId}/reactions?sessionId=${encodeURIComponent(sessionId)}`),
    refetchInterval: REFRESH_MS,
    staleTime: 10_000,
  });

  const mutation = useMutation({
    mutationFn: (emoji: ReactionKey) =>
      api<ReactionState>(`/v1/playback/${playbackId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji, sessionId }),
      }),
    onMutate: async (emoji) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<ReactionState>(queryKey);
      const base = previous ?? { counts: {}, userReactions: [] };
      const had = base.userReactions.includes(emoji);
      queryClient.setQueryData<ReactionState>(queryKey, {
        counts: { ...base.counts, [emoji]: Math.max(0, (base.counts[emoji] ?? 0) + (had ? -1 : 1)) },
        userReactions: had ? base.userReactions.filter((e) => e !== emoji) : [...base.userReactions, emoji],
      });
      return { previous };
    },
    onError: (_err, _emoji, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      onError();
    },
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });

  const toggle = useCallback((emoji: ReactionKey) => mutation.mutate(emoji), [mutation]);

  return {
    counts: query.data?.counts ?? {},
    mine: query.data?.userReactions ?? [],
    isLoading: query.isLoading,
    isError: query.isError && !query.data,
    toggle,
  };
}
