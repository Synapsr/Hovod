import { useEffect, useState } from 'react';
import type { Chapter } from '../lib/types.js';
import { formatTime } from '../lib/helpers.js';
import { InlineEdit } from './InlineEdit.js';

interface ChapterListProps {
  chapters: Chapter[];
  onSeek: (time: number) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  label?: string;
  canEdit?: boolean;
  onChapterTitleChange?: (index: number, newTitle: string) => Promise<void>;
}

export function ChapterList({ chapters, onSeek, videoRef, label = 'Chapters', canEdit = false, onChapterTitleChange }: ChapterListProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const onTimeUpdate = () => {
      const t = el.currentTime;
      for (let i = chapters.length - 1; i >= 0; i--) {
        if (t >= chapters[i].startTime) {
          setActiveIndex(i);
          return;
        }
      }
      setActiveIndex(0);
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    return () => el.removeEventListener('timeupdate', onTimeUpdate);
  }, [chapters, videoRef]);

  return (
    <div>
      <h3 className="text-[11px] font-semibold uppercase tracking-widest mb-3 text-fg-subtle">
        {label}
      </h3>
      <div className="space-y-0.5">
        {chapters.map((ch, i) => {
          const isActive = i === activeIndex;
          return (
            <div
              key={i}
              onClick={() => onSeek(ch.startTime)}
              className={`w-full text-left px-3 py-2.5 rounded-lg transition-all duration-200 text-sm group cursor-pointer ${
                isActive
                  ? 'bg-accent-subtle text-accent-text' : 'text-fg-muted hover:bg-surface-raised/50 hover:text-fg'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className={`text-[11px] tabular-nums shrink-0 pt-px ${
                  isActive
                    ? 'text-accent-text' : 'text-fg-faint group-hover:text-fg-subtle'
                }`}>
                  {formatTime(ch.startTime)}
                </span>
                {canEdit && onChapterTitleChange ? (
                  <span onClick={(e) => e.stopPropagation()}>
                    <InlineEdit
                      value={ch.title}
                      onSave={async (newTitle) => { await onChapterTitleChange(i, newTitle); }}
                      className="font-medium leading-snug"
                    />
                  </span>
                ) : (
                  <span className="font-medium leading-snug">{ch.title}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
