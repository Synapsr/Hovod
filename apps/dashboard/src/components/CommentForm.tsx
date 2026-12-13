import { useCallback, useRef, useState } from 'react';
import { formatTime } from '../lib/helpers.js';
import { useT } from '../lib/i18n/index.js';
import type { UserIdentity } from './IdentityModal.js';

interface CommentFormProps {
  /** Must reject when the comment was not stored — the draft is kept in that case. */
  onSubmit: (body: string, timestampSec?: number) => Promise<void>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isSubmitting: boolean;
  identity: UserIdentity | null;
  onRequestIdentity: () => void;
  onClearIdentity: () => void;
  labels: {
    addComment: string;
    send: string;
    commentingAt: string;
  };
}

export function CommentForm({ onSubmit, videoRef, isSubmitting, identity, onRequestIdentity, onClearIdentity, labels }: CommentFormProps) {
  const { t } = useT();
  const [body, setBody] = useState('');
  const [timestampMode, setTimestampMode] = useState(false);
  const [capturedTime, setCapturedTime] = useState(0);
  const [error, setError] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const toggleTimestamp = useCallback(() => {
    if (!timestampMode && videoRef.current) {
      setCapturedTime(Math.floor(videoRef.current.currentTime));
    }
    setTimestampMode((v) => !v);
  }, [timestampMode, videoRef]);

  const handleSubmit = useCallback(async () => {
    const text = body.trim();
    if (!text || isSubmitting) return;
    if (!identity) {
      onRequestIdentity();
      return;
    }
    setError('');
    try {
      await onSubmit(text, timestampMode ? capturedTime : undefined);
      // Only clear once the comment is actually stored.
      setBody('');
      setTimestampMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.watch.commentFailed);
    }
  }, [body, isSubmitting, identity, timestampMode, capturedTime, onSubmit, onRequestIdentity, t]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  }, [handleSubmit]);

  const handleFocus = useCallback(() => {
    if (!identity) {
      textareaRef.current?.blur();
      onRequestIdentity();
    }
  }, [identity, onRequestIdentity]);

  return (
    <div className="rounded-lg overflow-hidden transition-all bg-background border border-border-strong focus-within:border-focus-ring focus-within:ring-1 focus-within:ring-focus-ring">
      {/* Input area */}
      <div className="flex items-start gap-3 p-3">
        {/* Avatar */}
        {identity ? (
          <div
            className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[11px] font-semibold bg-accent-subtle text-accent-text mt-0.5"
          >
            {identity.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
          </div>
        ) : (
          <div className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center mt-0.5 bg-surface-raised">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-fg-faint">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" strokeLinecap="round" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
        )}

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          aria-label={labels.addComment}
          placeholder={labels.addComment}
          rows={2}
          maxLength={2000}
          disabled={isSubmitting}
          data-focus-ring="parent"
          className="flex-1 min-h-[40px] pt-1.5 text-sm resize-none outline-none bg-transparent text-fg placeholder-fg-faint"
        />
      </div>

      {/* Failure — the draft is still in the textarea, so retrying is one click */}
      {error && (
        <div className="flex items-center justify-between gap-3 px-3 pb-2" role="alert">
          <p className="text-[11px] text-danger">{error}</p>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="text-[11px] font-medium underline underline-offset-2 transition-colors disabled:opacity-50 text-fg-muted hover:text-fg"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Bottom bar */}
      <div className={`flex items-center justify-between gap-2 px-3 pb-2.5 pt-0`}>
        <div className="flex items-center gap-1.5">
          {/* Timestamp toggle */}
          <button
            type="button"
            onClick={toggleTimestamp}
            aria-pressed={timestampMode}
            className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-sm font-mono text-[11px] font-medium transition-all ${
              timestampMode
                ? 'bg-accent-subtle text-accent-text'
                : 'text-fg-subtle hover:text-fg-secondary hover:bg-surface-raised'
            }`}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            {timestampMode ? `${labels.commentingAt} ${formatTime(capturedTime)}` : formatTime(videoRef.current?.currentTime ?? 0)}
          </button>

          {/* Identity badge */}
          {identity && (
            <button
              type="button"
              onClick={onClearIdentity}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] transition-colors text-fg-faint hover:text-fg-muted hover:bg-surface-raised"
            >
              {identity.name}
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="opacity-50">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Send */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting || !body.trim()}
          className="inline-flex items-center gap-1.5 h-8 px-4 rounded-md text-xs font-semibold bg-accent text-accent-foreground hover:bg-accent-hover transition-all disabled:opacity-30 active:scale-95"
        >
          {isSubmitting ? (
            <div className="w-3.5 h-3.5 rounded-full border-2 border-accent-foreground/30 border-t-accent-foreground animate-spin" />
          ) : (
            <>
              {labels.send}
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
