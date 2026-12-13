import { useMemo, useState } from 'react';
import { Button, Checkbox, CopyField, Modal } from '../ui/index.js';
import { useT } from '../../lib/i18n/index.js';
import { formatTime } from '../../lib/helpers.js';
import { fill } from './player-strings.js';
import { IconShare2 } from './icons.js';

interface ShareDialogProps {
  playbackId: string;
  title: string;
  /** Where the viewer is in the video when opening the dialog (seconds). */
  currentTime: number;
  /** Width / height of the video, for the embed snippet. */
  aspectRatio: number;
  onClose: () => void;
}

function ratioText(ratio: number): string {
  if (Math.abs(ratio - 16 / 9) < 0.01) return '16/9';
  if (Math.abs(ratio - 9 / 16) < 0.01) return '9/16';
  if (Math.abs(ratio - 4 / 3) < 0.01) return '4/3';
  if (Math.abs(ratio - 1) < 0.01) return '1/1';
  return String(Math.round(ratio * 1000) / 1000);
}

/** Link to this page (optionally at the current moment) and the embed snippet. */
export function ShareDialog({ playbackId, title, currentTime, aspectRatio, onClose }: ShareDialogProps) {
  const { t } = useT();
  const at = Math.floor(currentTime);
  const [startHere, setStartHere] = useState(false);
  const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const { link, embed } = useMemo(() => {
    const origin = window.location.origin;
    const query = startHere && at > 0 ? `?t=${at}` : '';
    const page = `${origin}/watch/${encodeURIComponent(playbackId)}${query}`;
    const escapedTitle = title.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const snippet =
      `<iframe src="${origin}/embed/${encodeURIComponent(playbackId)}${query}" title="${escapedTitle}" ` +
      `style="aspect-ratio:${ratioText(aspectRatio)};width:100%;border:0" ` +
      'allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
    return { link: page, embed: snippet };
  }, [playbackId, title, aspectRatio, startHere, at]);

  return (
    <Modal title={t.watch.shareTitle} onClose={onClose} size="md">
      <div className="flex flex-col gap-4 px-6 pb-6 pt-4">
        <CopyField label={t.watch.shareLink} value={link} />
        {at > 0 && (
          <Checkbox
            label={fill(t.watch.shareStartAt, { time: formatTime(at) })}
            checked={startHere}
            onChange={(e) => setStartHere(e.target.checked)}
          />
        )}
        <CopyField label={t.watch.shareEmbed} value={embed} />
        {canShareNatively && (
          <div>
            <Button
              icon={<IconShare2 size={16} />}
              onClick={() => { void navigator.share({ title, url: link }).catch(() => {}); }}
            >
              {t.watch.shareNative}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
