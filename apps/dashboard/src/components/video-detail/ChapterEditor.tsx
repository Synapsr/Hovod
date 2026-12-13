import { useEffect, useMemo, useReducer, useRef, useState, type RefObject } from 'react';
import type { Chapter } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconButton, IconCircleAlert, IconPlus, IconTrash, cn } from '../ui/index.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { IconPlay } from './icons.js';
import { chapterDraftReducer, initChapterDraft, newChapterRow, newChapterStart, sameChapters, startOf, type ChapterCopy, type ChapterRow } from './text-tracks.js';
import { useReportDirty } from './unsaved.js';

interface ChapterEditorProps {
  chapters: Chapter[];
  /** Version of the stored copy `chapters` comes from. */
  version: string | null;
  durationSec: number | null;
  /** Saves over the given version and resolves with the copy stored; rejects with the reason when it failed (the rows are kept). */
  onSave: (chapters: Chapter[], version: string | null) => Promise<ChapterCopy>;
  /** Message to show for a failed save. */
  describeError: (err: unknown) => string | null;
  onSeek: (time: number) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}

/**
 * Titles and start times, in any order: they are sorted on save, and each
 * chapter ends where the next one starts (the last one at the end of the video).
 *
 * The rows remember the stored copy they were edited from, and a save sends
 * that copy's version. A newer copy (saved in another tab or by someone else)
 * replaces rows without edits; over edits it is shown next to them and the
 * user picks: load it, or keep their own edits and replace it on save.
 */
