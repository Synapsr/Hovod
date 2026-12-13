import { useState } from 'react';
import type { Comment } from '../lib/types.js';
import { formatTime } from '../lib/helpers.js';
import { useT } from '../lib/i18n/index.js';

interface CommentItemProps {
  comment: Comment;
  onSeek: (time: number) => void;
  isNew?: boolean;
}

export function CommentItem({ comment, onSeek, isNew }: CommentItemProps) {
  const { fmt } = useT();
  const [imgError, setImgError] = useState(false);
  const gravatarUrl = `https://www.gravatar.com/avatar/${comment.emailHash}?d=mp&s=80`;

  const initials = comment.authorName
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className={`group flex gap-3.5 px-1 py-3.5 rounded-xl transition-all ${
        isNew ? 'animate-fadeSlideIn' : ''
      } hover:bg-surface-raised/40`}
    >
      {/* Avatar */}
      {imgError ? (
        <div
          className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold bg-accent-subtle text-accent-text"
        >
          {initials}
        </div>
      ) : (
        <img
          src={gravatarUrl}
          alt=""
          className="w-9 h-9 rounded-full shrink-0 object-cover ring-1 ring-border"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      )}

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-[13px] font-bold leading-tight text-fg">
            {comment.authorName}
          </span>
          {comment.timestampSec !== null && (
            <button
              onClick={() => onSeek(comment.timestampSec!)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm font-mono text-[11px] font-semibold bg-accent-subtle text-accent-text transition-all hover:bg-accent/20 active:scale-95"
            >
              <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              {formatTime(comment.timestampSec)}
            </button>
          )}
          <span className="text-[11px] text-fg-subtle">
            {fmt.relativeTime(comment.createdAt)}
          </span>
        </div>

        <p className={`text-[13px] leading-relaxed mt-1 whitespace-pre-wrap break-words text-fg-muted`}>
          {comment.body}
        </p>
      </div>
    </div>
  );
}
