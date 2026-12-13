import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DOMPurify from 'dompurify';
import { api, ApiError } from '../lib/api.js';
import type { AssetDetail, Chapter, PlaybackData, Transcript } from '../lib/types.js';
import { applyAccentColor } from '../lib/accent.js';
import { useForcedTheme, type Theme } from '../lib/theme.js';
import { useT } from '../lib/i18n/index.js';
import { Player, type CommentMarker } from './Player.js';
import { TranscriptPanel } from './TranscriptPanel.js';
import { CommentSection } from './CommentSection.js';
import { VideoSettingsModal } from './VideoSettingsModal.js';
import { ReactionBar } from './ReactionBar.js';
import { HovodLogo } from './HovodLogo.js';
import { LanguagePopover } from './LanguagePicker.js';
import { useLanguageChoice } from '../lib/account-locale.js';
import { Button, EmptyState, IconButton, IconChevronRight, IconDownload, IconMoon, IconPencil, IconSun, IconVideo, Skeleton, cn, useToast } from './ui/index.js';
import { PlayerStringsContext } from './watch/player-strings.js';
import { plural } from './watch/plural.js';
import { useComments } from './watch/useComments.js';
import { ShareDialog } from './watch/ShareDialog.js';
import { WatchChapters } from './watch/WatchChapters.js';
import { IconShare2 } from './watch/icons.js';

const MAX_START_TIME = 60 * 60 * 24;
/** Comments within this many seconds share one mark on the seek bar. */
const MARKER_BUCKET_SEC = 2;

/* ─── Meta tags ───────────────────────────────────────────── */

function useDocumentMeta(title: string | undefined, description?: string) {
  useEffect(() => {
    if (!title) return;
    document.title = title;

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    const desc = description || title;
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:type', 'video.other');
    setMeta('property', 'og:url', window.location.href);
  }, [title, description]);
}

/** Plain text of the rich description, for the meta description. */
function plainText(html: string | null | undefined): string | undefined {
  if (!html) return undefined;
  const doc = new DOMParser().parseFromString(DOMPurify.sanitize(html), 'text/html');
  const text = doc.body.textContent?.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 200) : undefined;
}

function readStartTime(value: string | null): number | undefined {
  if (value === null) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_START_TIME) : undefined;
}

/* ─── WatchPage ───────────────────────────────────────────── */

/**
 * The public page of a video, owned by the publishing organization: its logo
 * and name with Download and Share on top, the player with chapter marks, the
 * title, reactions, chapters and description, and the timestamped discussion
 * alongside (below on small screens). Follows the organization's theme and
 * accent; the viewer can switch theme and language for themselves.
 */
