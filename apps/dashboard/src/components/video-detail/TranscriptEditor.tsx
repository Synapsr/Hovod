import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Transcript } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, SearchInput, cn } from '../ui/index.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { plural } from './media.js';
import { cleanCueInput, cleanCueText, draftsAfterSave } from './text-tracks.js';
import { useReportDirty } from './unsaved.js';

interface TranscriptEditorProps {
  transcript: Transcript;
  /** Rejects with the reason when the save failed (the drafts are kept). */
  onSave: (next: Transcript) => Promise<void>;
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
 */
export function TranscriptEditor({ transcript, onSave, describeError, onSeek, videoRef }: TranscriptEditorProps) {
  const { t, locale } = useT();
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const saving = useRef(false);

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

  const isEdited = (id: number, text: string) => {
    const seg = transcript.segments.find((s) => s.id === id);
    return !!seg && cleanCueText(seg.text) !== cleanCueText(text);
  };

  const changed = useMemo(
    () => Object.entries(drafts).filter(([id, text]) => isEdited(Number(id), text)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drafts, transcript],
  );
  useReportDirty('transcript', changed > 0);

  const q = query.trim().toLowerCase();
  const segments = q
    ? transcript.segments.filter((s) => (drafts[s.id] ?? s.text).toLowerCase().includes(q))
    : transcript.segments;

  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    const sent = drafts;
    setState('saving');
    setError(null);
    const nextSegments = transcript.segments.map((s) => {
      if (!(s.id in sent) || !isEdited(s.id, sent[s.id])) return s;
      // Word timings belong to the old text: dropped for an edited segment.
      const next = { ...s, text: cleanCueText(sent[s.id]) };
      delete next.words;
      return next;
    });
    try {
      await onSave({ ...transcript, segments: nextSegments, text: nextSegments.map((s) => s.text.trim()).filter(Boolean).join(' ') });
      // Keep what was typed while the save was running.
      setDrafts((current) => draftsAfterSave(current, sent));
      setState('saved');
    } catch (err) {
      setState('error');
      setError(describeError(err));
    } finally {
      saving.current = false;
    }
  };

  const status: SaveState = state === 'saving' || state === 'error' ? state : changed > 0 ? 'dirty' : state === 'saved' ? 'saved' : 'idle';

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
          const value = drafts[seg.id] ?? seg.text.trim();
          const edited = seg.id in drafts && isEdited(seg.id, drafts[seg.id]);
          return (
            <li key={seg.id} className={cn('flex gap-3 px-3 py-2.5', seg.id === activeId && 'bg-accent-subtle')}>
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
                onChange={(e) => {
                  const text = cleanCueInput(e.target.value);
                  setDrafts((prev) => ({ ...prev, [seg.id]: text }));
                  if (state === 'saved' || state === 'error') setState('idle');
                }}
                className={cn(
                  'min-w-0 flex-1 resize-y rounded-sm [field-sizing:content] border border-transparent bg-transparent px-1.5 py-1 text-sm leading-relaxed text-fg',
                  'hover:border-border-strong focus:border-focus-ring',
                  edited && 'border-warning-border bg-warning-subtle/40',
                )}
              />
            </li>
          );
        })}
        {segments.length === 0 && (
          <li className="px-3 py-10 text-center text-sm text-fg-subtle">{t.videoDetail.noTranscriptMatch}</li>
        )}
      </ol>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <SaveStatus state={status} error={error} className="mr-auto" />
        {changed > 0 && (
          <Button variant="ghost" size="sm" disabled={state === 'saving'} onClick={() => { setDrafts({}); setState('idle'); }}>
            {t.videoDetail.discard}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={save} disabled={changed === 0} loading={state === 'saving'}>
          {t.videoDetail.saveTranscript}
        </Button>
      </div>
    </div>
  );
}
