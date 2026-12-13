import { useId, useState, type ReactNode, type RefObject } from 'react';
import type { AssetDetail, PlaybackData } from '../../lib/types.js';
import { ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import { useSettings } from '../../lib/settings-context.js';
import { useServerConfig } from '../../lib/server-config.js';
import { Player } from '../Player.js';
import {
  Button,
  IconCheck,
  IconCopy,
  copyText,
  IconChevronRight,
  IconCircleAlert,
  IconCircleCheck,
  IconClock,
  IconCloudCheck,
  IconFile,
  Skeleton,
  Spinner,
  cn,
} from '../ui/index.js';
import { useProcessAsset } from './data.js';
import { processingLadder, videoAspect, type StepKey } from './media.js';
import { IconCircle, IconPlay, IconRotate } from './icons.js';

/** The tallest the player gets: a vertical video is narrowed, never cropped. */
const MAX_PLAYER_HEIGHT = 'min(70vh, 720px)';

interface VideoStageProps {
  asset: AssetDetail;
  playback: PlaybackData | undefined;
  playbackError: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Bumped after a caption edit so the player reloads the subtitles file. */
  subtitlesVersion: number;
  /** Bumped after a thumbnail change so the poster is read again. */
  posterVersion: number;
}

/** The player once the video is ready, otherwise the state of its processing. */
export function VideoStage({ asset, playback, playbackError, videoRef, subtitlesVersion, posterVersion }: VideoStageProps) {
  const { t } = useT();
  const { settings } = useSettings();
  const aspect = videoAspect(asset.renditions);

  if (asset.status !== 'ready') return <StatusPanel asset={asset} />;

  if (playbackError) {
    return (
      <StageFrame>
        <IconCircleAlert size={28} className="text-danger" />
        <p className="text-sm font-semibold text-fg">{t.videoDetail.playerUnavailable}</p>
      </StageFrame>
    );
  }

  if (!playback) {
    return <Skeleton className="aspect-video w-full rounded-lg" />;
  }

  const ratio = aspect?.ratio ?? 16 / 9;
  const bust = (url: string | null | undefined, v: number) => (url && v ? `${url}${url.includes('?') ? '&' : '?'}v=${v}` : url ?? undefined);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-black">
      {/* Narrowed to the height cap, so a vertical video keeps its shape. */}
      <div className="mx-auto" style={{ width: `min(100%, calc(${MAX_PLAYER_HEIGHT} * ${ratio}))` }}>
        <Player
          url={playback.manifestUrl}
          thumbnailVttUrl={playback.thumbnailVttUrl}
          poster={bust(playback.thumbnailUrl ?? asset.thumbnailUrl, posterVersion)}
          accentColor={playback.settings?.primaryColor ?? settings.primaryColor}
          playbackId={asset.playbackId}
          playerType="dashboard"
          owner
          subtitlesUrl={bust(playback.ai?.subtitlesUrl, subtitlesVersion)}
          externalVideoRef={videoRef}
          aspectRatio={ratio}
        />
      </div>
    </div>
  );
}

