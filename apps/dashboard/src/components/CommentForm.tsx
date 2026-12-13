import { useEffect, useId, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { formatTime } from '../lib/helpers.js';
import { useT } from '../lib/i18n/index.js';
import { Spinner, cn } from './ui/index.js';
import type { UserIdentity } from './IdentityModal.js';
import { fill } from './watch/player-strings.js';
import { useVideoTime } from './watch/useVideoTime.js';
import { composerReducer, initialComposer } from './watch/composer-state.js';
import { IconArrowUp, IconClock3 } from './watch/icons.js';

interface CommentFormProps {
  /** Must reject when the comment was not stored — the draft is kept in that case. */
  onSubmit: (body: string, timestampSec: number | undefined, identity: UserIdentity) => Promise<void>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isSubmitting: boolean;
  identity: UserIdentity | null;
  /** Ask for a name and email, then continue with `then`. */
  onRequireIdentity: (then: (identity: UserIdentity) => void) => void;
  onChangeIdentity: () => void;
}

/**
 * The composer pinned under the comments. Its time chip follows the video
 * until the viewer starts typing, then keeps that moment; pressing the chip
 * removes (or re-attaches) the time. Ctrl/Cmd + Enter sends. A first comment
 * asks for a name and email, then sends.
 */
export function CommentForm({ onSubmit, videoRef, isSubmitting, identity, onRequireIdentity, onChangeIdentity }: CommentFormProps) {
  const { t } = useT();
  const hintId = useId();
  const errorId = useId();
  const now = useVideoTime(videoRef);
  const [draft, dispatch] = useReducer(composerReducer, initialComposer);
  const { body, attachTime, frozenAt } = draft;
  const [error, setError] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const chipTime = frozenAt ?? now;

  /* Grow with the text up to six lines. */
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 6 * 21 + 12)}px`;
  }, [body]);

  const onChange = (value: string) => dispatch({ type: 'edit', value, now });
  const toggleTime = () => dispatch({ type: 'toggleTime', now });

  /* The draft as it is when sending: the identity dialog may come first. */
  const latest = useRef(draft);
  latest.current = draft;
  const chipTimeRef = useRef(chipTime);
  chipTimeRef.current = chipTime;

  const send = async (who: UserIdentity) => {
    const sent = latest.current;
    const text = sent.body.trim();
    if (!text) return;
    setError('');
    try {
      await onSubmit(text, sent.attachTime ? chipTimeRef.current : undefined, who);
      // Clear only once stored, and only if the viewer has not started another draft meanwhile.
      dispatch({ type: 'sent', revision: sent.revision });
    } catch {
      setError(t.comments.sendFailed);
    }
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!body.trim() || isSubmitting) return;
    if (identity) void send(identity);
    else onRequireIdentity((who) => void send(who));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      submit();
    }
  };

  const timeLabel = formatTime(chipTime);

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-border-strong bg-background p-3 transition-colors focus-within:border-focus-ring focus-within:ring-1 focus-within:ring-focus-ring"
    >
      <textarea
        ref={textareaRef}
        value={body}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={t.comments.placeholder}
        aria-describedby={[hintId, error ? errorId : ''].filter(Boolean).join(' ')}
        placeholder={t.comments.placeholder}
        rows={2}
        maxLength={2000}
        data-focus-ring="parent"
        className="block w-full resize-none bg-transparent text-sm leading-[21px] text-fg outline-none placeholder:text-fg-subtle"
      />

      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs font-semibold text-danger">{error}</p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTime}
          aria-pressed={attachTime}
          aria-label={fill(attachTime ? t.comments.detachTime : t.comments.attachTime, { time: timeLabel })}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-sm px-2 font-mono text-xs font-semibold tabular-nums transition-colors',
            attachTime
              ? 'bg-accent-subtle text-accent-text hover:bg-accent/25'
              : 'text-fg-subtle line-through decoration-1 hover:bg-surface-raised hover:text-fg-muted',
          )}
        >
          <IconClock3 size={14} />
          {timeLabel}
        </button>

        <p id={hintId} className="flex min-w-0 flex-1 items-center gap-1 text-xs text-fg-subtle">
          {identity ? (
            <>
              <span className="truncate" title={fill(t.comments.commentingAs, { name: identity.name })}>
                <span className="sr-only">{fill(t.comments.commentingAs, { name: identity.name })}</span>
                <span aria-hidden="true">{identity.name}</span>
              </span>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={onChangeIdentity} className="shrink-0 font-semibold text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                {t.comments.changeIdentity}
              </button>
            </>
          ) : (
            <span className="hidden truncate sm:inline">{t.comments.shortcutHint}</span>
          )}
        </p>

        <button
          type="submit"
          aria-label={t.comments.send}
          title={t.comments.send}
          disabled={!body.trim()}
          aria-busy={isSubmitting || undefined}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11"
        >
          {isSubmitting ? <Spinner size={16} /> : <IconArrowUp size={17} />}
        </button>
      </div>
    </form>
  );
}
