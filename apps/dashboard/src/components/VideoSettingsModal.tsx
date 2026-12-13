import { useCallback, useId, useState } from 'react';
import type { AssetDetail, AssetPublicSettings } from '../lib/types.js';
import { api } from '../lib/api.js';
import { Button, Input, Modal, ModalBody, ModalFooter, Switch } from './ui/index.js';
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
  const descriptionLabelId = useId();

  const hasChanges =
    title !== asset.title ||
    description !== (asset.description ?? '') ||
    allowDownload !== ps.allowDownload ||
    showTranscript !== ps.showTranscript ||
    showChapters !== ps.showChapters ||
    showComments !== (ps.showComments ?? true);

  const handleSave = useCallback(async () => {
    if (!hasChanges || saving || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const body: Record<string, unknown> = {};
      if (title !== asset.title) body.title = title.trim();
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
    <Modal title={t.videoSettings.title} onClose={onClose} dismissible={!saving} size="lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
      >
        <ModalBody className="space-y-5">
          <Input
            label={t.videoSettings.titleLabel}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={255}
            required
          />

          <div>
            <p id={descriptionLabelId} className="mb-1.5 text-sm font-semibold text-fg">{t.videoSettings.description}</p>
            <RichTextEditor
              value={description}
              onChange={setDescription}
              placeholder={t.videoSettings.descriptionPlaceholder}
              maxLength={2000}
              labelledBy={descriptionLabelId}
            />
          </div>

          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-fg">{t.videoSettings.publicPage}</legend>
            <div className="space-y-4">
              <Switch label={t.videoSettings.allowDownload} description={t.videoSettings.allowDownloadDesc} checked={allowDownload} onCheckedChange={setAllowDownload} />
              <Switch label={t.videoSettings.showTranscript} description={t.videoSettings.showTranscriptDesc} checked={showTranscript} onCheckedChange={setShowTranscript} />
              <Switch label={t.videoSettings.showChapters} description={t.videoSettings.showChaptersDesc} checked={showChapters} onCheckedChange={setShowChapters} />
              <Switch label={t.videoSettings.showComments} description={t.videoSettings.showCommentsDesc} checked={showComments} onCheckedChange={setShowComments} />
            </div>
          </fieldset>

          {error && <p className="text-sm font-semibold text-danger" role="alert">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t.common.cancel}</Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!hasChanges || !title.trim()}>
            {t.common.saveChanges}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
