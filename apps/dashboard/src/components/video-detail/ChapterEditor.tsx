import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Chapter } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconButton, IconPlus, IconTrash, cn } from '../ui/index.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { IconPlay } from './icons.js';
import { newChapterStart, sameChapters, startOf, type ChapterRow } from './text-tracks.js';
import { useReportDirty } from './unsaved.js';

let nextKey = 1;
const toRows = (chapters: Chapter[]): ChapterRow[] =>
  chapters.map((c) => ({ key: nextKey++, title: c.title, start: formatTime(c.startTime), exact: c.startTime }));

interface ChapterEditorProps {
  chapters: Chapter[];
  durationSec: number | null;
  /** Rejects with the reason when the save failed (the rows are kept). */
  onSave: (chapters: Chapter[]) => Promise<void>;
  /** Message to show for a failed save. */
  describeError: (err: unknown) => string | null;
  onSeek: (time: number) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}

/**
 * Titles and start times, in any order: they are sorted on save, and each
 * chapter ends where the next one starts (the last one at the end of the video).
 */
export function ChapterEditor({ chapters, durationSec, onSave, describeError, onSeek, videoRef }: ChapterEditorProps) {
  const { t } = useT();
  const [rows, setRows] = useState<ChapterRow[]>(() => toRows(chapters));
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  /** Rows whose problems are shown: left once (blur), or all after a save attempt. */
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const saving = useRef(false);

  // A newer copy (after a save, or loaded after a conflict) replaces the rows
  // only while they still mirror a loaded copy: unsaved edits are never wiped.
  const base = useRef(chapters);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    if (chapters === base.current) return;
    const previous = base.current;
    base.current = chapters;
    const current = rowsRef.current;
    if (sameChapters(current, previous) || sameChapters(current, chapters)) {
      setRows(toRows(chapters));
      setShown(new Set());
      setShowAll(false);
    }
  }, [chapters]);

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

  const dirty = !sameChapters(rows, chapters);
  useReportDirty('chapters', dirty);

  const edit = (key: number, patch: Partial<ChapterRow>) => {
    if (state === 'saved' || state === 'error') setState('idle');
    // A retyped time no longer refers to the loaded sub-second start.
    const extra = patch.start !== undefined ? { exact: undefined } : {};
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch, ...extra } : r)));
  };

  const reveal = (key: number) => setShown((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));

  const add = () => {
    const at = newChapterStart(videoRef.current?.currentTime ?? 0, durationSec);
    setRows((prev) => [...prev, { key: nextKey++, title: '', start: formatTime(at) }]);
  };

  const save = async () => {
    if (saving.current) return;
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
    try {
      // Rows edited while this runs stay as they are (see the effect above).
      await onSave(next);
      setState('saved');
    } catch (err) {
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
                      onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                    />
                  </span>
                </div>
                {problem && <p id={errorId} className="mt-1.5 pl-10 text-xs font-semibold text-danger">{problem}</p>}
              </li>
            );
          })}
        </ol>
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
            onClick={() => { setRows(toRows(chapters)); setShown(new Set()); setShowAll(false); setState('idle'); }}
          >
            {t.videoDetail.discard}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={save} disabled={!dirty} loading={state === 'saving'}>
          {t.videoDetail.saveChapters}
        </Button>
      </div>
    </div>
  );
}
