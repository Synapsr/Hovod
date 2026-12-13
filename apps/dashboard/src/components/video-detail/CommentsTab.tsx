import { useMemo, useState } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { AssetDetail, Comment, CommentsResponse } from '../../lib/types.js';
import { api, ApiError } from '../../lib/api.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { useMe } from '../SubscriptionGate.js';
import {
  Avatar,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  IconTrash,
  SearchInput,
  Skeleton,
  useToast,
} from '../ui/index.js';
import { commentsKey, useComments } from './data.js';
import { PublicPageCard } from './OverviewTab.js';
import { IconMessage } from './icons.js';
import { plural } from './media.js';

const MODERATOR_ROLES = ['owner', 'admin'];

interface CommentsTabProps {
  asset: AssetDetail;
  onSeek: (time: number) => void;
}

export function CommentsTab({ asset, onSeek }: CommentsTabProps) {
  const { t, fmt, locale } = useT();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const me = useMe();
  const ready = asset.status === 'ready';
  const comments = useComments(asset.playbackId, ready);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<Comment | null>(null);

  const canModerate = MODERATOR_ROLES.includes(me.data?.org.role ?? '');
  const all = useMemo(() => comments.data?.pages.flatMap((p) => p.comments) ?? [], [comments.data]);
  const total = comments.data?.pages[0]?.total ?? 0;
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((c) => c.body.toLowerCase().includes(q) || c.authorName.toLowerCase().includes(q)) : all;

  if (!ready) {
    return <EmptyState icon={<IconMessage size={28} />} title={t.videoDetail.commentsWhenReady} />;
  }

  const remove = async (comment: Comment) => {
    try {
      await api(`/v1/assets/${asset.id}/comments/${comment.id}`, { method: 'DELETE' });
    } catch (err) {
      // Already gone (another moderator): drop it from the list like a success.
      if (!(err instanceof ApiError && err.status === 404)) {
        throw new Error(err instanceof ApiError && err.status === 403 ? t.videoDetail.commentDeleteForbidden : t.videoDetail.commentDeleteFailed);
      }
    }
    queryClient.setQueryData<InfiniteData<CommentsResponse>>(commentsKey(asset.playbackId), (prev) =>
      prev
        ? {
          ...prev,
          pages: prev.pages.map((p) => ({
            ...p,
            total: Math.max(0, p.total - 1),
            comments: p.comments.filter((c) => c.id !== comment.id),
          })),
        }
        : prev);
    setPending(null);
    toast({ title: t.videoDetail.commentDeleted, tone: 'success' });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.commentsTitle}</h2>
            <p className="mt-0.5 text-[13px] text-fg-muted">
              {plural(locale, total, { one: t.videoDetail.commentsCountOne, other: t.videoDetail.commentsCountOther })}
            </p>
          </div>
          {total > 0 && (
            <SearchInput
              value={query}
              onValueChange={setQuery}
              label={t.videoDetail.searchComments}
              placeholder={t.videoDetail.searchComments}
              shortcut={false}
              className="w-full sm:w-64"
            />
          )}
        </div>

        {!canModerate && total > 0 && (
          <p className="mt-3 rounded-md border border-border bg-surface-raised px-3 py-2 text-[13px] text-fg-muted">{t.videoDetail.commentsReadOnly}</p>
        )}

        <div className="mt-4">
          {comments.isPending ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
          ) : comments.isError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-border bg-danger-subtle px-4 py-3">
              <span className="text-sm font-semibold text-danger">{t.common.failedToLoad}</span>
              <Button size="sm" onClick={() => comments.refetch()}>{t.common.retry}</Button>
            </div>
          ) : total === 0 ? (
            <EmptyState dashed icon={<IconMessage size={26} />} title={t.videoDetail.noComments} description={t.videoDetail.noCommentsHint} />
          ) : shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-fg-subtle">{t.videoDetail.noCommentMatch}</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {shown.map((c) => (
                <li key={c.id} className="flex gap-3 py-3.5">
                  <Avatar name={c.authorName} size="sm" decorative />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-fg">{c.authorName}</span>
                      <time dateTime={c.createdAt} className="text-xs text-fg-subtle">{fmt.relativeTime(c.createdAt)}</time>
                      {c.timestampSec !== null && (
                        <button
                          type="button"
                          onClick={() => onSeek(c.timestampSec!)}
                          aria-label={t.videoDetail.playFrom.replace('{time}', formatTime(c.timestampSec))}
                          className="rounded-sm bg-accent-subtle px-1.5 py-px font-mono text-[11px] font-semibold tabular-nums text-accent-text hover:bg-accent/20"
                        >
                          {formatTime(c.timestampSec)}
                        </button>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-fg-secondary">{c.body}</p>
                  </div>
                  {canModerate && (
                    <IconButton
                      size="sm"
                      label={t.videoDetail.deleteCommentBy.replace('{name}', c.authorName)}
                      icon={<IconTrash size={15} />}
                      onClick={() => setPending(c)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {comments.hasNextPage && (
            <div className="mt-3 flex justify-center">
              <Button size="sm" loading={comments.isFetchingNextPage} onClick={() => comments.fetchNextPage()}>
                {t.videoDetail.loadMoreComments}
              </Button>
            </div>
          )}
          {q && comments.hasNextPage && (
            <p className="mt-2 text-center text-xs text-fg-subtle">{t.videoDetail.searchLoadedOnly}</p>
          )}
        </div>
      </Card>

      <Card className="h-fit">
        <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoSettings.publicPage}</h2>
        <p className="mb-4 mt-1 text-[13px] text-fg-muted">{t.videoDetail.commentsToggleHint}</p>
        <PublicPageCard asset={asset} only={['showComments']} />
      </Card>

      {pending && (
        <ConfirmDialog
          title={t.videoDetail.deleteCommentTitle}
          description={t.videoDetail.deleteCommentDescription.replace('{name}', pending.authorName)}
          confirmLabel={t.videoDetail.deleteComment}
          onConfirm={() => remove(pending)}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  );
}
