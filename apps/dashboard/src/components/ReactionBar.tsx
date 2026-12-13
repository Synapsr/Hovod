import type { ComponentType } from 'react';
import { DropdownMenu, MenuItem, IconCheck, cn, useToast } from './ui/index.js';
import { useT } from '../lib/i18n/index.js';
import { plural } from './watch/plural.js';
import { REACTION_KEYS, useReactions, type ReactionKey } from './watch/useReactions.js';
import { IconFlame, IconFrown, IconHeart, IconLaugh, IconPartyPopper, IconSmilePlus, IconSparkles } from './watch/icons.js';

const ICONS: Record<ReactionKey, ComponentType<{ size?: number }>> = {
  heart: IconHeart,
  fire: IconFlame,
  clap: IconPartyPopper,
  laugh: IconLaugh,
  mindblown: IconSparkles,
  sad: IconFrown,
};

/** Always offered as pills; the others join the row once someone uses them. */
const PINNED: ReactionKey[] = ['heart', 'fire', 'clap'];

interface ReactionBarProps {
  playbackId: string;
}

/**
 * Reactions as pill buttons with live counts: one click adds or removes this
 * browser's reaction (no name or email asked). The smile button offers the
 * other reactions.
 */
export function ReactionBar({ playbackId }: ReactionBarProps) {
  const { t, fmt, locale } = useT();
  const { toast } = useToast();
  const { counts, mine, toggle } = useReactions(playbackId, () => toast({ title: t.watch.reactionFailed, tone: 'danger' }));

  const labels: Record<ReactionKey, string> = {
    heart: t.watch.reactionHeart,
    fire: t.watch.reactionFire,
    clap: t.watch.reactionClap,
    laugh: t.watch.reactionLaugh,
    mindblown: t.watch.reactionMindblown,
    sad: t.watch.reactionSad,
  };

  const visible = REACTION_KEYS.filter((key) => PINNED.includes(key) || (counts[key] ?? 0) > 0 || mine.includes(key));
  const hidden = REACTION_KEYS.filter((key) => !visible.includes(key));

  return (
    <div role="group" aria-label={t.watch.reactions} className="flex flex-wrap items-center gap-2">
      {visible.map((key) => {
        const Icon = ICONS[key];
        const count = counts[key] ?? 0;
        const active = mine.includes(key);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            aria-label={plural(t.watch as unknown as Record<string, string>, 'reactionCount', count, locale, { label: labels[key] })}
            title={labels[key]}
            onClick={() => toggle(key)}
            className={cn(
              'inline-flex h-[38px] min-w-[44px] items-center justify-center gap-[7px] rounded-full border px-3.5 text-sm font-[650] tabular-nums shadow-sm',
              'transition-[background-color,border-color,color,transform] duration-100 ease-[var(--ease-cue)] active:translate-y-px motion-reduce:active:translate-y-0',
              active
                ? 'border-accent-text bg-accent-subtle text-accent-text'
                : 'border-border bg-surface text-fg hover:border-border-hover hover:bg-surface-raised',
            )}
          >
            <Icon size={17} />
            {count > 0 && <span aria-hidden="true">{fmt.compact(count)}</span>}
          </button>
        );
      })}

      {hidden.length > 0 && (
        <DropdownMenu
          label={t.watch.moreReactions}
          align="start"
          trigger={(props) => (
            <button
              {...props}
              type="button"
              aria-label={t.watch.moreReactions}
              title={t.watch.moreReactions}
              className="inline-flex h-[38px] w-[44px] items-center justify-center rounded-full border border-border bg-surface text-fg-muted shadow-sm transition-colors hover:border-border-hover hover:bg-surface-raised hover:text-fg aria-expanded:border-border-hover aria-expanded:text-fg"
            >
              <IconSmilePlus size={17} />
            </button>
          )}
        >
          {hidden.map((key) => {
            const Icon = ICONS[key];
            return (
              <MenuItem key={key} icon={<Icon size={16} />} onSelect={() => toggle(key)} hint={mine.includes(key) ? <IconCheck size={14} /> : undefined}>
                {labels[key]}
              </MenuItem>
            );
          })}
        </DropdownMenu>
      )}
    </div>
  );
}
