import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ThumbnailCue } from '../../../lib/types.js';
import { formatTime } from '../../../lib/helpers.js';
import { fill, usePlayerStrings } from '../player-strings.js';
import { chapterSegments, type ScrubberChapter } from './segments.js';

export type { ScrubberChapter };

export interface ScrubberMarker {
  timestampSec: number;
  /** What the preview shows near the mark ("Maya: Love the opening", "3 comments here"). */
  label: string;
}

/** Gap between two chapters, in pixels: wide enough to read, narrow enough not to hide footage. */
const GAP_PX = 3;
/** A marker within this many pixels of the pointer shows its comment in the preview. */
const MARKER_HIT_PX = 6;

interface ScrubberProps {
  duration: number;
  currentTime: number;
  buffered: number;
  accent: string;
  chapters?: readonly ScrubberChapter[];
  markers?: readonly ScrubberMarker[];
  thumbnails: ThumbnailCue[];
  /** Seconds. */
  onSeek: (time: number) => void;
  onSeekBy: (delta: number) => void;
  onScrubbingChange: (scrubbing: boolean) => void;
  /** Any interaction: keeps the controls visible. */
  onActivity: () => void;
}

/**
 * Seek bar: a real focusable slider, split into one segment per chapter, with
 * a preview of the time, chapter, thumbnail and comment under the pointer.
 */
export function Scrubber({
  duration, currentTime, buffered, accent, chapters, markers, thumbnails,
  onSeek, onSeekBy, onScrubbingChange, onActivity,
}: ScrubberProps) {
  const s = usePlayerStrings();
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ fraction: number; px: number; width: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const segments = useMemo(() => chapterSegments(chapters, duration), [chapters, duration]);
  const hasChapters = segments.length > 1 || segments[0]?.title !== null;

  const chapterAt = (time: number) => {
    for (let i = segments.length - 1; i >= 0; i--) if (time >= segments[i].start) return segments[i];
    return segments[0];
  };

  const fractionAt = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { fraction: 0, px: 0, width: 0 };
    const px = Math.max(0, Math.min(rect.width, clientX - rect.left));
    return { fraction: px / rect.width, px, width: rect.width };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    onScrubbingChange(true);
    const h = fractionAt(e.clientX);
    setHover(h);
    onSeek(h.fraction * duration);
    onActivity();
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const h = fractionAt(e.clientX);
    setHover(h);
    if (scrubbing) onSeek(h.fraction * duration);
    onActivity();
  };

  const endScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (scrubbing) {
      setScrubbing(false);
      onScrubbingChange(false);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    }
    if (e.pointerType !== 'mouse') setHover(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowDown': onSeekBy(-5); break;
      case 'ArrowRight': case 'ArrowUp': onSeekBy(5); break;
      case 'PageDown': onSeekBy(-30); break;
      case 'PageUp': onSeekBy(30); break;
      case 'Home': onSeek(0); break;
      case 'End': onSeek(duration); break;
      default: handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      onActivity();
    }
  };

  const played = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const loaded = duration > 0 ? Math.min(1, buffered / duration) : 0;

  /* Preview under the pointer */
  const hoverTime = hover ? hover.fraction * duration : 0;
  const hoverChapter = hover && hasChapters ? chapterAt(hoverTime)?.title : null;
  const thumb = hover ? thumbnails.find((c) => hoverTime >= c.start && hoverTime < c.end) : undefined;
  const nearMarker = hover && markers?.length && hover.width > 0
    ? markers.find((m) => Math.abs((m.timestampSec / duration) * hover.width - hover.px) <= MARKER_HIT_PX)
    : undefined;
  const previewWidth = thumb ? thumb.w : 0;

  const current = chapterAt(currentTime);
  const valueText = fill(s.seekValue, { time: formatTime(currentTime), duration: formatTime(duration) })
    + (hasChapters && current?.title ? `, ${current.title}` : '');

  return (
    <div
      ref={ref}
      className="hp-scrubber"
      role="slider"
      tabIndex={0}
      aria-label={s.seek}
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration) || 0}
      aria-valuenow={Math.floor(currentTime)}
      aria-valuetext={valueText}
      aria-orientation="horizontal"
      data-scrubbing={scrubbing ? '' : undefined}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endScrub}
      onPointerCancel={endScrub}
      onPointerLeave={(e) => { if (!scrubbing && e.pointerType === 'mouse') setHover(null); }}
    >
      <div className="hp-track">
        {segments.map((seg, i) => {
          const start = duration > 0 ? seg.start / duration : 0;
          const length = duration > 0 ? (seg.end - seg.start) / duration : 1;
          const local = (value: number) => (length > 0 ? Math.max(0, Math.min(1, (value - start) / length)) : 0);
          const last = i === segments.length - 1;
          const hovered = hover !== null && hover.fraction >= start && hover.fraction <= start + length;
          return (
            <div
              key={seg.start}
              className="hp-segment"
              data-hover={hovered ? '' : undefined}
              style={{ left: `${start * 100}%`, width: last ? `${length * 100}%` : `calc(${length * 100}% - ${GAP_PX}px)` }}
            >
              <div className="hp-segment-loaded" style={{ transform: `scaleX(${local(loaded)})` }} />
              <div className="hp-segment-played" style={{ transform: `scaleX(${local(played)})`, backgroundColor: accent }} />
            </div>
          );
        })}
        {markers && duration > 0 && markers.map((m) => (
          <span key={m.timestampSec} className="hp-marker" style={{ left: `${(m.timestampSec / duration) * 100}%` }} aria-hidden="true" />
        ))}
        <span className="hp-playhead" style={{ left: `${played * 100}%`, backgroundColor: accent }} aria-hidden="true" />
      </div>

      {hover && duration > 0 && (
        <div
          className="hp-preview"
          aria-hidden="true"
          style={{
            left: `clamp(${Math.max(previewWidth, 96) / 2}px, ${hover.fraction * 100}%, calc(100% - ${Math.max(previewWidth, 96) / 2}px))`,
          }}
        >
          {thumb && (
            <div
              className="hp-preview-thumb"
              style={{
                width: thumb.w,
                height: thumb.h,
                backgroundImage: `url(${thumb.url})`,
                backgroundPosition: `-${thumb.x}px -${thumb.y}px`,
              }}
            />
          )}
          <div className="hp-preview-label" style={thumb ? { maxWidth: thumb.w } : undefined}>
            {hoverChapter && <span className="hp-preview-chapter">{hoverChapter}</span>}
            <span className="hp-preview-time">{formatTime(hoverTime)}</span>
            {nearMarker && (
              <span className="hp-preview-comment">{nearMarker.label}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
