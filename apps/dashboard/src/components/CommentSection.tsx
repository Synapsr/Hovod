import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import type { Comment, CommentsResponse } from '../lib/types.js';
import { useT } from '../lib/i18n/index.js';
import { Button, DropdownMenu, MenuRadioItem, Skeleton, cn, useToast } from './ui/index.js';
import { IdentityModal, getSavedIdentity, type UserIdentity } from './IdentityModal.js';
import { CommentForm } from './CommentForm.js';
import { CommentList } from './CommentList.js';
import { plural } from './watch/plural.js';
import { fill } from './watch/player-strings.js';
import { commentsQueryKey, useComments } from './watch/useComments.js';
import { IconMessage, IconSortDesc } from './watch/icons.js';

type SortOrder = 'newest' | 'oldest' | 'timeline';

interface CommentSectionProps {
  playbackId: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onSeek: (time: number) => void;
  className?: string;
}

function sortComments(comments: Comment[], order: SortOrder): Comment[] {
  if (order === 'newest') return comments;
  if (order === 'oldest') return [...comments].reverse();
  // Video order; comments without a time keep their newest-first order at the end.
  return [...comments].sort((a, b) => {
    if (a.timestampSec === null && b.timestampSec === null) return 0;
    if (a.timestampSec === null) return 1;
    if (b.timestampSec === null) return -1;
    return a.timestampSec - b.timestampSec;
  });
}

/**
 * The comments panel: title with the count and a sort menu, the scrolling
 * list, and the composer pinned at the bottom. Name and email are asked only
 * when a first comment is sent.
 */
