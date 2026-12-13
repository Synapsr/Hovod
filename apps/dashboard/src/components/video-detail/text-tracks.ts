import type { Chapter } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';

/* ─── Cue text (one transcript segment = one subtitle cue) ── */

// Control characters other than the line break (they have no place in a cue).
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/g;

/**
 * Applied while typing: nothing that would break the subtitles file can be
 * entered (a blank line ends a cue, `-->` starts a new one), yet a single line
 * break can still be typed at the end of the text.
 */
export function cleanCueInput(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, ' ')
    .replace(/-{2,}>/g, '->')
    .replace(/\n[ \t]*\n+/g, '\n');
}

/** Applied on save (the API applies the same rules): trimmed lines, no empty ones. */
export function cleanCueText(raw: string): string {
  return cleanCueInput(raw)
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** A segment being edited: what was typed, over the stored text it started from. */
export interface SegmentDraft {
  text: string;
  /** The stored text (cleaned) when the draft started, to tell a newer copy apart. */
  base: string;
}

/**
 * Where one segment stands against the stored copy now loaded:
 * - `clean`: nothing to save (no draft, or the draft says what is stored);
 * - `edited`: a change to save, made over the stored text;
 * - `conflict`: both this draft and the stored text changed since the draft
 *   started (saved from another tab or by someone else): the user picks;
 * - `stale`: the stored text changed but the draft holds no change of its own,
 *   so the stored text is shown.
 * `pending` is the text of a save still running: the stored text becoming it
 * is that save landing, not a change from elsewhere. Until it lands, a draft
 * that says what is stored but not what is being sent (an edit undone during
 * the save) is still a change: once the save lands, the stored text is the sent
 * one.
 */
export type SegmentState = 'clean' | 'edited' | 'conflict' | 'stale';

export function segmentState(stored: string, draft: SegmentDraft | undefined, pending?: string): SegmentState {
  if (!draft) return 'clean';
  const now = cleanCueText(stored);
  const mine = cleanCueText(draft.text);
  if (mine === now) return pending !== undefined && cleanCueText(pending) !== now ? 'edited' : 'clean';
  if (now === draft.base || (pending !== undefined && now === cleanCueText(pending))) return 'edited';
  return mine === draft.base ? 'stale' : 'conflict';
}

/**
 * Drafts still to keep after a save that sent `sent`: those typed while the
 * save was in flight (their text differs from what was sent). They now start
 * from what that save stored.
 */
export function draftsAfterSave(current: Record<number, SegmentDraft>, sent: Record<number, SegmentDraft>): Record<number, SegmentDraft> {
  const out: Record<number, SegmentDraft> = {};
  for (const [key, draft] of Object.entries(current)) {
    const id = Number(key);
    const before = sent[id];
    if (before?.text === draft.text) continue;
    out[id] = before ? { text: draft.text, base: cleanCueText(before.text) } : draft;
  }
  return out;
}

/** A transcript save the API accepted: the drafts it sent, over which version, and the version it stored. */
export interface LandedSave {
  sent: Record<number, SegmentDraft>;
  from: string | null;
  saved: string | null;
}

/**
 * True once the loaded copy includes that save (or something newer). Until
 * then the copy on screen is the one the save replaced: the drafts it sent stay
 * pending, so that copy is not read as a change made elsewhere.
 */
export function saveLanded(loadedVersion: string | null, save: LandedSave): boolean {
  return loadedVersion === save.saved || loadedVersion !== save.from;
}

/* ─── Chapters ───────────────────────────────────────────── */

/** `75`, `75.5`, `1:15` or `0:01:15` → seconds; null when it is not a time. */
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

export interface ChapterRow {
  key: number;
  title: string;
  start: string;
  /** Exact start of a loaded chapter (sub-second), dropped as soon as its time is edited. */
  exact?: number;
}

/** Start in seconds: the loaded value until the time is edited, then what was typed. */
export function startOf(row: ChapterRow): number | null {
  return row.exact !== undefined ? row.exact : parseTimecode(row.start);
}

/**
 * Same chapters, whatever the order (saving sorts them by start). Used both
 * for "unsaved changes" and to know whether rows still mirror a loaded list.
 */
export function sameChapters(rows: ChapterRow[], chapters: Chapter[]): boolean {
  const a = rows.map((r) => `${startOf(r)}\u0000${r.title.trim()}`).sort();
  const b = chapters.map((c) => `${c.startTime}\u0000${c.title.trim()}`).sort();
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Where a new chapter starts: the playhead, kept inside the video. */
export function newChapterStart(currentTime: number, durationSec: number | null): number {
  const at = Math.max(0, Math.floor(currentTime || 0));
  if (durationSec && Number.isFinite(durationSec) && durationSec > 0) return Math.min(at, Math.max(0, Math.ceil(durationSec) - 1));
  return at;
}

/** Same chapters in two stored lists, whatever the order. */
export function sameChapterLists(a: Chapter[], b: Chapter[]): boolean {
  return sameChapters(toChapterRows(a), b);
}

let nextRowKey = 1;

/** Editable rows for a stored list (each with a fresh key). */
export function toChapterRows(chapters: Chapter[]): ChapterRow[] {
  return chapters.map((c) => ({ key: nextRowKey++, title: c.title, start: formatTime(c.startTime), exact: c.startTime }));
}

/** An empty row for a new chapter. */
export function newChapterRow(start: number): ChapterRow {
  return { key: nextRowKey++, title: '', start: formatTime(start) };
}

/* ─── Chapter edits against the stored copy ──────────────── */

/** The chapters as stored, with the version that identifies that copy. */
export interface ChapterCopy {
  chapters: Chapter[];
  version: string | null;
}

export interface ChapterDraft {
  rows: ChapterRow[];
  /** The stored copy the rows were edited from: a save sends its version. */
  base: ChapterCopy;
  /** A newer stored copy that differs from the rows, shown until the user picks. */
  conflict: ChapterCopy | null;
  /** Bumped whenever the rows are replaced by a stored copy. */
  reloads: number;
  /** The list a save of this editor is sending: that copy landing is no change from elsewhere. */
  pending: Chapter[] | null;
}

export type ChapterDraftAction =
  | { type: 'edit'; update: (rows: ChapterRow[]) => ChapterRow[] }
  /** A stored copy was loaded. */
  | { type: 'loaded'; copy: ChapterCopy }
  /** This editor started saving that list. */
  | { type: 'saveStarted'; chapters: Chapter[] }
  /** The save was stored as this copy (it may land before or after the copy is loaded). */
  | { type: 'saved'; copy: ChapterCopy }
  /** The save was refused or did not reach the API. */
  | { type: 'saveFailed' }
  /** Take the newer copy, dropping the edits. */
  | { type: 'loadTheirs' }
  /** Keep the rows: the next save replaces the newer copy, knowingly. */
  | { type: 'keepMine' }
  /** Back to the latest stored copy. */
  | { type: 'discard' };

export function initChapterDraft(copy: ChapterCopy): ChapterDraft {
  return { rows: toChapterRows(copy.chapters), base: copy, conflict: null, reloads: 0, pending: null };
}

/**
 * True while the rows hold something the stored chapters will not: an edit
 * over the copy they start from, or, while a save runs, anything that differs
 * from the list it sends (that list is what will be stored once it lands, so
 * an edit undone during the save is still a change to save).
 */
export function chapterDraftUnsaved(state: ChapterDraft): boolean {
  return !sameChapters(state.rows, state.base.chapters) || (state.pending !== null && !sameChapters(state.rows, state.pending));
}

/** Save is offered once no save is running and no newer copy waits for a choice. */
export function chapterDraftCanSave(state: ChapterDraft): boolean {
  return state.pending === null && state.conflict === null && !sameChapters(state.rows, state.base.chapters);
}

const replaceWith = (state: ChapterDraft, copy: ChapterCopy): ChapterDraft => ({
  ...state,
  rows: toChapterRows(copy.chapters),
  base: copy,
  conflict: null,
  reloads: state.reloads + 1,
});

/**
 * The editor's rows against the stored chapters. A newer stored copy replaces
 * rows that hold no edit; with edits, the version a save sends only moves on
 * once the user has seen the newer copy and chosen (or when nothing of it
 * would be lost: the same chapters, or this editor's own save).
 */
export function chapterDraftReducer(state: ChapterDraft, action: ChapterDraftAction): ChapterDraft {
  switch (action.type) {
    case 'edit': {
      const rows = action.update(state.rows);
      const { conflict } = state;
      // Edits undone while a newer copy waits: nothing of theirs to choose against
      // (during a save, undoing is itself a change against what it sends).
      if (conflict && !state.pending && sameChapters(rows, state.base.chapters)) return replaceWith(state, conflict);
      if (conflict && sameChapters(rows, conflict.chapters)) return { ...state, rows, base: conflict, conflict: null };
      return { ...state, rows };
    }
    case 'loaded': {
      const { copy } = action;
      const { base, rows, pending } = state;
      const latest = state.conflict ?? base;
      if (copy.version === latest.version && sameChapterLists(copy.chapters, latest.chapters)) return state;
      // This editor's own save: the rows stay as they are now, with whatever
      // was changed meanwhile (an undone edit included) still to save.
      if (pending && sameChapterLists(copy.chapters, pending)) return { ...state, base: copy, conflict: null };
      // No edit in the rows: show the newer copy.
      if (!chapterDraftUnsaved(state)) return replaceWith(state, copy);
      // The edits already say what is stored, or what is stored is still what
      // they were made from (saved again unchanged).
      if (sameChapters(rows, copy.chapters) || sameChapterLists(copy.chapters, base.chapters)) {
        return { ...state, base: copy, conflict: null };
      }
      return { ...state, conflict: copy };
    }
    case 'saveStarted':
      return { ...state, pending: action.chapters };
    case 'saved': {
      // The rows now start from what was stored: edits made while it ran stay to save.
      const { copy } = action;
      const { conflict } = state;
      const landed = conflict && (conflict.version === copy.version || sameChapterLists(conflict.chapters, copy.chapters));
      return { ...state, base: copy, conflict: landed ? null : conflict, pending: null };
    }
    case 'saveFailed': {
      // Nothing was stored: the rows are compared with the copy they started from again.
      const failed = { ...state, pending: null };
      // Edits undone during the save while a newer copy waits: nothing of theirs to choose against.
      if (failed.conflict && sameChapters(failed.rows, failed.base.chapters)) return replaceWith(failed, failed.conflict);
      return failed;
    }
    case 'loadTheirs':
      return state.conflict ? replaceWith(state, state.conflict) : state;
    case 'keepMine':
      return state.conflict ? { ...state, base: state.conflict, conflict: null } : state;
    case 'discard':
      return replaceWith(state, state.conflict ?? state.base);
  }
}