export function WatchPage() {
  const { playbackId = '' } = useParams<{ playbackId: string }>();
  const [searchParams] = useSearchParams();
  const startTime = useMemo(() => readStartTime(searchParams.get('t')), [searchParams]);
  const { t, fmt, locale } = useT();
  const chooseLanguage = useLanguageChoice();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [themeOverride, setThemeOverride] = useState<Theme | null>(null);
  const [vttVersion, setVttVersion] = useState(0);
  const [shareAt, setShareAt] = useState<number | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const playback = useQuery({
    queryKey: ['playback', playbackId],
    queryFn: () => api<PlaybackData>(`/v1/playback/${playbackId}`),
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    refetchOnWindowFocus: false,
  });
  const data = playback.data;

  const showChapters = data?.publicSettings?.showChapters !== false;
  const showTranscript = data?.publicSettings?.showTranscript !== false;
  const showComments = data?.publicSettings?.showComments !== false;
  const allowDownload = data?.publicSettings?.allowDownload === true;
  const canEdit = data?.canEdit ?? false;

  const chaptersQuery = useQuery({
    queryKey: ['playback-chapters', playbackId, data?.ai?.chaptersUrl],
    queryFn: async () => {
      const res = await fetch(data!.ai!.chaptersUrl!);
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { chapters?: Chapter[] };
      return Array.isArray(json.chapters) ? json.chapters : [];
    },
    enabled: !!data?.ai?.chaptersUrl && showChapters,
    staleTime: Infinity,
    retry: 1,
  });
  const chapters = useMemo(() => chaptersQuery.data ?? [], [chaptersQuery.data]);

  const transcriptQuery = useQuery({
    queryKey: ['playback-transcript', playbackId, data?.ai?.transcriptUrl],
    queryFn: async () => {
      const res = await fetch(data!.ai!.transcriptUrl!);
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as Transcript;
    },
    enabled: !!data?.ai?.transcriptUrl && showTranscript,
    staleTime: Infinity,
    retry: 1,
  });
  const transcript = transcriptQuery.data ?? null;

  const comments = useComments(playbackId, !!data && showComments);

  /* The organization's theme and accent, unless the viewer picked a theme here. */
  const theme: Theme = themeOverride ?? (data?.settings?.theme === 'light' ? 'light' : 'dark');
  useForcedTheme(data ? theme : null);
  const primaryColor = data?.settings?.primaryColor;
  useEffect(() => {
    if (data) applyAccentColor(primaryColor);
  }, [data, primaryColor]);

  useDocumentMeta(data?.title, useMemo(() => plainText(data?.description), [data?.description]));

  const commentMarkers = useMemo<CommentMarker[]>(() => {
    const groups = new Map<number, { timestampSec: number; first: { authorName: string; body: string }; count: number }>();
    for (const c of comments.data?.comments ?? []) {
      if (c.timestampSec === null) continue;
      const bucket = Math.round(c.timestampSec / MARKER_BUCKET_SEC) * MARKER_BUCKET_SEC;
      const group = groups.get(bucket);
      if (group) group.count++;
      else groups.set(bucket, { timestampSec: c.timestampSec, first: c, count: 1 });
    }
    return Array.from(groups.values()).map((g) => ({
      timestampSec: g.timestampSec,
      label: g.count > 1
        ? plural(t.comments as unknown as Record<string, string>, 'markers', g.count, locale)
        : `${g.first.authorName}: ${g.first.body}`,
    }));
  }, [comments.data, t.comments, locale]);

  const seekTo = useCallback((time: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = time;
    el.play().catch(() => {});
  }, []);

  const handleSettingsSaved = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['playback', playbackId] });
  }, [queryClient, playbackId]);

  const handleChapterRename = useCallback(async (index: number, title: string) => {
    if (!data) return;
    const updated = chapters.map((ch, i) => (i === index ? { ...ch, title } : ch));
    await api(`/v1/assets/${data.assetId}/chapters`, { method: 'PATCH', body: JSON.stringify({ chapters: updated }) });
    queryClient.setQueryData(['playback-chapters', playbackId, data.ai?.chaptersUrl], updated);
  }, [data, chapters, queryClient, playbackId]);

  const handleSegmentTextChange = useCallback(async (segId: number, newText: string) => {
    if (!data || !transcript) return;
    const segments = transcript.segments.map((s) => (s.id === segId ? { ...s, text: newText } : s));
    const updated = { ...transcript, segments, text: segments.map((s) => s.text).join(' ') };
    await api(`/v1/assets/${data.assetId}/transcript`, { method: 'PATCH', body: JSON.stringify({ transcript: updated }) });
    queryClient.setQueryData(['playback-transcript', playbackId, data.ai?.transcriptUrl], updated);
    setVttVersion((v) => v + 1);
  }, [data, transcript, queryClient, playbackId]);

  const download = useCallback(async () => {
    setDownloading(true);
    try {
      const { downloadUrl } = await api<{ downloadUrl: string }>(`/v1/playback/${playbackId}/download`);
      // The signed URL answers with Content-Disposition: attachment, so the page stays put.
      window.location.assign(downloadUrl);
    } catch {
      toast({ title: t.watch.downloadFailed, tone: 'danger' });
    } finally {
      setDownloading(false);
    }
  }, [playbackId, toast, t.watch.downloadFailed]);

  const openShare = useCallback(() => setShareAt(videoRef.current?.currentTime ?? 0), []);

  /* ─── States ─── */

  if (playback.isError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-fg">
        <EmptyState
          icon={<IconVideo size={24} />}
          title={t.watch.videoNotFound}
          description={t.watch.videoNotFoundHint}
          className="w-full max-w-md"
        />
      </div>
    );
  }

  if (!data) return <WatchSkeleton label={t.watch.loading} />;

  /* Not in the public payload yet: shown as soon as the API provides them. */
  const orgName = data.organization?.name?.trim() || null;
  const publishedAt = data.createdAt ? fmt.date(data.createdAt, { year: 'numeric', month: 'short', day: 'numeric' }) : null;
  const logoUrl = data.settings?.logoUrl ?? null;
  const hasChapters = showChapters && chapters.length > 0;
  const hasTranscript = showTranscript && transcript !== null;
  const title = data.title || '';

  return (
    <PlayerStringsContext.Provider value={t.player}>
      <div className="flex min-h-dvh flex-col bg-background text-fg">
        <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 sm:px-8 xl:px-12">
          {/* Publisher bar */}
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border sm:h-[84px]">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {logoUrl && (
                <img src={logoUrl} alt={orgName ?? ''} className="h-8 max-w-[160px] shrink-0 object-contain sm:h-9" />
              )}
              {orgName && <span className="truncate text-[17px] font-[720] tracking-[-0.02em]">{orgName}</span>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {canEdit && (
                <IconButton label={t.common.edit} icon={<IconPencil size={17} />} variant="ghost" onClick={() => setShowSettingsModal(true)} />
              )}
              {allowDownload && (
                <>
                  <span className="hidden sm:inline-flex">
                    <Button icon={<IconDownload size={17} />} onClick={download} loading={downloading}>
                      {t.watch.download}
                    </Button>
                  </span>
                  <span className="inline-flex sm:hidden">
                    <IconButton label={t.watch.download} icon={<IconDownload size={17} />} variant="secondary" onClick={download} loading={downloading} />
                  </span>
                </>
              )}
              <span className="hidden sm:inline-flex">
                <Button icon={<IconShare2 size={17} />} onClick={openShare}>
                  {t.watch.share}
                </Button>
              </span>
              <span className="inline-flex sm:hidden">
                <IconButton label={t.watch.share} icon={<IconShare2 size={17} />} variant="secondary" onClick={openShare} />
              </span>
            </div>
          </header>

          <main
            className={cn(
              'grid flex-1 content-start gap-x-8 gap-y-8 pb-10 pt-0 sm:pt-8',
              showComments || hasChapters ? 'lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_352px]' : 'mx-auto w-full max-w-[1100px]',
            )}
          >
            <div className="min-w-0">
              {/* Stage: the player keeps the video's ratio; a portrait video sits on its own blurred poster. */}
              <div className="relative -mx-4 overflow-hidden bg-black sm:mx-0 sm:rounded-[10px]">
                {data.thumbnailUrl && (
                  <img src={data.thumbnailUrl} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl" />
                )}
                <Player
                  url={data.manifestUrl}
                  thumbnailVttUrl={data.thumbnailVttUrl}
                  poster={data.thumbnailUrl ?? undefined}
                  accentColor={primaryColor}
                  assetId={data.assetId}
                  playbackId={playbackId}
                  playerType="watch"
                  owner={canEdit}
                  subtitlesUrl={data.ai?.subtitlesUrl ? `${data.ai.subtitlesUrl}${vttVersion ? `?v=${vttVersion}` : ''}` : undefined}
                  externalVideoRef={videoRef}
                  commentMarkers={showComments ? commentMarkers : undefined}
                  chapters={hasChapters ? chapters : undefined}
                  startTime={startTime}
                  maxHeight="78dvh"
                />
              </div>

              <h1 className="mt-5 text-[26px] font-[740] leading-[1.15] tracking-[-0.03em] text-fg [overflow-wrap:anywhere] sm:mt-6 sm:text-[30px]">
                {title}
              </h1>
              {(orgName || publishedAt) && (
                <p className="mt-2 flex flex-wrap items-center gap-x-2.5 text-sm text-fg-muted">
                  {orgName && <span>{orgName}</span>}
                  {orgName && publishedAt && <span aria-hidden="true">·</span>}
                  {publishedAt && <time dateTime={data.createdAt!}>{publishedAt}</time>}
                </p>
              )}

              <div className="mt-5">
                <ReactionBar playbackId={playbackId} />
              </div>

              {data.description && (
                <div className="mt-6 rounded-xl border border-border bg-surface p-4">
                  <div
                    id="watch-description"
                    className={cn(
                      'prose prose-sm max-w-none text-sm prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5 prose-a:text-accent-text',
                      !descExpanded && 'line-clamp-3',
                    )}
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(data.description) }}
                  />
                  {data.description.length > 160 && (
                    <button
                      type="button"
                      aria-expanded={descExpanded}
                      aria-controls="watch-description"
                      onClick={() => setDescExpanded((v) => !v)}
                      className="mt-2 text-xs font-semibold text-fg-muted hover:text-fg"
                    >
                      {descExpanded ? t.watch.showLess : t.watch.showMore}
                    </button>
                  )}
                </div>
              )}

              {/* Chapters sit under the video when the side panel holds the comments. */}
              {hasChapters && showComments && (
                <WatchChapters
                  className="mt-8"
                  chapters={chapters}
                  videoRef={videoRef}
                  onSeek={seekTo}
                  onRename={canEdit ? handleChapterRename : undefined}
                />
              )}

              {hasTranscript && (
                <div className="mt-8">
                  <button
                    type="button"
                    onClick={() => setTranscriptOpen((v) => !v)}
                    aria-expanded={transcriptOpen}
                    className="flex items-center gap-2 text-lg font-bold tracking-[-0.035em] text-fg"
                  >
                    <IconChevronRight size={18} className={cn('text-fg-subtle transition-transform', transcriptOpen && 'rotate-90')} />
                    {t.watch.transcript}
                  </button>
                  {transcriptOpen && (
                    <div className="mt-4">
                      <TranscriptPanel
                        transcript={transcript}
                        onSeek={seekTo}
                        videoRef={videoRef}
                        searchPlaceholder={t.watch.search}
                        noResultsLabel={t.watch.noResults}
                        canEdit={canEdit}
                        onSegmentTextChange={handleSegmentTextChange}
                        hideHeader
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {showComments ? (
              <CommentSection
                playbackId={playbackId}
                videoRef={videoRef}
                onSeek={seekTo}
                className="lg:sticky lg:top-6 lg:h-[min(calc(100dvh-3rem),43rem)] lg:self-start"
              />
            ) : hasChapters ? (
              <aside className="rounded-xl border border-border bg-surface p-5 lg:sticky lg:top-6 lg:self-start">
                <WatchChapters chapters={chapters} videoRef={videoRef} onSeek={seekTo} onRename={canEdit ? handleChapterRename : undefined} />
              </aside>
            ) : null}
          </main>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-5">
            <a
              href="https://hovod.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-sm text-xs text-fg-subtle transition-colors hover:text-fg"
            >
              {t.watch.poweredBy}
              <HovodLogo className="h-[18px] w-auto text-fg-muted" title="Hovod" />
            </a>
            <div className="flex items-center gap-2">
              {/* The viewer's own language, remembered in this browser only (never saved on an account). */}
              <LanguagePopover side="top" align="end" onChange={(next) => { void chooseLanguage(next); }} />
              <IconButton
                label={theme === 'dark' ? t.watch.lightMode : t.watch.darkMode}
                icon={theme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
                variant="ghost"
                tooltipSide="top"
                onClick={() => setThemeOverride(theme === 'dark' ? 'light' : 'dark')}
              />
            </div>
          </footer>
        </div>

        {shareAt !== null && (
          <ShareDialog
            playbackId={playbackId}
            title={title}
            currentTime={shareAt}
            aspectRatio={videoAspectRatio(videoRef.current)}
            onClose={() => setShareAt(null)}
          />
        )}

        {canEdit && showSettingsModal && (
          <VideoSettingsModal
            open={showSettingsModal}
            onClose={() => setShowSettingsModal(false)}
            asset={{
              id: data.assetId,
              title,
              description: data.description,
              status: 'ready',
              playbackId: data.playbackId,
              sourceType: 'upload',
              createdAt: data.createdAt ?? '',
              durationSec: data.durationSec ?? null,
              errorMessage: null,
              thumbnailUrl: null,
              renditions: [],
              publicSettings: data.publicSettings,
            } as AssetDetail}
            onSaved={handleSettingsSaved}
          />
        )}
      </div>
    </PlayerStringsContext.Provider>
  );
}

function videoAspectRatio(video: HTMLVideoElement | null): number {
  return video && video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 16 / 9;
}

/** The page's shape while the video loads, so nothing jumps when it arrives. */
function WatchSkeleton({ label }: { label: string }) {
  return (
    <div className="min-h-dvh bg-background" aria-busy="true">
      <span className="sr-only" role="status">{label}</span>
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-8 xl:px-12" aria-hidden="true">
        <div className="flex h-16 items-center gap-3 border-b border-border sm:h-[84px]">
          <Skeleton className="h-8 w-8" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ml-auto h-[38px] w-24" />
        </div>
        <div className="grid gap-8 pt-0 sm:pt-8 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_352px]">
          <div>
            <Skeleton className="-mx-4 aspect-video rounded-none sm:mx-0 sm:rounded-[10px]" />
            <Skeleton className="mt-6 h-8 w-2/3" />
            <Skeleton className="mt-3 h-4 w-48" />
            <div className="mt-5 flex gap-2">
              <Skeleton className="h-[38px] w-16 rounded-full" />
              <Skeleton className="h-[38px] w-16 rounded-full" />
              <Skeleton className="h-[38px] w-16 rounded-full" />
            </div>
          </div>
          <Skeleton className="hidden h-[32rem] rounded-xl lg:block" />
        </div>
      </div>
    </div>
  );
}

