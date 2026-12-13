import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssetDetail } from '../lib/types.js';
import { api } from '../lib/api.js';
import { Button, IconCloudUpload, Modal, ModalBody, ModalFooter } from './ui/index.js';
import { useT } from '../lib/i18n/index.js';

const MAX_SIZE = 10_485_760; // 10 MB — matches the API bodyLimit
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPT_ATTR = ACCEPTED.join(',');

interface ThumbnailModalProps {
  open: boolean;
  onClose: () => void;
  asset: AssetDetail;
  onSaved: () => void;
}

/** Mounted only while open, so the picked file never survives a close. */
export function ThumbnailModal({ open, ...props }: ThumbnailModalProps) {
  if (!open) return null;
  return <ThumbnailForm {...props} />;
}

function ThumbnailForm({ onClose, asset, onSaved }: Omit<ThumbnailModalProps, 'open'>) {
  const { t } = useT();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<'upload' | 'reset' | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Revoke the object URL when the local preview changes or the modal unmounts
  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [previewUrl]);

  const selectFile = useCallback((f: File) => {
    if (!ACCEPTED.includes(f.type)) { setError(t.thumbnailModal.errorType); return; }
    if (f.size > MAX_SIZE) { setError(t.thumbnailModal.errorSize); return; }
    setError('');
    setPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(f); });
    setFile(f);
  }, [t]);

  const handleUpload = useCallback(async () => {
    if (!file || busy) return;
    setBusy('upload');
    setError('');
    try {
      await api(`/v1/assets/${asset.id}/thumbnail`, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
        raw: true,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.thumbnailModal.errorUpload);
      setBusy(null);
    }
  }, [file, busy, asset.id, onSaved, onClose, t]);

  const handleReset = useCallback(async () => {
    if (busy) return;
    setBusy('reset');
    setError('');
    try {
      await api(`/v1/assets/${asset.id}/thumbnail`, { method: 'DELETE' });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.thumbnailModal.errorUpload);
      setBusy(null);
    }
  }, [busy, asset.id, onSaved, onClose, t]);

  const displayUrl = previewUrl ?? asset.thumbnailUrl;
  const badge = previewUrl
    ? { label: t.thumbnailModal.newBadge, cls: 'bg-success-solid/15 text-success' }
    : asset.hasCustomThumbnail
      ? { label: t.thumbnailModal.custom, cls: 'bg-accent/15 text-accent-text' }
      : asset.thumbnailUrl
        ? { label: t.thumbnailModal.auto, cls: 'bg-surface-hover/60 text-fg-secondary' }
        : null;

  return (
    <Modal title={t.thumbnailModal.title} description={t.thumbnailModal.description} onClose={onClose} dismissible={!busy}>
      <ModalBody className="space-y-4">

        {/* Current / preview */}
        <div className="relative w-full rounded-xl overflow-hidden bg-background border border-border" style={{ aspectRatio: '16/9' }}>
          {displayUrl ? (
            <img src={displayUrl} alt="" className="absolute inset-0 w-full h-full object-contain" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-fg-faint">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
              </svg>
              <span className="text-xs">{t.thumbnailModal.none}</span>
            </div>
          )}
          {badge && (
            <span className={`absolute top-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur-sm ${badge.cls}`}>
              {badge.label}
            </span>
          )}
        </div>

        {/* Drop zone */}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files[0];
            if (f) selectFile(f);
          }}
          className={`w-full flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-lg border border-dashed transition-colors cursor-pointer ${
            dragOver
              ? 'border-accent bg-accent/5'
              : 'border-border-strong hover:border-border-hover bg-surface-raised/30 hover:bg-surface-raised/50'
          }`}
        >
          <IconCloudUpload size={20} className="text-fg-subtle" />
          <span className="text-sm font-semibold text-fg-secondary">
            {file ? file.name : t.thumbnailModal.dropHint}
          </span>
          <span className="text-xs text-fg-subtle">{t.thumbnailModal.formats}</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) selectFile(f);
            e.target.value = '';
          }}
        />

        {error && <p className="text-sm font-semibold text-danger" role="alert">{error}</p>}
      </ModalBody>
      <ModalFooter className="justify-between">
        {asset.hasCustomThumbnail ? (
          <Button variant="ghost" onClick={handleReset} loading={busy === 'reset'} disabled={busy === 'upload'}>
            {t.thumbnailModal.resetToAuto}
          </Button>
        ) : <span />}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
            {t.common.cancel}
          </Button>
          <Button variant="primary" onClick={handleUpload} loading={busy === 'upload'} disabled={!file || busy === 'reset'}>
            {t.thumbnailModal.setThumbnail}
          </Button>
        </div>
      </ModalFooter>
    </Modal>
  );
}
