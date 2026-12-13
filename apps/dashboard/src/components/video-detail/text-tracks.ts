import type { Chapter } from '../../lib/types.js';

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

/**
 * Drafts still to keep after a save that sent `sent`: those typed while the
 * save was in flight (their text differs from what was sent).
 */
export function draftsAfterSave(current: Record<number, string>, sent: Record<number, string>): Record<number, string> {
  const out: Record<number, string> = {};
  for (const [id, text] of Object.entries(current)) {
    if (sent[Number(id)] !== text) out[Number(id)] = text;
  }
  return out;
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
