import { MAX_UPLOAD_LABEL, validateVideoFile } from '../../lib/upload.js';
import type { Translations } from '../../lib/i18n/index.js';
import type { FileToUpload } from './UploadManager.js';

/** The title a file starts with: its name without the extension. */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[^/.]+$/, '').trim() || name;
}

/** Splits picked or dropped files into acceptable videos and one message per refused file. */
export function pickVideoFiles(list: FileList | File[], t: Translations): { accepted: FileToUpload[]; rejected: string[] } {
  const accepted: FileToUpload[] = [];
  const rejected: string[] = [];
  for (const file of Array.from(list)) {
    const reason = validateVideoFile(file);
    if (reason === 'type') rejected.push(t.upload.rejectedType.replace('{name}', file.name));
    else if (reason === 'size') rejected.push(t.upload.rejectedSize.replace('{name}', file.name).replace('{max}', MAX_UPLOAD_LABEL));
    else accepted.push({ file, title: titleFromFileName(file.name) });
  }
  return { accepted, rejected };
}
