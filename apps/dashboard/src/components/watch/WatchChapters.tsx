import { useId } from 'react';
import type { Chapter } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { cn } from '../ui/index.js';
import { InlineEdit } from '../InlineEdit.js';
import { plural } from './plural.js';
import { useVideoTime } from './useVideoTime.js';

interface WatchChaptersProps {
  chapters: Chapter[];
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onSeek: (time: number) => void;
  /** The owner can rename chapters in place. */
  onRename?: (index: number, title: string) => Promise<void>;
  className?: string;
}

/** The chapter list: each row plays from its start; the one playing is marked. */
export function WatchChapters({ chapters, videoRef, onSeek, onRename, className }: WatchChaptersProps) {
  const { t, locale } = useT();
  const titleId = useId();
  const now = useVideoTime(videoRef);

  let active = -1;
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (now >= Math.floor(chapters[i].startTime)) {
      active = i;
      break;
    }
  }

  return (
    <section aria-labelledby={titleId} className={className}>
      <div className="mb-3 flex items-baseline gap-2.5">
        <h2 id={titleId} className="text-lg font-bold tracking-[-0.035em] text-fg">{t.watch.chapters}</h2>
        <span className="text-sm font-semibold text-fg-subtle">
          {plural(t.watch as unknown as Record<string, string>, 'chapterCount', chapters.length, locale)}
        </span>
      </div>
      <ol className="flex flex-col gap-0.5">
        {chapters.map((chapter, i) => {
          const isActive = i === active;
          const time = formatTime(chapter.startTime);
          return (
            <li key={`${chapter.startTime}-${i}`}>
              <div
                className={cn(
                  'relative flex min-h-11 items-center gap-3 rounded-lg px-2 transition-colors',
                  isActive ? 'bg-accent-subtle' : 'hover:bg-surface-raised',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSeek(chapter.startTime)}
                  aria-current={isActive ? 'true' : undefined}
                  aria-label={`${time} ${chapter.title}${isActive ? ` (${t.watch.currentChapter})` : ''}`}
                  className={cn(
                    'shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums',
                    isActive ? 'text-accent-text' : 'text-fg-subtle hover:text-fg',
                    !onRename && 'after:absolute after:inset-0',
                  )}
                >
                  {time}
                </button>
                {onRename ? (
                  <InlineEdit
                    value={chapter.title}
                    onSave={(next) => onRename(i, next)}
                    className={cn('text-sm font-semibold', isActive ? 'text-accent-text' : 'text-fg')}
                  />
                ) : (
                  <span aria-hidden="true" className={cn('min-w-0 flex-1 truncate text-sm font-semibold', isActive ? 'text-accent-text' : 'text-fg')}>
                    {chapter.title}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