export function CommentSection({ playbackId, videoRef, onSeek, className }: CommentSectionProps) {
  const { t, fmt, locale } = useT();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const titleId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState<SortOrder>('newest');
  const [newCommentId, setNewCommentId] = useState<string | null>(null);
  const [identity, setIdentity] = useState<UserIdentity | null>(getSavedIdentity);
  const [identityOpen, setIdentityOpen] = useState(false);
  const pendingRef = useRef<((identity: UserIdentity) => void) | null>(null);

  const { data, isLoading, isError, refetch, isFetching } = useComments(playbackId);

  useEffect(() => {
    if (!newCommentId) return;
    const timer = window.setTimeout(() => setNewCommentId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [newCommentId]);

  const postComment = useMutation({
    mutationFn: (vars: { body: string; timestampSec?: number; identity: UserIdentity }) =>
      api<Comment>(`/v1/playback/${playbackId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          authorName: vars.identity.name,
          authorEmail: vars.identity.email,
          body: vars.body,
          timestampSec: vars.timestampSec,
        }),
      }),
    onSuccess: (comment) => {
      queryClient.setQueryData<CommentsResponse>(commentsQueryKey(playbackId), (prev) => ({
        comments: [comment, ...(prev?.comments ?? []).filter((c) => c.id !== comment.id)],
        total: (prev?.total ?? 0) + 1,
      }));
      setNewCommentId(comment.id);
      toast({ title: t.comments.sent, tone: 'success' });
      // Show the new comment where it lands in the current order.
      requestAnimationFrame(() => {
        listRef.current?.querySelector(`[data-comment-id="${CSS.escape(comment.id)}"]`)?.scrollIntoView({ block: 'nearest' });
      });
    },
  });

  const handleSubmit = useCallback(async (body: string, timestampSec: number | undefined, who: UserIdentity) => {
    await postComment.mutateAsync({ body, timestampSec, identity: who });
  }, [postComment]);

  const requireIdentity = useCallback((then: (who: UserIdentity) => void) => {
    pendingRef.current = then;
    setIdentityOpen(true);
  }, []);

  const changeIdentity = useCallback(() => {
    pendingRef.current = null;
    setIdentityOpen(true);
  }, []);

  const comments = useMemo(() => sortComments(data?.comments ?? [], order), [data?.comments, order]);
  const total = data?.total ?? 0;
  const sortLabels: Record<SortOrder, string> = {
    newest: t.comments.sortNewest,
    oldest: t.comments.sortOldest,
    timeline: t.comments.sortTimeline,
  };

  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex min-h-0 flex-col rounded-xl border border-border bg-surface', className)}
    >
      <header className="mx-5 flex items-center gap-2.5 border-b border-border pb-4 pt-5">
        <h2 id={titleId} className="text-lg font-bold tracking-[-0.035em] text-fg">
          {t.comments.title}
        </h2>
        {total > 0 && (
          <span className="text-sm font-semibold tabular-nums text-fg-subtle">
            <span aria-hidden="true">{total}</span>
            <span className="sr-only">{plural(t.comments as unknown as Record<string, string>, 'count', total, locale)}</span>
          </span>
        )}
        <div className="ml-auto">
          <DropdownMenu
            align="end"
            label={t.comments.sort}
            trigger={(props) => (
              <button
                {...props}
                type="button"
                aria-label={`${t.comments.sort}: ${sortLabels[order]}`}
                title={t.comments.sort}
                className="-mr-2 inline-flex h-9 w-9 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg aria-expanded:bg-surface-raised aria-expanded:text-fg"
              >
                <IconSortDesc size={18} />
              </button>
            )}
          >
            {(Object.keys(sortLabels) as SortOrder[]).map((key) => (
              <MenuRadioItem key={key} checked={order === key} onSelect={() => setOrder(key)}>
                {sortLabels[key]}
              </MenuRadioItem>
            ))}
          </DropdownMenu>
        </div>
      </header>

      <div ref={listRef} className="min-h-[120px] flex-1 overflow-y-auto px-5 py-2 lg:min-h-0" tabIndex={comments.length > 0 ? 0 : undefined} aria-label={t.comments.title}>
        {isLoading ? (
          <div className="flex flex-col gap-5 py-4" aria-busy="true" aria-label={t.common.loading}>
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-8 w-8 rounded-full" />
                  <Skeleton className="h-3.5 w-28" />
                </div>
                <Skeleton className="ml-[42px] mt-3 h-3.5 w-[70%]" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
            <p className="text-sm text-fg-muted">{t.comments.loadFailed}</p>
            <Button size="sm" onClick={() => refetch()} loading={isFetching}>
              {t.common.retry}
            </Button>
          </div>
        ) : comments.length > 0 ? (
          <>
            <CommentList comments={comments} onSeek={onSeek} newCommentId={newCommentId} />
            {total > comments.length && (
              <p className="border-t border-border py-3 text-center text-xs text-fg-subtle">
                {fill(t.comments.subset, { shown: fmt.integer(comments.length), total: fmt.integer(total) })}
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center gap-1 px-2 py-10 text-center">
            <span className="mb-2 grid h-10 w-10 place-items-center rounded-full bg-surface-raised text-fg-subtle">
              <IconMessage size={18} />
            </span>
            <p className="text-sm font-semibold text-fg">{t.comments.empty}</p>
            <p className="max-w-[260px] text-xs text-fg-subtle">{t.comments.emptyHint}</p>
          </div>
        )}
      </div>

      <div className="p-4 pt-3 sm:px-5 sm:pb-5">
        <CommentForm
          onSubmit={handleSubmit}
          videoRef={videoRef}
          isSubmitting={postComment.isPending}
          identity={identity}
          onRequireIdentity={requireIdentity}
          onChangeIdentity={changeIdentity}
        />
      </div>

      <IdentityModal
        open={identityOpen}
        initial={identity}
        onConfirm={(who) => {
          setIdentity(who);
          setIdentityOpen(false);
          const then = pendingRef.current;
          pendingRef.current = null;
          then?.(who);
        }}
        onClose={() => {
          setIdentityOpen(false);
          pendingRef.current = null;
        }}
      />
    </section>
  );
}
