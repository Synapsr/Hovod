import { useState, type ReactNode } from 'react';
import type { AssetDetail } from '../../lib/types.js';
import { formatTime } from '../../lib/helpers.js';
import { useT } from '../../lib/i18n/index.js';
import { IconButton, IconCheck, IconCircleCheck, IconCopy, copyText, useToast } from '../ui/index.js';
import { qualityGroups } from './media.js';

/** Leader's inspector: the facts about the file, then the ladder of renditions. */
export function DetailsCard({ asset }: { asset: AssetDetail }) {
  const { t, fmt } = useT();
  const qualities = qualityGroups(asset.renditions);
  const top = qualities[0];
  // A codec is published in every quality or not at all.
  const codecs = top?.codecs ?? [];
  const sourceLabel = asset.sourceType === 'url' ? t.videoDetail.urlImport : t.videoDetail.directUpload;
  const language = asset.aiJob?.language;

  return (
    <section aria-labelledby="video-details-title" className="rounded-lg border border-border bg-surface px-5 py-5">
      <h2 id="video-details-title" className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.videoDetails}</h2>
      <dl className="mt-3 divide-y divide-border/60 text-[13px]">
        <Row label={t.videoDetail.duration}>
          <span className="font-mono tabular-nums">{asset.durationSec ? formatTime(asset.durationSec) : '—'}</span>
        </Row>
        <Row label={t.videoDetail.resolution}>
          <span className="font-mono tabular-nums">{top ? `${top.width} × ${top.height}` : '—'}</span>
        </Row>
        {typeof asset.storageBytes === 'number' && asset.storageBytes > 0 && (
          <Row label={t.videoDetail.storage}>
            <span className="font-mono tabular-nums">{fmt.fileSize(asset.storageBytes)}</span>
          </Row>
        )}
        <Row label={t.videoDetail.created}>{fmt.date(asset.createdAt, { year: 'numeric', month: 'short', day: 'numeric' })}</Row>
        <Row label={t.videoDetail.source}>{sourceLabel}</Row>
        {language && (
          <Row label={t.videoDetail.language}>
            {t.languages[language as keyof typeof t.languages] ?? language}
          </Row>
        )}
        {asset.playbackId && (
          <Row label={t.videoDetail.playbackId}>
            <span className="flex min-w-0 items-center justify-end gap-1">
              <span className="truncate font-mono text-[12.5px]">{asset.playbackId}</span>
              <CopyIcon value={asset.playbackId} label={t.videoDetail.copyPlaybackId} />
            </span>
          </Row>
        )}
      </dl>

      <div className="mt-4 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.renditions}</h3>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-subtle">
            {['HLS', ...codecs].join(' · ')}
          </span>
        </div>
        {qualities.length === 0 ? (
          <p className="mt-3 text-[13px] text-fg-subtle">
            {asset.status === 'queued' || asset.status === 'processing' ? t.videoDetail.renditionsPending : t.videoDetail.renditionsNone}
          </p>
        ) : (
          <ul className="mt-2 text-[13px]">
            {qualities.map((q) => (
              <li key={q.quality} className="flex items-center gap-3 py-2">
                <span className="w-12 shrink-0 font-bold text-fg">{q.quality}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] tabular-nums text-fg-muted">{q.width} × {q.height}</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-success">
                  <IconCircleCheck size={14} />
                  {t.status.ready}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold text-fg">{children}</dd>
    </div>
  );
}

/** Small copy button with a toast, for values shown inline. */
export function CopyIcon({ value, label }: { value: string; label: string }) {
  const { t } = useT();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      size="sm"
      label={label}
      className="h-7 w-7"
      icon={copied ? <IconCheck size={14} className="text-success" /> : <IconCopy size={14} />}
      onClick={async () => {
        const ok = await copyText(value);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }
        toast({ title: ok ? t.ui.copiedToClipboard : t.ui.copyFailed, tone: ok ? 'success' : 'danger', duration: 2500 });
      }}
    />
  );
}
