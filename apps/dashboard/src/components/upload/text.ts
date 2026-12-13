import { useT } from '../../lib/i18n/index.js';
import type { UploadItem } from './UploadManager.js';

/** Wording shared by the tray and the library cards for an upload in progress. */
export function useUploadText() {
  const { t, fmt } = useT();

  /** "48.2 MB of 320 MB · 12.4 MB/s · 22s left" (speed and time once they are known). */
  const transferLine = (item: Pick<UploadItem, 'loaded' | 'total' | 'bytesPerSecond' | 'secondsLeft'>) => {
    const parts = [t.upload.bytesOf.replace('{loaded}', fmt.fileSize(item.loaded)).replace('{total}', fmt.fileSize(item.total))];
    if (item.bytesPerSecond !== null && item.bytesPerSecond > 0) {
      parts.push(t.upload.speed.replace('{size}', fmt.fileSize(item.bytesPerSecond)));
    }
    if (item.secondsLeft !== null && item.secondsLeft > 0) {
      parts.push(t.upload.timeLeft.replace('{time}', fmt.watchTime(item.secondsLeft)));
    }
    return parts.join(' · ');
  };

  const itemLine = (item: UploadItem): string => {
    switch (item.phase) {
      case 'queued':
        return t.upload.waiting;
      case 'creating':
        return t.upload.preparing;
      case 'uploading':
        return item.total > 0 ? transferLine(item) : t.upload.preparing;
      case 'importing':
        return t.upload.importing;
      case 'starting':
        return t.upload.starting;
      case 'done':
        return item.kind === 'url' ? t.upload.doneImport : t.upload.done;
      case 'error':
        return (item.failedAt === 'process' ? t.upload.processFailed : item.kind === 'url' ? t.upload.importFailed : t.upload.uploadFailed)
          .replace('{reason}', item.error ?? t.common.somethingWentWrong);
    }
  };

  return { itemLine, transferLine };
}
