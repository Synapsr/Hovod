import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { Chapter } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, IconButton, IconPlus, IconTrash, cn } from '../ui/index.js';
import { SaveStatus, type SaveState } from './SaveStatus.js';
import { IconPlay } from './icons.js';

/** `75`, `1:15` or `0:01:15` → seconds; null when it is not a time. */
export function parseTimecode(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
  const parts = value.split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  const [h, m, s] = nums.length === 3 ? nums : [0, nums[0], nums[1]];
  if (m >= 60 && nums.length === 3) return null;
  if (s >= 60) return null;
  return h * 3600 + m * 60 + s;
}

interface Row {
  key: number;
  title: string;
  start: string;
  /** Exact start of a loaded chapter, kept while its displayed time is unchanged (sub-second precision). */
  exact?: number;
}

let nextKey = 1;
const toRows = (chapters: Chapter[]): Row[] =>
  chapters.map((c) => ({ key: nextKey++, title: c.title, start: formatTime(c.startTime), exact: c.startTime }));

/** Start in seconds: the loaded value when the text still shows it, else what was typed. */
function startOf(row: Row): number | null {
  const typed = parseTimecode(row.start);
  if (typed !== null && row.exact !== undefined && typed === Math.floor(row.exact)) return row.exact;
  return typed;
}

interface ChapterEditorProps {
  chapters: Chapter[];
  durationSec: number | null;
  onSave: (chapters: Chapter[]) => Promise<void>;
  onSeek: (time: number) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}

/**
 * Titles and start times, in any order: they are sorted on save, and each
 * chapter ends where the next one starts (the last one at the end of the video).
 */
export function ChapterEditor({ chapters, durationSec, onSave, onSeek, videoRef }: ChapterEditorProps) {
  const { t } = useT();
  const [rows, setRows] = useState<Row[]>(() => toRows(chapters));
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setRows(toRows(chapters));
    setTouched(false);
  }, [chapters]);

  const duration = durationSec ?? Infinity;

  /* Problems per row, shown once the user has edited something. */
  const problems = useMemo(() => {
    const out = new Map<number, string>();
    const seen = new Map<number, number>();
    for (const row of rows) {
      const start = parseTimecode(row.start);
      if (!row.title.trim()) out.set(row.key, t.videoDetail.chapterTitleRequired);
      else if (start === null) out.set(row.key, t.videoDetail.chapterTimeInvalid);
      else if (start >= duration) out.set(row.key, t.videoDetail.chapterTimeTooLate);
      else if (seen.has(start)) out.set(row.key, t.videoDetail.chapterTimeDuplicate);
      if (start !== null) seen.set(start, row.key);
    }
    return out;
  }, [rows, duration, t]);

  const original = useMemo(() => JSON.stringify(toComparable(chapters)), [chapters]);
  const dirty = JSON.stringify(rows.map((r) => ({ title: r.title.trim(), start: parseTimecode(r.start) }))) !== original;

  const edit = (key: number, patch: Partial<Row>) => {
    setTouched(true);
    if (state === 'saved' || state === 'error') setState('idle');
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const add = () => {
    setTouched(true);
    const at = videoRef.current ? Math.floor(videoRef.current.currentTime) : 0;
    setRows((prev) => [...prev, { key: nextKey++, title: '', start: formatTime(at) }]);
  };

  const save = async () => {
    setTouched(true);
    if (problems.size > 0) return;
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
      await onSave(next);
      setState('saved');
    } catch (err) {
      setState('error');
      setError(err instanceof Error && err.message ? err.message : null);
    }
  };

  const status: SaveState = state === 'saving' || state === 'error' ? state : dirty ? 'dirty' : state === 'saved' ? 'saved' : 'idle';

  return (
    <div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-fg-subtle">
          {t.videoDetail.noChaptersYet}
        </p>
      ) : (
        <ol className="space-y-2">
          {rows.map((row, i) => {
            const problem = touched ? problems.get(row.key) : undefined;
            const start = parseTimecode(row.start);
            const errorId = `chapter-error-${row.key}`;
            return (
              <li key={row.key} className="rounded-md border border-border bg-surface px-2.5 py-2">
                <div className="flex items-center gap-2">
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
                    aria-label={t.videoDetail.chapterStart.replace('{n}', String(i + 1))}
                    aria-invalid={problem === t.videoDetail.chapterTimeInvalid || problem === t.videoDetail.chapterTimeTooLate || problem === t.videoDetail.chapterTimeDuplicate || undefined}
                    aria-describedby={problem ? errorId : undefined}
                    inputMode="numeric"
                    spellCheck={false}
                    className={cn(
                      'h-8 w-[4.75rem] shrink-0 rounded-md border border-border-strong bg-surface px-2 font-mono text-[13px] tabular-nums text-fg',
                      'focus:border-focus-ring aria-[invalid=true]:border-danger',
                    )}
                  />
                  <input
                    value={row.title}
                    onChange={(e) => edit(row.key, { title: e.target.value })}
                    aria-label={t.videoDetail.chapterTitle.replace('{n}', String(i + 1))}
                    aria-invalid={problem === t.videoDetail.chapterTitleRequired || undefined}
                    aria-describedby={problem ? errorId : undefined}
                    placeholder={t.videoDetail.chapterTitlePlaceholder}
                    maxLength={200}
                    className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg placeholder:text-fg-faint focus:border-focus-ring aria-[invalid=true]:border-danger"
                  />
                  <IconButton
                    size="sm"
                    label={t.videoDetail.removeChapter.replace('{n}', String(i + 1))}
                    icon={<IconTrash size={15} />}
                    onClick={() => {
                      setTouched(true);
                      setRows((prev) => prev.filter((r) => r.key !== row.key));
                    }}
                  />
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
        <SaveStatus state={touched && problems.size > 0 && status === 'dirty' ? 'error' : status} error={touched && problems.size > 0 ? t.videoDetail.fixChapters : error} className="mr-auto" />
        {dirty && (
          <Button variant="ghost" size="sm" disabled={state === 'saving'} onClick={() => { setRows(toRows(chapters)); setTouched(false); setState('idle'); }}>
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

function toComparable(chapters: Chapter[]) {
  return chapters.map((c) => ({ title: c.title.trim(), start: parseTimecode(formatTime(c.startTime)) }));
}
