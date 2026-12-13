import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AssetDetail } from '../../lib/types.js';
import { api } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { Button, DropdownMenu, IconChevronDown, IconDownload, IconFile, IconVideo, MenuItem, useToast } from '../ui/index.js';
import { sortedRenditions } from './media.js';

interface DownloadInfo {
  downloadUrl: string;
  fileSizeBytes: number | null;
}

/**
 * The original file, and the MP4 the worker remuxes from the highest rung
 * (one file per video: older videos may still carry one per quality, the API
 * picks whichever exists). Links are presigned for an hour, so they are asked
 * for when chosen.
 */
export function DownloadMenu({ asset }: { asset: AssetDetail }) {
  const { t, fmt } = useT();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const top = sortedRenditions(asset.renditions)[0];

  const original = useQuery({
    queryKey: ['asset-download', asset.id],
    queryFn: () => api<DownloadInfo>(`/v1/assets/${asset.id}/download`),
    enabled: open,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const start = async (quality?: string) => {
    try {
      const info = quality
        ? await api<DownloadInfo>(`/v1/assets/${asset.id}/download?quality=${encodeURIComponent(quality)}`)
        : original.data ?? await api<DownloadInfo>(`/v1/assets/${asset.id}/download`);
      // The link answers with `Content-Disposition: attachment`: the page stays, the file downloads.
      const link = document.createElement('a');
      link.href = info.downloadUrl;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      toast({
        tone: 'danger',
        title: t.videoDetail.downloadFailed,
        description: err instanceof Error && err.message ? err.message : undefined,
      });
    }
  };

  const originalSize = original.data?.fileSizeBytes ? fmt.fileSize(original.data.fileSizeBytes) : original.isPending ? '…' : '';

  return (
    <DropdownMenu
      align="end"
      label={t.common.download}
      onOpenChange={setOpen}
      trigger={(props, state) => (
        <Button
          {...props}
          variant="secondary"
          icon={<IconDownload size={16} />}
          trailingIcon={<IconChevronDown size={14} className={state.open ? 'rotate-180' : undefined} />}
        >
          {t.common.download}
        </Button>
      )}
    >
      <MenuItem icon={<IconFile size={16} />} hint={originalSize} onSelect={() => void start()}>
        {t.videoDetail.originalFile}
      </MenuItem>
      {top && (
        <MenuItem icon={<IconVideo size={16} />} hint={top.quality} onSelect={() => void start(top.quality)}>
          {t.videoDetail.mp4Download}
        </MenuItem>
      )}
    </DropdownMenu>
  );
}
