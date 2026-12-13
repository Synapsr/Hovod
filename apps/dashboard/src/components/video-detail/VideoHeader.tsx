import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AssetDetail } from '../../lib/types.js';
import { api, ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import type { Translations } from '../../lib/i18n/index.js';
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  IconButton,
  IconChevronRight,
  IconEllipsis,
  IconPencil,
  IconSettings,
  IconShare,
  IconTrash,
  Input,
  MenuItem,
  MenuLinkItem,
  MenuSeparator,
  StatusBadge,
  useToast,
} from '../ui/index.js';
import { ShareModal } from '../ShareModal.js';
import { VideoSettingsModal } from '../VideoSettingsModal.js';
import { assetKey, useUpdateAsset } from './data.js';
import { DownloadMenu } from './DownloadMenu.js';
import { IconArrowLeft, IconExternalLink, IconImage } from './icons.js';
import { LEAVE_WITHOUT_ASKING } from './leave.js';

/** A delete the API refused, in words the person can act on. */
export function deleteErrorMessage(err: unknown, t: Translations): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return t.videoDetail.deleteBusy;
    if (err.status === 502) return t.videoDetail.deleteStorageFailed;
    if (err.status === 404) return t.videoDetail.deleteGone;
    if (err.message) return err.message;
  }
  return t.videoDetail.deleteFailed;
}

interface VideoHeaderProps {
  asset: AssetDetail;
  manifestUrl: string;
  /** Opens the thumbnail dialog (also reachable from the Overview tab). */
  onChangeThumbnail: () => void;
}

export function VideoHeader({ asset, manifestUrl, onChangeThumbnail }: VideoHeaderProps) {
  const { t } = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const ready = asset.status === 'ready' && !!asset.playbackId;

  const deleteVideo = async () => {
    try {
      await api(`/v1/assets/${asset.id}`, { method: 'DELETE' });
    } catch (err) {
      throw new Error(deleteErrorMessage(err, t));
    }
    queryClient.removeQueries({ queryKey: assetKey(asset.id) });
    queryClient.invalidateQueries({ queryKey: ['assets'] });
    toast({ title: t.videoDetail.deleted, tone: 'success' });
    // The video and its edits are gone: nothing left to confirm.
    navigate('/videos', { state: LEAVE_WITHOUT_ASKING });
  };

  return (
    <header className="mb-6">
      <nav aria-label={t.videoDetail.breadcrumb} className="mb-4">
        <ol className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
          <li className="shrink-0">
            <Link
              to="/videos"
              className="inline-flex items-center gap-2 rounded-sm text-fg-muted transition-colors hover:text-fg"
            >
              <IconArrowLeft size={16} />
              {t.nav.videos}
            </Link>
          </li>
          <li aria-hidden="true" className="text-fg-faint"><IconChevronRight size={14} /></li>
          <li aria-current="page" className="min-w-0 truncate text-fg-secondary">{t.videoDetail.videoDetails}</li>
        </ol>
      </nav>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <TitleBlock asset={asset} />

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:pt-0.5">
          {ready && (
            <Button variant="primary" icon={<IconShare size={16} />} onClick={() => setShareOpen(true)}>
              {t.videoDetail.share}
            </Button>
          )}
          {ready && <DownloadMenu asset={asset} />}
          <DropdownMenu
            align="end"
            label={t.ui.moreActions}
            trigger={(props) => (
              <IconButton {...props} variant="secondary" label={t.ui.moreActions} icon={<IconEllipsis size={18} />} />
            )}
          >
            {ready && (
              <MenuLinkItem href={`/watch/${asset.playbackId}`} external icon={<IconExternalLink size={16} />}>
                {t.videoDetail.viewPage}
              </MenuLinkItem>
            )}
            {ready && (
              <MenuItem icon={<IconImage size={16} />} onSelect={onChangeThumbnail}>
                {t.videoDetail.changeThumbnail}
              </MenuItem>
            )}
            <MenuItem icon={<IconSettings size={16} />} onSelect={() => setSettingsOpen(true)}>
              {t.videoDetail.videoSettings}
            </MenuItem>
            <MenuSeparator />
            <MenuItem tone="danger" icon={<IconTrash size={16} />} onSelect={() => setDeleteOpen(true)}>
              {t.videoDetail.deleteVideo}
            </MenuItem>
          </DropdownMenu>
        </div>
      </div>

      {ready && shareOpen && (
        <ShareModal open onClose={() => setShareOpen(false)} asset={asset} manifest={manifestUrl} />
      )}
      {settingsOpen && (
        <VideoSettingsModal
          open
          onClose={() => setSettingsOpen(false)}
          asset={asset}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: assetKey(asset.id) });
            queryClient.invalidateQueries({ queryKey: ['playback-info'] });
          }}
        />
      )}
      {deleteOpen && (
        <ConfirmDialog
          title={t.videoDetail.deleteTitle}
          description={t.videoDetail.deleteDescription.replace('{title}', asset.title)}
          confirmLabel={t.videoDetail.deleteVideo}
          onConfirm={deleteVideo}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </header>
  );
}

/* ─── Title with an explicit edit button ─────────────────── */

function TitleBlock({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const update = useUpdateAsset(asset.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(asset.title);
  const [error, setError] = useState('');
  const editButtonRef = useRef<HTMLButtonElement>(null);

  const start = () => {
    setDraft(asset.title);
    setError('');
    update.reset();
    setEditing(true);
  };

  const stop = () => {
    setEditing(false);
    setError('');
    // Back to the button that opened the editor.
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = draft.trim();
    if (!next) {
      setError(t.videoDetail.titleRequired);
      return;
    }
    if (next === asset.title) {
      stop();
      return;
    }
    update.mutate({ title: next }, {
      onSuccess: stop,
      onError: (err) => setError(err instanceof Error && err.message ? err.message : t.videoDetail.saveFailed),
    });
  };

  if (editing) {
    return (
      <form onSubmit={submit} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
        <Input
          aria-label={t.videoDetail.titleLabel}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              stop();
            }
          }}
          maxLength={255}
          error={error || undefined}
          disabled={update.isPending}
          autoFocus
          className="text-base font-semibold"
        />
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="submit" variant="primary" loading={update.isPending}>{t.common.save}</Button>
          <Button variant="ghost" onClick={stop} disabled={update.isPending}>{t.common.cancel}</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="min-w-0 break-words text-[26px] font-[750] leading-8 tracking-[-0.04em] text-fg sm:text-[28px]">
        {asset.title}
      </h1>
      <div className="flex items-center gap-2">
        <IconButton
          ref={editButtonRef}
          size="sm"
          label={t.videoDetail.editTitle}
          icon={<IconPencil size={15} />}
          onClick={start}
        />
        <StatusBadge status={asset.status} />
      </div>
    </div>
  );
}
