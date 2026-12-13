import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import type { Asset } from '../../lib/types.js';
import {
  Button,
  IconArrowUpRight,
  IconCheck,
  IconClock,
  IconCloudCheck,
  IconCloudUpload,
  IconFile,
  IconFileWarning,
  ProgressBar,
  StatusBadge,
  cn,
} from '../ui/index.js';
import { useOptionalUploads, type UploadItem } from '../upload/UploadManager.js';
import { useUploadText } from '../upload/text.js';
import { useAssetActions } from './actions.js';
import { canRetryFromSource, estimateProgress, ratchetPercent, type ProgressEstimate } from './processing.js';
import { useAssetProgress } from './queries.js';
import { plural } from './plural.js';

export interface AssetState {
  asset: Asset;
  /** Transcoding estimate (processing only). */
  progress: ProgressEstimate | null;
  /** Percent shown for processing; never lower than one shown before. */
  percent: number | null;
  /** This tab's upload feeding the video, while it runs or after it failed. */
  upload: UploadItem | null;
  canRetry: boolean;
}

/** Everything a card or a row needs to describe where a video stands. */
export function useAssetState(asset: Asset): AssetState {
  const uploads = useOptionalUploads();
  const processing = asset.status === 'processing';
  const { data } = useAssetProgress(asset.id, processing);
  const progress = processing
    ? estimateProgress({
      status: data?.status ?? asset.status,
      currentStep: data?.currentStep,
      renditions: data?.renditions.map((r) => r.quality),
    })
    : null;
  const ratcheted = ratchetPercent(asset.id, asset.status, progress?.percent ?? null);
  // Whole percents, rounded down: the figure is a lower bound everywhere it shows.
  const percent = ratcheted === null ? null : Math.floor(ratcheted);
  const upload = uploads?.forAsset(asset.id) ?? null;
  return {
    asset,
    progress,
    percent,
    upload: upload && upload.phase !== 'done' ? upload : null,
    canRetry: canRetryFromSource(asset),
  };
}

/* ─── Over the poster ──────────────────────────────────────────────────── */

const hatch = 'bg-[repeating-linear-gradient(135deg,var(--hv-surface)_0_10px,color-mix(in_srgb,var(--hv-surface-raised)_55%,var(--hv-surface))_10px_20px)]';

/** The poster's content for a video that is not ready: what is happening and the next step. */
export function PosterState({ state, compact = false }: { state: AssetState; compact?: boolean }) {
  const { t } = useT();
  const { asset, progress, percent, upload, canRetry } = state;
  const { process, pending } = useAssetActions();
  const text = useUploadText();
  const busy = pending.has(asset.id);

  if (upload && (upload.phase === 'uploading' || upload.phase === 'creating' || upload.phase === 'queued')) {
    return (
      <Overlay className={hatch}>
        <Meter label={t.library.uploading} percent={upload.phase === 'uploading' ? upload.percent : null} compact={compact} />
        {!compact && upload.phase === 'uploading' && upload.total > 0 && (
          <p className="mt-2 text-center text-[11px] font-medium text-fg-subtle">{text.transferLine(upload)}</p>
        )}
      </Overlay>
    );
  }

  switch (asset.status) {
    case 'processing':
      return (
        <Overlay className={hatch}>
          <Meter label={phaseLabel(t, progress)} percent={percent} compact={compact} />
          {!compact && progress && (progress.done.length > 0 || progress.current) && (
            <ul aria-label={t.library.renditions} className="mt-3 flex flex-wrap justify-center gap-1">
              {progress.done.map((rung) => (
                <li key={rung} className="inline-flex h-5 items-center gap-1 rounded-xs border border-success-border bg-success-subtle px-1.5 font-mono text-[11px] font-semibold text-success">
                  <IconCheck size={11} />{rung}
                </li>
              ))}
              {progress.current && (
                <li className="inline-flex h-5 items-center gap-1 rounded-xs border border-accent/30 bg-accent-subtle px-1.5 font-mono text-[11px] font-semibold text-accent-text">
                  <span className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse" aria-hidden="true" />
                  {progress.current}
                  <span className="sr-only"> {t.library.inProgress}</span>
                </li>
              )}
            </ul>
          )}
        </Overlay>
      );
    case 'queued':
      return (
        <Overlay className={hatch}>
          <IconClock size={compact ? 18 : 24} className="text-warning" />
          {!compact && <p className="mt-2 text-center text-[13px] font-semibold text-fg-muted">{t.library.queuedHint}</p>}
        </Overlay>
      );
    case 'uploaded':
      return (
        <Overlay className={hatch}>
          <IconCloudCheck size={compact ? 18 : 24} className="text-info" />
          {!compact && (
            upload?.phase === 'starting'
              ? <p className="mt-2 text-center text-[13px] font-semibold text-fg-muted">{t.upload.starting}</p>
              : (
                <Button size="sm" variant="secondary" className="relative z-10 mt-3" loading={busy} onClick={() => void process(asset)}>
                  {t.library.startProcessing}
                </Button>
              )
          )}
        </Overlay>
      );
    case 'error':
      return (
        <Overlay className="bg-danger-subtle">
          <IconFileWarning size={compact ? 18 : 26} className="text-danger" />
          {!compact && (
            <>
              <p className="mt-2 line-clamp-2 max-w-[90%] text-center text-[13px] font-semibold text-danger" title={asset.errorMessage ?? undefined}>
                {asset.errorMessage || t.library.errorUnknown}
              </p>
              {canRetry && (
                <Button size="sm" variant="secondary" className="relative z-10 mt-3" loading={busy} onClick={() => void process(asset)}>
                  {t.library.retry}
                </Button>
              )}
            </>
          )}
        </Overlay>
      );
    case 'created':
      return (
        <Overlay className={hatch}>
          {upload?.phase === 'error' ? <IconCloudUpload size={compact ? 18 : 24} className="text-danger" /> : <IconFile size={compact ? 18 : 24} className="text-fg-muted" />}
          {!compact && (
            <p className="mt-2 max-w-[85%] text-center text-[13px] font-semibold text-fg-muted">
              {upload?.phase === 'error' ? t.library.uploadStopped : t.library.awaitingUpload}
            </p>
          )}
        </Overlay>
      );
    default:
      return null;
  }
}

