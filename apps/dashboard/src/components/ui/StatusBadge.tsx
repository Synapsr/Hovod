import type { ReactNode } from 'react';
import { cn } from './cn.js';
import { IconCircleAlert, IconCircleCheck, IconClock, IconCloudCheck, IconFile, IconLoader, IconTrash, type IconComponent } from './icons.js';
import { useT } from '../../lib/i18n/index.js';

type Status = 'created' | 'uploaded' | 'queued' | 'processing' | 'ready' | 'error' | 'deleted';

/** Asset lifecycle: each state has a colour, a symbol and a word. Never colour alone. */
const STATUS: Record<Status, { Icon: IconComponent; text: string; pill: string }> = {
  created: { Icon: IconFile, text: 'text-fg-muted', pill: 'bg-surface-raised border-border' },
  uploaded: { Icon: IconCloudCheck, text: 'text-info', pill: 'bg-info-subtle border-info-border' },
  queued: { Icon: IconClock, text: 'text-warning', pill: 'bg-warning-subtle border-warning-border' },
  processing: { Icon: IconLoader, text: 'text-accent-text', pill: 'bg-accent-subtle border-accent/25' },
  ready: { Icon: IconCircleCheck, text: 'text-success', pill: 'bg-success-subtle border-success-border' },
  error: { Icon: IconCircleAlert, text: 'text-danger', pill: 'bg-danger-subtle border-danger-border' },
  deleted: { Icon: IconTrash, text: 'text-fg-subtle', pill: 'bg-surface-raised border-border' },
};

export interface StatusBadgeProps {
  status: string;
  /** Processing progress, 0–100, shown after the label. */
  percent?: number | null;
  /** Error reason, shown after the label. */
  reason?: ReactNode;
  /** `inline`: icon and words in the text flow (cards). `pill`: tinted chip (headers). */
  appearance?: 'inline' | 'pill';
  className?: string;
}

export function StatusBadge({ status, percent, reason, appearance = 'pill', className }: StatusBadgeProps) {
  const { t } = useT();
  const key = (status in STATUS ? status : 'created') as Status;
  const { Icon, text, pill } = STATUS[key];
  const label = t.status[key] ?? status;
  const showPercent = key === 'processing' && typeof percent === 'number' && Number.isFinite(percent);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-[5px] whitespace-nowrap text-[13px] font-[650] leading-4',
        text,
        appearance === 'pill' && cn('h-6 rounded-full border px-2', pill),
        className,
      )}
    >
      <Icon size={14} className={key === 'processing' ? 'motion-safe:animate-[spin_2.4s_linear_infinite]' : undefined} />
      {label}
      {showPercent && (
        <span className="font-mono text-xs font-medium tabular-nums text-fg-subtle">
          <span aria-hidden="true">· </span>{Math.round(Math.min(100, Math.max(0, percent)))}%
        </span>
      )}
      {key === 'error' && reason && (
        <span className="font-medium text-fg-subtle"><span aria-hidden="true">· </span>{reason}</span>
      )}
    </span>
  );
}
