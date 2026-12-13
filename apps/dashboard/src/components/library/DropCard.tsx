import { useT } from '../../lib/i18n/index.js';
import { IconCloudUpload, useToast, cn } from '../ui/index.js';
import { DropZone } from '../upload/DropZone.js';
import { useUploads } from '../upload/UploadManager.js';
import { useDefaultAiOptions } from '../upload/ai-defaults.js';
import { pickVideoFiles } from '../upload/pick-files.js';

/** Adds dropped or picked files straight to the upload queue, with the organization's AI defaults. */
export function useQuickUpload() {
  const { t } = useT();
  const { toast } = useToast();
  const uploads = useUploads();
  const { options } = useDefaultAiOptions();
  return (files: File[]) => {
    const { accepted, rejected } = pickVideoFiles(files, t);
    if (accepted.length > 0) uploads.addFiles(accepted, options);
    if (rejected.length > 0) {
      toast({ title: t.upload.someRejected, description: rejected.join(' '), tone: 'danger' });
    }
  };
}

/** The last tile of a short library: drop files here, or press it to choose them. */
export function DropCard({ layout = 'tile' }: { layout?: 'tile' | 'bar' }) {
  const { t } = useT();
  const upload = useQuickUpload();
  return (
    <DropZone
      onFiles={upload}
      className={cn(
        'rounded-[10px] border border-dashed border-border-strong text-fg-muted transition-colors duration-150 hover:border-fg-subtle hover:bg-surface',
        layout === 'tile' ? 'aspect-video' : 'h-20',
      )}
      draggingClassName="border-accent bg-accent-subtle text-accent-text"
    >
      {({ dragging, browse }) => (
        <button
          type="button"
          onClick={browse}
          className={cn(
            'flex h-full w-full items-center justify-center gap-x-3 gap-y-1 rounded-[10px] px-4 text-center',
            layout === 'tile' ? 'flex-col' : 'flex-row',
          )}
        >
          <IconCloudUpload size={layout === 'tile' ? 24 : 20} className={dragging ? 'text-accent-text' : 'text-fg-muted'} />
          <span className="flex flex-col">
            <span className="text-sm font-bold text-fg">{dragging ? t.upload.dropNow : t.library.dropTitle}</span>
            <span className="text-[13px] text-fg-subtle">{t.library.dropHint}</span>
          </span>
        </button>
      )}
    </DropZone>
  );
}
