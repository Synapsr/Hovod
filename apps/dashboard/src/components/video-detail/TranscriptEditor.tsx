import { useEffect, useState, type RefObject } from 'react';
import type { Transcript } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconCircleAlert, SearchInput, cn } from '../ui/index.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { plural } from './media.js';
import { useTranscriptDrafts } from './editor-state.js';

interface TranscriptEditorProps {
  transcript: Transcript;
  /** Version of the stored copy `transcript` comes from. */
  version: string | null;
  /** Saves over the given version and resolves with the version stored; rejects with the reason when it failed (the drafts are kept). */
  onSave: (next: Transcript, version: string | null) => Promise<{ version: string | null }>;
  /** Message to show for a failed save. */
  describeError: (err: unknown) => string | null;
  onSeek: (time: number) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}

/**
 * Every segment as its own text field. Edits are kept as a draft until Save,
 * which rewrites the transcript and the subtitles file the player reads.
 * Drafts are keyed by segment and laid over whatever copy is loaded, so a
 * newer copy never wipes them, and text typed while a save is running stays.
 * Lines changed elsewhere that this tab did not touch simply show the newer
 * text; a line changed in both places shows both, and Save waits until the
 * user has picked one for it.
 */
export function TranscriptEditor({ transcript, version, onSave, describeError, onSeek, videoRef }: TranscriptEditorProps) {
  const { t, locale } = useT();
  const editor = useTranscriptDrafts({ transcript, version, onSave });
  const { stateOf, valueOf, changed, conflicts } = editor;
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<number | null>(null);

  /* The segment under the playhead, so it is easy to find while listening. */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTime = () => {
      const now = video.currentTime;
      const seg = transcript.segments.find((s) => now >= s.start && now < s.end);
      setActiveId(seg ? seg.id : null);
    };
    video.addEventListener('timeupdate', onTime);
    return () => video.removeEventListener('timeupdate', onTime);
  }, [videoRef, transcript]);

  const q = query.trim().toLowerCase();
  const segments = q
    ? transcript.segments.filter((s) => valueOf(s).toLowerCase().includes(q))
    : transcript.segments;

  // A refused save that showed lines changed elsewhere: the banner says what to do.
  const failed = editor.state === 'error' && conflicts === 0;
  const status: SaveState = editor.state === 'saving' || failed ? editor.state : changed > 0 ? 'dirty' : editor.state === 'saved' ? 'saved' : 'idle';
  const error = failed ? describeError(editor.error) : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={query}
          onValueChange={setQuery}
          label={t.videoDetail.searchTranscript}
          shortcut={false}
          placeholder={t.videoDetail.searchTranscript}
          className="min-w-0 flex-1 sm:max-w-xs"
        />
        <span className="text-xs text-fg-subtle">
          {plural(locale, transcript.segments.length, { one: t.videoDetail.segmentsOne, other: t.videoDetail.segmentsOther })}
        </span>
      </div>

      <ol className="mt-3 max-h-[560px] divide-y divide-border/60 overflow-y-auto rounded-md border border-border">
        {segments.map((seg) => {
          const time = formatTime(seg.start);
          const value = valueOf(seg);
          const st = stateOf(seg.id);
          const edited = st === 'edited' || st === 'conflict';
          const conflictId = `segment-conflict-${seg.id}`;
          return (
            <li key={seg.id} className={cn('flex flex-wrap gap-x-3 gap-y-2 px-3 py-2.5', seg.id === activeId && 'bg-accent-subtle')}>
              <button
                type="button"
                onClick={() => onSeek(seg.start)}
                aria-label={t.videoDetail.playFrom.replace('{time}', time)}
                className="h-7 shrink-0 rounded-sm px-1.5 font-mono text-xs font-semibold tabular-nums text-accent-text transition-colors hover:bg-surface-hover"
              >
                {time}
              </button>
              <textarea
                value={value}
                rows={Math.min(5, Math.max(1, Math.ceil(value.length / 60)))}
                aria-label={t.videoDetail.segmentAt.replace('{time}', time)}
                aria-describedby={st === 'conflict' ? conflictId : undefined}
                onChange={(e) => editor.type(seg, e.target.value)}
                className={cn(
                  'min-w-0 flex-1 resize-y rounded-sm [field-sizing:content] border border-transparent bg-transparent px-1.5 py-1 text-sm leading-relaxed text-fg',
                  'hover:border-border-strong focus:border-focus-ring',
                  edited && 'border-warning-border bg-warning-subtle/40',
                )}
              />
              {st === 'conflict' && (
                <div id={conflictId} className="basis-full rounded-md border border-warning-border bg-warning-subtle px-3 py-2 sm:ml-[3.25rem]">
                  <p className="text-xs font-semibold text-fg-muted">{t.videoDetail.changedElsewhere}</p>
                  <p className="mt-0.5 whitespace-pre-line break-words text-sm text-fg">{seg.text.trim()}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => editor.takeTheirs(seg.id)}>{t.videoDetail.useTheirText}</Button>
                    <Button size="sm" variant="ghost" onClick={() => editor.keepMine(seg)}>{t.videoDetail.keepMine}</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {segments.length === 0 && (
          <li className="px-3 py-10 text-center text-sm text-fg-subtle">{t.videoDetail.noTranscriptMatch}</li>
        )}
      </ol>

      {conflicts > 0 && (
        <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-md border border-warning-border bg-warning-subtle px-3 py-2 text-[13px] font-semibold text-fg">
          <IconCircleAlert size={15} className="mt-0.5 shrink-0 text-warning" />
          {plural(locale, conflicts, { one: t.videoDetail.transcriptConflictOne, other: t.videoDetail.transcriptConflictOther })}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <SaveStatus state={status} error={error} className="mr-auto" />
        {changed > 0 && (
          <Button variant="ghost" size="sm" disabled={editor.saving} onClick={editor.discard}>
            {t.videoDetail.discard}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={editor.save} disabled={!editor.canSave} loading={editor.saving}>
          {t.videoDetail.saveTranscript}
        </Button>
      </div>
    </div>
  );
}