function StageFrame({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'danger'; className?: string }) {
  return (
    <div
      className={cn(
        'flex min-h-[260px] w-full flex-col items-center justify-center gap-3 rounded-lg border px-6 py-10 text-center sm:aspect-video sm:min-h-0',
        tone === 'danger' ? 'border-danger-border bg-danger-subtle' : 'border-border bg-surface',
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ─── Not ready: what is happening and what to do ────────── */

function StatusPanel({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const { config } = useServerConfig();
  const { settings } = useSettings();
  const process = useProcessAsset(asset.id);
  const processError = process.error instanceof ApiError && process.error.status === 409
    ? t.videoDetail.processConflict
    : process.error instanceof Error ? process.error.message || t.videoDetail.retryFailed : null;

  const start = () => {
    // The organization's AI defaults (Settings), when the server offers AI.
    const aiOptions = {
      transcription: settings.aiAutoTranscribe || settings.aiAutoChapter,
      subtitles: settings.aiAutoTranscribe,
      chapters: settings.aiAutoChapter,
    };
    process.mutate(config?.aiAvailable ? { aiOptions } : undefined);
  };

  if (asset.status === 'uploaded') {
    return (
      <StageFrame>
        <IconCloudCheck size={30} className="text-info" />
        <div>
          <p className="text-[15px] font-bold text-fg">{t.videoDetail.uploadedTitle}</p>
          <p className="mt-1 max-w-sm text-sm text-fg-muted">{t.videoDetail.uploadedBody}</p>
        </div>
        <Button variant="primary" icon={<IconPlay size={14} />} loading={process.isPending} onClick={start} className="mt-1">
          {t.videoDetail.startProcessing}
        </Button>
        {processError && <p role="alert" className="text-sm font-semibold text-danger">{processError}</p>}
      </StageFrame>
    );
  }

  if (asset.status === 'error') {
    return <ErrorPanel asset={asset} onRetry={start} retrying={process.isPending} retryError={processError} />;
  }

  if (asset.status === 'queued' || asset.status === 'processing') {
    return <ProcessingPanel asset={asset} />;
  }

  // created: waiting for the file
  return (
    <StageFrame>
      <IconFile size={30} className="text-fg-muted" />
      <div>
        <p className="text-[15px] font-bold text-fg">{t.videoDetail.waitingForUpload}</p>
        <p className="mt-1 max-w-sm text-sm text-fg-muted">{t.videoDetail.notProcessed}</p>
      </div>
    </StageFrame>
  );
}

function ErrorPanel({ asset, onRetry, retrying, retryError }: { asset: AssetDetail; onRetry: () => void; retrying: boolean; retryError: string | null }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const logId = useId();
  return (
    <StageFrame tone="danger" className="sm:aspect-auto sm:min-h-[320px]">
      <IconCircleAlert size={30} className="text-danger" />
      <div>
        <p className="text-[15px] font-bold text-fg">{t.videoDetail.transcodingFailed}</p>
        <p className="mt-1 max-w-md text-sm text-fg-muted">{t.videoDetail.errorHelp}</p>
      </div>
      <Button variant="primary" icon={<IconRotate size={14} />} loading={retrying} onClick={onRetry}>
        {t.videoDetail.retryProcessing}
      </Button>
      {retryError && <p role="alert" className="text-sm font-semibold text-danger">{retryError}</p>}
      {asset.errorMessage && (
        <div className="w-full max-w-xl text-left">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={logId}
            onClick={() => setOpen(!open)}
            className="mx-auto flex items-center gap-1.5 rounded-sm text-[13px] font-semibold text-fg-muted transition-colors hover:text-fg"
          >
            <IconChevronRight size={14} className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-90')} />
            {t.videoDetail.technicalDetails}
          </button>
          {open && (
            <div id={logId} className="mt-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fg-subtle">{t.videoDetail.errorReason}</span>
                <CopyButton value={asset.errorMessage} />
              </div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface p-3 font-mono text-xs text-fg-secondary">
                {asset.errorMessage}
              </pre>
            </div>
          )}
        </div>
      )}
    </StageFrame>
  );
}

function CopyButton({ value }: { value: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      onClick={async () => {
        if (await copyText(value)) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }
      }}
    >
      <span aria-live="polite">{copied ? t.common.copied : t.common.copy}</span>
    </Button>
  );
}

const STEP_LABEL: Record<StepKey, (t: ReturnType<typeof useT>['t']) => string> = {
  downloading: (t) => t.videoDetail.downloading,
  probing: (t) => t.videoDetail.analyzing,
  transcoding_360p: () => '360p',
  transcoding_480p: () => '480p',
  transcoding_720p: () => '720p',
  transcoding_1080p: () => '1080p',
  transcoding_1440p: () => '1440p',
  transcoding_2160p: () => '2160p',
  transcoding_4320p: () => '4320p',
  thumbnails: (t) => t.videoDetail.thumbnails,
  uploading: (t) => t.videoDetail.uploadingFiles,
  ai_processing: (t) => t.videoDetail.ai,
  finalizing: (t) => t.videoDetail.finalizing,
};

function stepText(key: StepKey, t: ReturnType<typeof useT>['t']): string {
  return key.startsWith('transcoding_') ? `${t.videoDetail.encoding} ${STEP_LABEL[key](t)}` : STEP_LABEL[key](t);
}

/** Checklist of the worker's steps; the rungs show as they are reached. */
function ProcessingPanel({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const queued = asset.status === 'queued';
  const steps = processingLadder(asset.currentStep, asset.renditions.map((r) => r.quality));
  const active = steps.find((s) => s.state === 'active');
  return (
    <div className="rounded-lg border border-border bg-surface px-5 py-5 sm:px-6">
      <div className="flex items-start gap-3">
        {queued ? <IconClock size={22} className="mt-0.5 text-warning" /> : <Spinner size={22} className="mt-0.5 text-accent-text" />}
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-fg">
            {queued ? t.videoDetail.queuedForTranscoding : t.videoDetail.processingTitle}
          </p>
          <p className="mt-0.5 text-sm text-fg-muted">
            {queued ? t.videoDetail.waitingForWorker : active ? stepText(active.key, t) : t.videoDetail.starting}
          </p>
        </div>
      </div>
      <ol aria-label={t.videoDetail.processingSteps} className="mt-5 gap-x-6 sm:columns-2">
        {steps.map((step) => {
          return (
            <li
              key={step.key}
              aria-current={step.state === 'active' ? 'step' : undefined}
              className={cn(
                'flex break-inside-avoid items-center gap-2.5 py-1 text-sm',
                step.state === 'active' ? 'font-semibold text-fg' : step.state === 'done' ? 'text-fg-secondary' : 'text-fg-subtle',
              )}
            >
              {step.state === 'done' && <IconCircleCheck size={16} className="text-success" />}
              {step.state === 'active' && <Spinner size={16} className="text-accent-text" />}
              {step.state === 'pending' && <IconCircle size={16} className="text-fg-faint" />}
              <span>{stepText(step.key, t)}</span>
              <span className="sr-only">
                {step.state === 'done' ? t.videoDetail.stepDone : step.state === 'active' ? t.videoDetail.stepActive : t.videoDetail.stepPending}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 border-t border-border pt-3 text-xs text-fg-subtle">{t.videoDetail.leavePageHint}</p>
    </div>
  );
}
