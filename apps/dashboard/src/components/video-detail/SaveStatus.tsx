import { cn, IconCheck, IconCircleAlert, Spinner } from '../ui/index.js';
import { useT } from '../../lib/i18n/index.js';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/** One line next to a Save button saying where the edit stands (announced politely). */
export function SaveStatus({ state, error, className }: { state: SaveState; error?: string | null; className?: string }) {
  const { t } = useT();
  return (
    <p role="status" aria-live="polite" className={cn('inline-flex min-h-5 items-center gap-1.5 text-xs font-semibold', className)}>
      {state === 'dirty' && <span className="text-warning">{t.videoDetail.unsavedChanges}</span>}
      {state === 'saving' && (
        <span className="inline-flex items-center gap-1.5 text-fg-muted"><Spinner size={12} />{t.common.saving}</span>
      )}
      {state === 'saved' && (
        <span className="inline-flex items-center gap-1 text-success"><IconCheck size={14} />{t.videoDetail.saved}</span>
      )}
      {state === 'error' && (
        <span className="inline-flex items-center gap-1 text-danger"><IconCircleAlert size={14} />{error || t.videoDetail.saveFailed}</span>
      )}
    </p>
  );
}