function Overlay({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('absolute inset-0 flex flex-col items-center justify-center p-3', className)}>{children}</div>;
}

function Meter({ label, percent, compact }: { label: string; percent: number | null; compact: boolean }) {
  return (
    <div className={cn('w-full', compact ? 'px-1' : 'max-w-[70%]')}>
      {!compact && (
        <div className="mb-2 flex items-baseline justify-between gap-2 text-[13px] font-bold text-fg">
          <span className="truncate">{label}</span>
          {percent !== null && <span className="font-mono text-xs tabular-nums">{Math.floor(percent)}%</span>}
        </div>
      )}
      <ProgressBar size="sm" value={percent} showValue={false} aria-label={label} />
    </div>
  );
}

type T = ReturnType<typeof useT>['t'];

function phaseLabel(t: T, progress: ProgressEstimate | null): string {
  switch (progress?.phase) {
    case 'downloading':
      return t.library.phaseDownloading;
    case 'probing':
      return t.library.phaseProbing;
    case 'transcoding':
      return progress.current ? t.library.phaseTranscodingRung.replace('{rung}', progress.current) : t.library.phaseTranscoding;
    case 'thumbnails':
      return t.library.phaseThumbnails;
    case 'uploading':
      return t.library.phasePublishing;
    case 'finalizing':
      return t.library.phaseFinishing;
    default:
      return t.library.phaseStarting;
  }
}

/* ─── Under the title ──────────────────────────────────────────────────── */

/** Status with its icon and word, then the one fact that matters most for that status. */
export function StatusLine({ state, views, className }: { state: AssetState; views: number | undefined; className?: string }) {
  const { t, locale, fmt } = useT();
  const { asset, percent, upload } = state;
  const uploading = upload && (upload.phase === 'uploading' || upload.phase === 'creating' || upload.phase === 'queued');

  if (uploading) {
    return (
      <div className={cn('flex min-w-0 items-center gap-[5px] text-[13px] font-[650] leading-4 text-accent-text', className)}>
        <IconCloudUpload size={14} />
        {t.library.uploading}
        {upload.phase === 'uploading' && (
          <span className="font-mono text-xs font-medium tabular-nums text-fg-subtle"><span aria-hidden="true">· </span>{Math.floor(upload.percent)}%</span>
        )}
      </div>
    );
  }

  let meta: ReactNode = null;
  if (asset.status === 'ready') {
    meta = views === undefined ? fmt.relativeTime(asset.createdAt) : (
      <>
        <span title={t.library.columnViews}>{viewsLabel(locale, views, t, fmt.compact)}</span>
        <span aria-hidden="true"> · </span>
        {fmt.relativeTime(asset.createdAt)}
      </>
    );
  } else if (asset.status === 'error') {
    meta = (
      <Link to={`/videos/${asset.id}`} className="relative z-10 inline-flex items-center gap-0.5 rounded-sm hover:text-fg hover:underline underline-offset-4">
        {t.library.viewDetails}
        <IconArrowUpRight size={13} />
      </Link>
    );
  } else if (asset.status !== 'processing') {
    meta = fmt.relativeTime(asset.createdAt);
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-1.5 text-[13px] text-fg-subtle', className)}>
      <LibraryStatus status={asset.status} percent={percent} />
      {meta && (
        <>
          <span aria-hidden="true">·</span>
          <span className="min-w-0 truncate">{meta}</span>
        </>
      )}
    </div>
  );
}

/**
 * The status word of a card or row. A video whose upload never finished says
 * so ("Waiting for upload") rather than the bare lifecycle word "Created".
 */
export function LibraryStatus({ status, percent, className }: { status: string; percent: number | null; className?: string }) {
  const { t } = useT();
  if (status === 'created') {
    return (
      <span className={cn('inline-flex items-center gap-[5px] whitespace-nowrap text-[13px] font-[650] leading-4 text-fg-muted', className)}>
        <IconFile size={14} />
        {t.library.waitingForUpload}
      </span>
    );
  }
  return <StatusBadge status={status} appearance="inline" percent={status === 'processing' ? percent : undefined} className={className} />;
}

export function viewsLabel(locale: string, views: number, t: T, compact: (n: number) => string): string {
  return plural(locale, views, { one: t.library.views_one, other: t.library.views_other }, compact(views));
}
