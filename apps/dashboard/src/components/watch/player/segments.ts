export interface ScrubberChapter {
  title: string;
  startTime: number;
}

export interface Segment {
  start: number;
  end: number;
  title: string | null;
}

/**
 * Track segments in seconds: one per chapter (chapter marks become gaps), or a
 * single one. Chapters outside the video or starting at the same second are
 * merged; a stretch before the first chapter has no title.
 */
export function chapterSegments(chapters: readonly ScrubberChapter[] | undefined, duration: number): Segment[] {
  if (!duration || !isFinite(duration) || duration <= 0) return [{ start: 0, end: 0, title: null }];
  const sorted = [...(chapters ?? [])]
    .filter((c) => Number.isFinite(c.startTime) && c.startTime >= 0 && c.startTime < duration)
    .sort((a, b) => a.startTime - b.startTime);
  const starts: { at: number; title: string | null }[] = [];
  for (const c of sorted) {
    const at = c.startTime < 0.5 ? 0 : c.startTime;
    const last = starts[starts.length - 1];
    if (last && at - last.at < 1) {
      last.title = c.title;
      continue;
    }
    starts.push({ at, title: c.title });
  }
  if (starts.length === 0 || starts[0].at > 0) starts.unshift({ at: 0, title: null });
  return starts.map((s, i) => ({ start: s.at, end: starts[i + 1]?.at ?? duration, title: s.title }));
}
