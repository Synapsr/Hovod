import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { ReactionSync, type ReactionKey, type ReactionState } from './reaction-sync.js';

export { REACTION_KEYS, type ReactionKey, type ReactionState } from './reaction-sync.js';

/** Counts refresh on this period while the tab is visible (TanStack pauses hidden tabs). */
const REFRESH_MS = 30_000;
const REACTOR_KEY = 'hovod-reactor';
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * This browser's reaction id: random, kept in localStorage, and unrelated to
 * the analytics viewer id (which never appears in reaction URLs).
 */
function getReactorId(): string {
  try {
    const existing = localStorage.getItem(REACTOR_KEY);
    if (existing && /^[A-Za-z0-9]{20}$/.test(existing)) return existing;
  } catch {
    /* storage blocked: a per-page id still works */
  }
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
  try {
    localStorage.setItem(REACTOR_KEY, id);
  } catch {
    /* see above */
  }
  return id;
}

/**
 * Reactions of one video for this browser: one click toggles, no identity
 * needed, and the browser sees its own reactions again on the next visit.
 * Clicks show at once and are written one at a time (see {@link ReactionSync}).
 */
export function useReactions(playbackId: string, onError: () => void) {
  const queryClient = useQueryClient();
  const sessionId = useMemo(() => getReactorId(), []);
  const queryKey = useMemo(() => ['reactions', playbackId, sessionId], [playbackId, sessionId]);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const sync = useMemo(
    () =>
      new ReactionSync({
        send: async (emoji: ReactionKey, active: boolean) => {
          // A refresh started before this write would answer with older counts.
          await queryClient.cancelQueries({ queryKey });
          return api<ReactionState>(`/v1/playback/${playbackId}/reactions`, {
            method: 'POST',
            body: JSON.stringify({ emoji, sessionId, active }),
          });
        },
        onConfirmed: (state) => queryClient.setQueryData(queryKey, state),
        onFailed: () => {
          onErrorRef.current();
          void queryClient.invalidateQueries({ queryKey });
        },
        onChange: rerender,
      }),
    [queryClient, queryKey, playbackId, sessionId],
  );
  useEffect(() => {
    sync.resume();
    return () => sync.dispose();
  }, [sync]);

  const query = useQuery({
    queryKey,
    queryFn: () => api<ReactionState>(`/v1/playback/${playbackId}/reactions?sessionId=${encodeURIComponent(sessionId)}`),
    refetchInterval: sync.busy ? false : REFRESH_MS,
    staleTime: 10_000,
  });

  useEffect(() => {
    if (query.data) sync.receive(query.data);
  }, [sync, query.data]);

  const view = sync.view(query.data);
  return {
    counts: view.counts,
    mine: view.userReactions,
    isLoading: query.isLoading,
    isError: query.isError && !query.data,
    toggle: (emoji: ReactionKey) => sync.toggle(emoji),
  };
}
