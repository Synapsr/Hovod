import { useCallback, useState } from 'react';
import type { AssetDetail, AssetPublicSettings } from '../lib/types.js';
import { api } from '../lib/api.js';
import { Modal } from './ui/index.js';
import { RichTextEditor } from './RichTextEditor.js';
import { useT } from '../lib/i18n/index.js';

const DEFAULT_SETTINGS: AssetPublicSettings = {
  allowDownload: false,
  showTranscript: true,
  showChapters: true,
  showComments: true,
};

interface VideoSettingsModalProps {
  open: boolean;
  onClose: () => void;
  asset: AssetDetail;
  onSaved: () => void;
}

/**
 * Only the inner form holds draft state, and it is mounted exclusively while
 * the modal is open — so reopening always reseeds from the current asset
 * instead of resurrecting a stale draft.
 */
export function VideoSettingsModal({ open, ...props }: VideoSettingsModalProps) {
  if (!open) return null;
  return <VideoSettingsForm {...props} />;
}

function VideoSettingsForm({ onClose, asset, onSaved }: Omit<VideoSettingsModalProps, 'open'>) {
  const { t } = useT();
  const ps = asset.publicSettings ?? DEFAULT_SETTINGS;

  const [title, setTitle] = useState(asset.title);
  const [description, setDescription] = useState(asset.description ?? '');
  const [allowDownload, setAllowDownload] = useState(ps.allowDownload);
  const [showTranscript, setShowTranscript] = useState(ps.showTranscript);
  const [showChapters, setShowChapters] = useState(ps.showChapters);
  const [showComments, setShowComments] = useState(ps.showComments ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const hasChanges =
    title !== asset.title ||
    description !== (asset.description ?? '') ||
    allowDownload !== ps.allowDownload ||
    showTranscript !== ps.showTranscript ||
    showChapters !== ps.showChapters ||
    showComments !== (ps.showComments ?? true);

  const handleSave = useCallback(async () => {
    if (!hasChanges || saving) return;
    setSaving(true);
    setError('');
    try {
      const body: Record<string, unknown> = {};
      if (title !== asset.title) body.title = title;
      if (description !== (asset.description ?? '')) body.description = description;
      if (
        allowDownload !== ps.allowDownload ||
        showTranscript !== ps.showTranscript ||
        showChapters !== ps.showChapters ||
        showComments !== (ps.showComments ?? true)
      ) {
        body.publicSettings = { allowDownload, showTranscript, showChapters, showComments };
      }
      await api(`/v1/assets/${asset.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      setSaving(false);
    }
  }, [hasChanges, saving, title, description, asset, allowDownload, showTranscript, showChapters, showComments, ps, onSaved, onClose, t]);

  return (
    <Modal title={t.videoSettings.title} onClose={onClose} dismissible={!saving}>
      <div className="px-6 py-5 space-y-5">
        {/* Title */}
        <div>
          <label className="block text-xs font-medium text-fg-muted mb-2" htmlFor="video-settings-title">
            {t.videoSettings.titleLabel}
          </label>
          <input
            id="video-settings-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full h-9 px-3 text-sm bg-surface-raised/60 border border-border-strong rounded-lg text-fg placeholder-fg-subtle outline-none focus:border-focus-ring transition-colors"
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-medium text-fg-muted mb-2">{t.videoSettings.description}</label>
          <RichTextEditor
            value={description}
            onChange={setDescription}
            placeholder={t.videoSettings.descriptionPlaceholder}
            maxLength={2000}
          />
        </div>

        {/* Public page settings */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-fg-subtle">
              <circle cx="12" cy="12" r="10" />
              <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span className="text-xs font-medium text-fg-muted">{t.videoSettings.publicPage}</span>
          </div>
          <div className="space-y-1">
            <SettingsToggle
              label={t.videoSettings.allowDownload}
              description={t.videoSettings.allowDownloadDesc}
              checked={allowDownload}
              onChange={setAllowDownload}
            />
            <SettingsToggle
              label={t.videoSettings.showTranscript}
              description={t.videoSettings.showTranscriptDesc}
              checked={showTranscript}
              onChange={setShowTranscript}
            />
            <SettingsToggle
              label={t.videoSettings.showChapters}
              description={t.videoSettings.showChaptersDesc}
              checked={showChapters}
              onChange={setShowChapters}
            />
            <SettingsToggle
              label={t.videoSettings.showComments}
              description={t.videoSettings.showCommentsDesc}
              checked={showComments}
              onChange={setShowComments}
            />
          </div>
        </div>

        {/* Error */}
        {error && <p className="text-xs text-danger" role="alert">{error}</p>}

        {/* Save */}
        <div className="flex justify-end">
          <button
            onClick={handleSave}
            disabled={!hasChanges || saving}
            className="h-9 px-4 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {saving ? t.common.saving : t.common.saveChanges}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Toggle sub-component ─────────────────────────────────── */

function SettingsToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 p-3 rounded-lg hover:bg-surface-raised/40 transition-colors text-left"
    >
      <div className="min-w-0">
        <p className="text-sm text-fg">{label}</p>
        <p className="text-xs text-fg-subtle mt-0.5">{description}</p>
      </div>
      <div
        aria-hidden="true"
        className={`relative shrink-0 w-9 h-5 rounded-full transition-colors ${
          checked ? 'bg-accent' : 'bg-border-strong'
        }`}
      >
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${
          checked ? 'translate-x-4 bg-accent-foreground' : 'bg-control-knob'
        }`} />
      </div>
    </button>
  );
}
