import type { Comment } from '../lib/types.js';
import { CommentItem } from './CommentItem.js';

interface CommentListProps {
  comments: Comment[];
  onSeek: (time: number) => void;
  newCommentId?: string | null;
}

export function CommentList({ comments, onSeek, newCommentId }: CommentListProps) {
  return (
    <ol className="flex flex-col gap-1">
      {comments.map((comment) => (
        <li key={comment.id} data-comment-id={comment.id} className="scroll-mt-2">
          <CommentItem comment={comment} onSeek={onSeek} isNew={comment.id === newCommentId} />
        </li>
      ))}
    </ol>
  );
}
