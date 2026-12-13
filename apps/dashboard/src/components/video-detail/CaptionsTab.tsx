import { useState, type RefObject } from 'react';
import type { AssetDetail, Chapter, PlaybackData, Transcript } from '../../lib/types.js';
import { ApiError } from '../../lib/api.js';
import { useT } from '../../lib/i18n/index.js';
import type { Translations } from '../../lib/i18n/index.js';
import { useServerConfig } from '../../lib/server-config.js';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconCircleAlert,
  IconCircleCheck,
  IconClock,
  IconDownload,
  IconInfo,
  Skeleton,
  Spinner,
  useToast,
} from '../ui/index.js';
import { isVersionConflict, useChapters, useProcessAsset, useSaveChapters, useSaveTranscript, useTranscript } from './data.js';
import { TranscriptEditor } from './TranscriptEditor.js';
import { ChapterEditor } from './ChapterEditor.js';
import { IconCaptions, IconRotate } from './icons.js';

interface CaptionsTabProps {
  asset: AssetDetail;
  playback: PlaybackData | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
  onSeek: (time: number) => void;
  /** Called after the subtitles file was rewritten, so the player reloads it. */
  onSubtitlesChanged: () => void;
}

const NO_CHAPTERS: Chapter[] = [];

/** `?v=` so a download right after an edit never gets a cached copy. */
function withVersion(url: string, version: string | null) {
  return version ? `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}` : url;
}

function fileName(title: string, fallback: string) {
  const base = title.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 80);
  return `${base || fallback}.vtt`;
}