export function ChapterEditor({ chapters, version, durationSec, onSave, describeError, onSeek, videoRef }: ChapterEditorProps) {
  const { t } = useT();
  const [draft, dispatch] = useReducer(chapterDraftReducer, { chapters, version }, initChapterDraft);
  const { rows, base, conflict } = draft;
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  /** Rows whose problems are shown: left once (blur), or all after a save attempt. */
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    dispatch({ type: 'loaded', copy: { chapters, version } });
  }, [chapters, version]);

  // Rows replaced by a stored copy start without problems shown.
  useEffect(() => {
    setShown(new Set());
    setShowAll(false);
  }, [draft.reloads]);

  // A newer copy to choose against replaces the "save failed" message.
  useEffect(() => {
    if (conflict) {
      setError(null);
      setState((s) => (s === 'error' ? 'idle' : s));
    }
  }, [conflict]);

  const duration = durationSec ?? Infinity;

  const problems = useMemo(() => {
    const out = new Map<number, string>();
    const seen = new Set<number>();
    for (const row of rows) {
      const start = startOf(row);
      if (!row.title.trim()) out.set(row.key, t.videoDetail.chapterTitleRequired);
      else if (start === null) out.set(row.key, t.videoDetail.chapterTimeInvalid);
      else if (start >= duration) out.set(row.key, t.videoDetail.chapterTimeTooLate);
      else if (seen.has(start)) out.set(row.key, t.videoDetail.chapterTimeDuplicate);
      if (start !== null) seen.add(start);
    }
    return out;
  }, [rows, duration, t]);

  const dirty = !sameChapters(rows, base.chapters);
  useReportDirty('chapters', dirty);

  const edit = (key: number, patch: Partial<ChapterRow>) => {
    if (state === 'saved' || state === 'error') setState('idle');
    // A retyped time no longer refers to the loaded sub-second start.
    const extra = patch.start !== undefined ? { exact: undefined } : {};
    dispatch({ type: 'edit', update: (prev) => prev.map((r) => (r.key === key ? { ...r, ...patch, ...extra } : r)) });
  };

  const reveal = (key: number) => setShown((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));

  const add = () => {
    const at = newChapterStart(videoRef.current?.currentTime ?? 0, durationSec);
    dispatch({ type: 'edit', update: (prev) => [...prev, newChapterRow(at)] });
  };

  const save = async () => {
    if (saving.current || conflict) return;
    setShowAll(true);
    if (problems.size > 0) return;
    saving.current = true;
    const sorted = rows
      .map((r) => ({ title: r.title.trim(), startTime: startOf(r)! }))
      .sort((a, b) => a.startTime - b.startTime);
    const next: Chapter[] = sorted.map((c, i) => ({
      ...c,
      endTime: i + 1 < sorted.length ? sorted[i + 1].startTime : durationSec ?? c.startTime,
    }));
    setState('saving');
    setError(null);
    // The save's own copy may be loaded before or after it resolves: the
    // reducer knows it either way. Rows edited meanwhile stay to save.
    dispatch({ type: 'saveStarted', chapters: next });
    try {
      const saved = await onSave(next, base.version);
      dispatch({ type: 'saved', copy: saved });
      setState('saved');
    } catch (err) {
      dispatch({ type: 'saveFailed' });
      setState('error');
      setError(describeError(err));
    } finally {
      saving.current = false;
    }
  };

  const status: SaveState = state === 'saving' || state === 'error' ? state : dirty ? 'dirty' : state === 'saved' ? 'saved' : 'idle';
  const visibleProblems = [...problems.keys()].filter((key) => showAll || shown.has(key));

  return (
    <div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-fg-subtle">
          {t.videoDetail.noChaptersYet}
        </p>
      ) : (
        <ol className="space-y-2">
          {rows.map((row, i) => {
            const problem = showAll || shown.has(row.key) ? problems.get(row.key) : undefined;
            const start = startOf(row);
            const errorId = `chapter-error-${row.key}`;
            const timeProblem = problem === t.videoDetail.chapterTimeInvalid || problem === t.videoDetail.chapterTimeTooLate || problem === t.videoDetail.chapterTimeDuplicate;
            return (
              <li key={row.key} className="rounded-md border border-border bg-surface px-2.5 py-2">
                {/* Below `sm` the title takes its own line, so it stays comfortable on small phones. */}
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <IconButton
                    size="sm"
                    label={t.videoDetail.playFrom.replace('{time}', row.start || '0:00')}
                    icon={<IconPlay size={13} />}
                    disabled={start === null}
                    onClick={() => start !== null && onSeek(start)}
                  />
                  <input
                    value={row.start}
                    onChange={(e) => edit(row.key, { start: e.target.value })}
                    onBlur={() => reveal(row.key)}
                    aria-label={t.videoDetail.chapterStart.replace('{n}', String(i + 1))}
                    aria-invalid={timeProblem || undefined}
                    aria-describedby={problem ? errorId : undefined}
                    inputMode="decimal"
                    spellCheck={false}
                    className={cn(
                      'h-8 w-[4.75rem] shrink-0 rounded-md border border-border-strong bg-surface px-2 font-mono text-[13px] tabular-nums text-fg',
                      'focus:border-focus-ring aria-[invalid=true]:border-danger',
                    )}
                  />
                  <input
                    value={row.title}
                    onChange={(e) => edit(row.key, { title: e.target.value })}
                    onBlur={() => reveal(row.key)}
                    aria-label={t.videoDetail.chapterTitle.replace('{n}', String(i + 1))}
                    aria-invalid={problem === t.videoDetail.chapterTitleRequired || undefined}
                    aria-describedby={problem ? errorId : undefined}
                    placeholder={t.videoDetail.chapterTitlePlaceholder}
                    maxLength={200}
                    className="order-last h-8 min-w-0 basis-full rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg placeholder:text-fg-faint focus:border-focus-ring aria-[invalid=true]:border-danger sm:order-none sm:basis-auto sm:flex-1"
                  />
                  <span className="ml-auto inline-flex sm:ml-0">
                    <IconButton
                      size="sm"
                      label={t.videoDetail.removeChapter.replace('{n}', String(i + 1))}
                      icon={<IconTrash size={15} />}
                      onClick={() => dispatch({ type: 'edit', update: (prev) => prev.filter((r) => r.key !== row.key) })}
                    />
                  </span>
                </div>
                {problem && <p id={errorId} className="mt-1.5 pl-10 text-xs font-semibold text-danger">{problem}</p>}
              </li>
            );
          })}
        </ol>
      )}

      {conflict && (
        <ChapterConflict
          chapters={conflict.chapters}
          onLoadTheirs={() => { dispatch({ type: 'loadTheirs' }); setState('idle'); }}
          onKeepMine={() => dispatch({ type: 'keepMine' })}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<IconPlus size={15} />} onClick={add}>{t.videoDetail.addChapter}</Button>
        <span className="text-xs text-fg-subtle">{t.videoDetail.addChapterHint}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
        <SaveStatus
          state={visibleProblems.length > 0 && status === 'dirty' ? 'error' : status}
          error={visibleProblems.length > 0 ? t.videoDetail.fixChapters : error}
          className="mr-auto"
        />
        {dirty && (
          <Button
            variant="ghost"
            size="sm"
            disabled={state === 'saving'}
            onClick={() => { dispatch({ type: 'discard' }); setState('idle'); }}
          >
            {t.videoDetail.discard}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={save} disabled={!dirty || !!conflict} loading={state === 'saving'}>
          {t.videoDetail.saveChapters}
        </Button>
      </div>
    </div>
  );
}

/** The newer stored chapters, next to the user's edits, with the two ways out. */
function ChapterConflict({ chapters, onLoadTheirs, onKeepMine }: { chapters: Chapter[]; onLoadTheirs: () => void; onKeepMine: () => void }) {
  const { t } = useT();
  const sorted = [...chapters].sort((a, b) => a.startTime - b.startTime);
  return (
    <div role="alert" className="mt-3 rounded-md border border-warning-border bg-warning-subtle px-3 py-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-fg">
        <IconCircleAlert size={15} className="shrink-0 text-warning" />
        {t.videoDetail.chaptersConflictTitle}
      </p>
      <p className="mt-1 text-[13px] text-fg-muted">{t.videoDetail.chaptersConflictBody}</p>
      {sorted.length === 0 ? (
        <p className="mt-2 text-[13px] italic text-fg-subtle">{t.videoDetail.chaptersConflictEmpty}</p>
      ) : (
        <ol className="mt-2 space-y-1 rounded-md border border-border bg-surface px-2.5 py-2">
          {sorted.map((c, i) => (
            <li key={`${c.startTime}-${i}`} className="flex min-w-0 items-baseline gap-2.5 text-[13px]">
              <span className="shrink-0 font-mono tabular-nums text-fg-muted">{formatTime(c.startTime)}</span>
              <span className="min-w-0 break-words text-fg">{c.title}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={onLoadTheirs}>{t.videoDetail.loadTheirs}</Button>
        <Button size="sm" onClick={onKeepMine}>{t.videoDetail.keepMine}</Button>
      </div>
    </div>
  );
}
