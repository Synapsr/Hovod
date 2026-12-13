import { useId, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, ConfirmDialog, IconCloudUpload, IconTrash, useToast } from '../ui/index.js';
import { LOGO_MAX_BYTES, LOGO_TYPES, logoProblem } from './rules.js';

/**
 * The organization logo: replaced or removed right away (not through the save
 * bar), with the places it appears, the accepted formats and the size limit.
 */
export function LogoField({ logoUrl, onChanged }: { logoUrl: string | null; onChanged: () => Promise<void> }) {
  const { t, fmt } = useT();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const maxSize = fmt.fileSize(LOGO_MAX_BYTES);

  const upload = async (file: File) => {
    setError('');
    const problem = logoProblem(file);
    if (problem) {
      setError(problem === 'type' ? t.settings.logoWrongType : t.settings.logoTooLarge.replace('{size}', maxSize));
      return;
    }
    setUploading(true);
    try {
      await api('/v1/settings/logo', { method: 'PUT', body: file, raw: true, headers: { 'Content-Type': file.type }, timeoutMs: 120_000 });
      await onChanged();
      toast({ tone: 'success', title: t.settings.logoUploaded });
    } catch (err) {
      setError(err instanceof Error && err.message ? `${t.settings.failedUploadLogo}: ${err.message}` : t.settings.failedUploadLogo);
    } finally {
      setUploading(false);
    }
  };

  const remove = async () => {
    try {
      await api('/v1/settings/logo', { method: 'DELETE' });
    } catch (err) {
      throw new Error(err instanceof Error && err.message ? `${t.settings.failedRemoveLogo}: ${err.message}` : t.settings.failedRemoveLogo);
    }
    setConfirmRemove(false);
    setError('');
    await onChanged();
    toast({ tone: 'success', title: t.settings.logoRemoved });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-[repeating-conic-gradient(var(--color-surface-raised)_0_25%,var(--color-surface)_0_50%)] bg-[length:12px_12px]">
          {logoUrl ? (
            <img src={logoUrl} alt={t.settings.logoAlt} className="h-full w-full object-contain p-1" />
          ) : (
            <span className="px-1 text-center text-[11px] font-semibold text-fg-subtle">{t.settings.noLogo}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<IconCloudUpload size={16} />}
            loading={uploading}
            onClick={() => inputRef.current?.click()}
            aria-describedby={`${id}-formats`}
          >
            {logoUrl ? t.settings.replaceLogo : t.settings.uploadLogo}
          </Button>
          {logoUrl && (
            <Button variant="ghost" icon={<IconTrash size={16} />} onClick={() => setConfirmRemove(true)} disabled={uploading}>
              {t.settings.removeLogo}
            </Button>
          )}
        </div>
      </div>
      <p id={`${id}-formats`} className="text-xs text-fg-subtle">
        {t.settings.logoFormats.replace('{size}', maxSize)} {t.settings.logoImmediate}
      </p>
      {error && <p role="alert" className="text-xs font-semibold text-danger">{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={LOGO_TYPES.join(',')}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void upload(file);
        }}
      />
      {confirmRemove && (
        <ConfirmDialog
          title={t.settings.removeLogoTitle}
          description={t.settings.removeLogoDesc}
          confirmLabel={t.settings.removeLogo}
          onConfirm={remove}
          onClose={() => setConfirmRemove(false)}
        />
      )}
    </div>
  );
}
