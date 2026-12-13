import { useState } from 'react';
import type { Comment } from '../lib/types.js';
import { formatTime } from '../lib/helpers.js';
import { useT } from '../lib/i18n/index.js';
import { Avatar } from './ui/index.js';
import { fill } from './watch/player-strings.js';

interface CommentItemProps {
  comment: Comment;
  onSeek: (time: number) => void;
  isNew?: boolean;
}

/** One comment: avatar, name and age, then the text led by its time chip (which seeks). */
export function CommentItem({ comment, onSeek, isNew }: CommentItemProps) {
  const { t, fmt } = useT();
  const [imgError, setImgError] = useState(false);
  const gravatarUrl = `https://www.gravatar.com/avatar/${comment.emailHash}?d=404&s=64`;
  const time = comment.timestampSec !== null ? formatTime(comment.timestampSec) : null;

  return (
    <article className={`py-3 ${isNew ? 'motion-safe:animate-fadeSlideIn' : ''}`}>
      <div className="flex items-center gap-2.5">
        {imgError ? (
          <Avatar name={comment.authorName} size="sm" className="h-8 w-8" />
        ) : (
          <img
            src={gravatarUrl}
            alt=""
            className="h-8 w-8 shrink-0 rounded-full object-cover"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        )}
        <span className="min-w-0 truncate text-sm font-bold text-fg">{comment.authorName}</span>
        <time dateTime={comment.createdAt} title={fmt.date(comment.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} className="ml-auto shrink-0 text-xs text-fg-subtle">
          {fmt.relativeTime(comment.createdAt, { style: 'short' })}
        </time>
      </div>
      <p className="mt-2 pl-[42px] text-sm leading-[1.55] text-fg-muted whitespace-pre-wrap break-words">
        {time && (
          <button
            type="button"
            onClick={() => onSeek(comment.timestampSec!)}
            aria-label={fill(t.comments.seekTo, { time })}
            className="mr-[7px] inline-flex items-center rounded-sm bg-accent-subtle px-1.5 py-px align-[1px] font-mono text-xs font-semibold text-accent-text transition-colors hover:bg-accent/25"
          >
            {time}
          </button>
        )}
        {comment.body}
      </p>
    </article>
  );
}
