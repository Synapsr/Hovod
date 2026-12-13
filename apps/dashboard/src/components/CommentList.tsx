import type { Comment } from '../lib/types.js';
import { CommentItem } from './CommentItem.js';

interface CommentListProps {
  comments: Comment[];
  onSeek: (time: number) => void;
  newCommentId?: string | null;
}

export function CommentList({ comments, onSeek, newCommentId }: CommentListProps) {
  return (
    <div className="max-h-[520px] overflow-y-auto -mx-1 px-1">
      {comments.map((comment) => (
        <CommentItem
          key={comment.id}
          comment={comment}
          onSeek={onSeek}
          isNew={comment.id === newCommentId}
        />
      ))}
    </div>
  );
}
