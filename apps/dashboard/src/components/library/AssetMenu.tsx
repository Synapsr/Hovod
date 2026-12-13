import { useNavigate } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import type { Asset } from '../../lib/types.js';
import {
  DropdownMenu,
  IconArrowUpRight,
  IconCopy,
  IconEllipsis,
  IconShare,
  IconTrash,
  IconVideo,
  MenuItem,
  MenuSeparator,
  buttonClasses,
  cn,
} from '../ui/index.js';
import { useAssetActions } from './actions.js';

/** The "…" menu of a video: open, copy what is shared, delete (after confirmation). */
export function AssetMenu({ asset, className }: { asset: Asset; className?: string }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { copyShareLink, copyPlaybackId, requestDelete } = useAssetActions();
  const ready = asset.status === 'ready';

  return (
    <DropdownMenu
      align="end"
      label={t.library.actionsFor.replace('{title}', asset.title)}
      trigger={(props, { open }) => (
        <button
          type="button"
          {...props}
          aria-label={t.library.actionsFor.replace('{title}', asset.title)}
          className={buttonClasses({ variant: 'ghost', size: 'sm', className: cn('relative z-10 w-8 px-0', open && 'bg-surface-raised text-fg', className) })}
        >
          <IconEllipsis size={18} />
        </button>
      )}
    >
      <MenuItem icon={<IconVideo size={16} />} onSelect={() => navigate(`/videos/${asset.id}`)}>{t.library.open}</MenuItem>
      {ready && (
        <MenuItem icon={<IconArrowUpRight size={16} />} onSelect={() => window.open(`/watch/${asset.playbackId}`, '_blank', 'noopener,noreferrer')}>
          {t.library.openWatchPage}
        </MenuItem>
      )}
      <MenuSeparator />
      <MenuItem icon={<IconShare size={16} />} disabled={!ready} onSelect={() => copyShareLink(asset)} hint={ready ? undefined : t.library.afterReady}>
        {t.library.copyShareLink}
      </MenuItem>
      <MenuItem icon={<IconCopy size={16} />} onSelect={() => copyPlaybackId(asset)}>{t.library.copyPlaybackId}</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<IconTrash size={16} />} tone="danger" onSelect={() => requestDelete(asset)}>{t.library.delete}</MenuItem>
    </DropdownMenu>
  );
}