export function CaptionsTab({ asset, playback, videoRef, onSeek, onSubtitlesChanged }: CaptionsTabProps) {
  const { t } = useT();
  const ready = asset.status === 'ready';
  const ai = playback?.ai ?? null;
  const transcript = useTranscript(asset.id, ready && !!ai?.transcriptUrl);
  const chapters = useChapters(asset.id, ready);
  const saveTranscriptMutation = useSaveTranscript(asset.id);
  const saveChaptersMutation = useSaveChapters(asset.id);
  const [downloading, setDownloading] = useState(false);

  if (!ready) {
    return <EmptyState icon={<IconCaptions size={28} />} title={t.videoDetail.captionsWhenReady} description={t.videoDetail.captionsWhenReadyHint} />;
  }
  if (!playback) {
    return <Skeleton className="h-48 w-full" />;
  }

  const describeError = (err: unknown) => {
    if (isVersionConflict(err)) return t.videoDetail.versionConflict;
    return err instanceof Error && err.message ? err.message : null;
  };

  // Each editor says which stored copy its edits were made over.
  const saveTranscript = async (next: Transcript, version: string | null) => {
    const saved = await saveTranscriptMutation.mutateAsync({ transcript: next, version });
    onSubtitlesChanged();
    return saved;
  };

  const saveChapters = (next: Chapter[], version: string | null) => saveChaptersMutation.mutateAsync({ chapters: next, version });

  /**
   * The subtitles file, fetched fresh and saved through a blob link: the page
   * never navigates (a cross-origin file would otherwise open in this tab).
   */
  const downloadVtt = async () => {
    if (!ai?.subtitlesUrl) return;
    const url = withVersion(ai.subtitlesUrl, transcript.data?.version ?? null);
    setDownloading(true);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new ApiError(res.statusText, res.status);
      const blob = new Blob([await res.blob()], { type: 'text/vtt' });
      const href = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = fileName(asset.title, asset.id);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch {
      // Storage without CORS: open the file in a new tab rather than leaving this page.
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <AiStatusCard asset={asset} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.transcriptAndSubtitles}</h2>
              <p className="mt-1 text-[13px] text-fg-muted">{t.videoDetail.transcriptHint}</p>
            </div>
            {ai?.subtitlesUrl && (
              <Button variant="ghost" size="sm" icon={<IconDownload size={15} />} loading={downloading} onClick={downloadVtt}>
                {t.videoDetail.downloadVtt}
              </Button>
            )}
          </div>
          {!ai?.transcriptUrl ? (
            <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-fg-subtle">{t.videoDetail.noTranscript}</p>
          ) : transcript.isPending ? (
            <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : transcript.isError && !transcript.data ? (
            <LoadError onRetry={() => transcript.refetch()} />
          ) : !transcript.data?.transcript ? (
            <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-fg-subtle">{t.videoDetail.noTranscript}</p>
          ) : (
            <TranscriptEditor
              transcript={transcript.data.transcript}
              version={transcript.data.version}
              onSave={saveTranscript}
              describeError={describeError}
              onSeek={onSeek}
              videoRef={videoRef}
            />
          )}
        </Card>

        <Card className="h-fit">
          <h2 className="text-base font-bold tracking-[-0.02em] text-fg">{t.videoDetail.chaptersTitle}</h2>
          <p className="mb-3 mt-1 text-[13px] text-fg-muted">{t.videoDetail.chaptersHint}</p>
          {chapters.isPending ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : chapters.isError && !chapters.data ? (
            <LoadError onRetry={() => chapters.refetch()} />
          ) : (
            <ChapterEditor
              chapters={chapters.data?.chapters ?? NO_CHAPTERS}
              version={chapters.data?.version ?? null}
              durationSec={asset.durationSec}
              onSave={saveChapters}
              describeError={describeError}
              onSeek={onSeek}
              videoRef={videoRef}
            />
          )}
        </Card>
      </div>
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-border bg-danger-subtle px-4 py-3">
      <span className="text-sm font-semibold text-danger">{t.common.failedToLoad}</span>
      <Button size="sm" onClick={onRetry}>{t.common.retry}</Button>
    </div>
  );
}

/* ─── AI run: what was generated, and running it again ───── */

type AiStepStatus = 'completed' | 'processing' | 'pending' | 'failed' | 'skipped';

function aiStatusView(status: string, t: Translations) {
  switch (status as AiStepStatus) {
    case 'completed': return { icon: <IconCircleCheck size={15} className="text-success" />, label: t.videoDetail.ready };
    case 'processing': return { icon: <Spinner size={15} className="text-accent-text" />, label: t.videoDetail.generating };
    case 'failed': return { icon: <IconCircleAlert size={15} className="text-danger" />, label: t.videoDetail.failed };
    case 'skipped': return { icon: <IconInfo size={15} className="text-fg-subtle" />, label: t.videoDetail.skipped };
    default: return { icon: <IconClock size={15} className="text-fg-subtle" />, label: t.videoDetail.queued };
  }
}

function AiStatusCard({ asset }: { asset: AssetDetail }) {
  const { t } = useT();
  const { config, cloud } = useServerConfig();
  const { toast } = useToast();
  const process = useProcessAsset(asset.id);
  const [confirm, setConfirm] = useState(false);
  const aiAvailable = config?.aiAvailable === true;
  const job = asset.aiJob && asset.aiJob.status !== 'skipped' ? asset.aiJob : null;

  const rows = job
    ? [
      { label: t.videoDetail.transcription, status: job.transcriptionStatus },
      { label: t.videos.subtitles, status: job.subtitlesStatus },
      { label: t.videos.chapters, status: job.chaptersStatus },
    ]
    : [];

  return (
    <Card padding="sm" className="px-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 className="text-sm font-bold text-fg">{t.videoDetail.aiGeneration}</h2>
        {job ? (
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {rows.map((row) => {
              const view = aiStatusView(row.status, t);
              return (
                <li key={row.label} className="inline-flex items-center gap-1.5 text-[13px]">
                  <span className="text-fg-muted">{row.label}</span>
                  {view.icon}
                  <span className="font-semibold text-fg">{view.label}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[13px] text-fg-muted">
            {aiAvailable ? t.videoDetail.aiNotRun : cloud ? t.videoDetail.aiUnavailableCloud : t.videoDetail.aiUnavailableSelfHost}
          </p>
        )}
        {aiAvailable && (
          <Button size="sm" className="ml-auto" icon={<IconRotate size={14} />} onClick={() => setConfirm(true)}>
            {job ? t.videoDetail.regenerateAi : t.videoDetail.generateAi}
          </Button>
        )}
      </div>
      {confirm && (
        <ConfirmDialog
          destructive={false}
          title={job ? t.videoDetail.regenerateTitle : t.videoDetail.generateTitle}
          description={
            <span className="space-y-2">
              <span className="block">{t.videoDetail.regenerateWhole}</span>
              {job && <span className="block">{t.videoDetail.regenerateReplacesEdits}</span>}
              <span className="block">{cloud ? t.videoDetail.regenerateCostCloud : t.videoDetail.regenerateCostSelfHost}</span>
            </span>
          }
          confirmLabel={t.videoDetail.regenerateConfirm}
          onClose={() => setConfirm(false)}
          onConfirm={async () => {
            try {
              await process.mutateAsync({ aiOptions: { transcription: true, subtitles: true, chapters: true } });
            } catch (err) {
              throw new Error(err instanceof Error && err.message ? err.message : t.videoDetail.regenerateAiFailed);
            }
            setConfirm(false);
            toast({ title: t.videoDetail.regenerateStarted, tone: 'success' });
          }}
        />
      )}
    </Card>
  );
}
