import { useCallback, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../lib/api.js';
import { useT } from '../lib/i18n/index.js';
import { Button, EmptyState, IconCircleAlert, Skeleton, TabPanel, Tabs, buttonClasses, type TabItem } from '../components/ui/index.js';
import { AssetAnalytics } from '../components/AssetAnalytics.js';
import { ThumbnailModal } from '../components/ThumbnailModal.js';
import { assetKey, useAsset, useComments, usePlayback } from '../components/video-detail/data.js';
import { VideoHeader } from '../components/video-detail/VideoHeader.js';
import { VideoStage } from '../components/video-detail/VideoStage.js';
import { DetailsCard } from '../components/video-detail/DetailsCard.js';
import { OverviewTab } from '../components/video-detail/OverviewTab.js';
import { CaptionsTab } from '../components/video-detail/CaptionsTab.js';
import { CommentsTab } from '../components/video-detail/CommentsTab.js';
import { DeveloperTab } from '../components/video-detail/DeveloperTab.js';
import { DirtyReportProvider, useDirtyRegistry, useLeaveGuard } from '../components/video-detail/unsaved.js';

const TAB_VALUES = ['overview', 'analytics', 'captions', 'comments', 'developer'] as const;
type TabValue = (typeof TAB_VALUES)[number];

export function VideoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useT();
  const queryClient = useQueryClient();
  const assetQuery = useAsset(id);
  const asset = assetQuery.data;
  const playbackQuery = usePlayback(asset);
  const comments = useComments(asset?.playbackId, asset?.status === 'ready');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [subtitlesVersion, setSubtitlesVersion] = useState(0);
  const [posterVersion, setPosterVersion] = useState(0);
  const [thumbnailOpen, setThumbnailOpen] = useState(false);

  /*
   * The tab lives in `?tab=` and each switch is a history entry, so Back and
   * Forward step through tabs. Unsaved edits in a tab (description, transcript,
   * chapters) are confirmed before any switch, link, Back/Forward or close.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: TabValue = TAB_VALUES.includes(rawTab as TabValue) ? (rawTab as TabValue) : 'overview';
  const { dirty, report } = useDirtyRegistry();
  const { guard, dialog: leaveDialog } = useLeaveGuard(dirty);
  const changeTab = useCallback((next: string) => {
    if (next === tab) return;
    guard(
      () => setSearchParams((prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'overview') p.delete('tab');
        else p.set('tab', next);
        return p;
      }),
      // Arrow keys moved focus to the refused tab: give it back to the open one.
      () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()),
    );
  }, [tab, guard, setSearchParams]);

  /** Jump the player to a moment, bringing it into view when it is scrolled away. */
  const seek = useCallback((time: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = time;
    void video.play().catch(() => {});
    const box = stageRef.current?.getBoundingClientRect();
    if (box && (box.bottom < 80 || box.top > window.innerHeight - 80)) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      stageRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }
  }, []);

  if (assetQuery.isPending) return <DetailSkeleton />;

  if (assetQuery.isError || !asset) {
    const notFound = assetQuery.error instanceof ApiError && assetQuery.error.status === 404;
    return (
      <div className="py-16">
        <EmptyState
          icon={<IconCircleAlert size={28} className="text-danger" />}
          title={notFound ? t.videoDetail.assetNotFound : t.videoDetail.failedLoadAsset}
          description={notFound ? t.videoDetail.assetNotFoundHint : t.videoDetail.failedLoadHint}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {!notFound && (
                <Button onClick={() => assetQuery.refetch()} loading={assetQuery.isFetching}>{t.common.retry}</Button>
              )}
              <Link to="/videos" className={buttonClasses({ variant: notFound ? 'primary' : 'ghost' })}>
                {t.videoDetail.backToVideos}
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const ready = asset.status === 'ready';
  const commentTotal = comments.data?.pages[0]?.total;
  const tabs: TabItem[] = [
    { value: 'overview', label: t.videoDetail.tabOverview },
    { value: 'analytics', label: t.videoDetail.tabAnalytics },
    { value: 'captions', label: t.videoDetail.tabCaptions },
    { value: 'comments', label: t.videoDetail.tabComments, count: ready ? commentTotal : undefined },
    { value: 'developer', label: t.videoDetail.tabDeveloper },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <VideoHeader
        asset={asset}
        manifestUrl={playbackQuery.data?.manifestUrl ?? ''}
        onChangeThumbnail={() => setThumbnailOpen(true)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div ref={stageRef} className="min-w-0 scroll-mt-4">
          <VideoStage
            asset={asset}
            playback={playbackQuery.data}
            playbackError={playbackQuery.isError}
            videoRef={videoRef}
            subtitlesVersion={subtitlesVersion}
            posterVersion={posterVersion}
          />
        </div>
        <DetailsCard asset={asset} />
      </div>

      <DirtyReportProvider value={report}>
        {/* Keyed by video: no editor state carries over to another video. */}
        <Tabs key={asset.id} value={tab} onValueChange={changeTab} items={tabs} label={t.videoDetail.sections} className="mt-8">
          <TabPanel value="overview" className="pt-6">
            <OverviewTab asset={asset} onChangeThumbnail={() => setThumbnailOpen(true)} posterVersion={posterVersion} />
          </TabPanel>
          <TabPanel value="analytics" className="pt-6">
            <AssetAnalytics assetId={asset.id} />
          </TabPanel>
          <TabPanel value="captions" className="pt-6">
            <CaptionsTab
              asset={asset}
              playback={playbackQuery.data}
              videoRef={videoRef}
              onSeek={seek}
              onSubtitlesChanged={() => setSubtitlesVersion(Date.now())}
            />
          </TabPanel>
          <TabPanel value="comments" className="pt-6">
            <CommentsTab asset={asset} onSeek={seek} />
          </TabPanel>
          <TabPanel value="developer" className="pt-6">
            <DeveloperTab asset={asset} manifestUrl={playbackQuery.data?.manifestUrl ?? ''} />
          </TabPanel>
        </Tabs>
      </DirtyReportProvider>
      {leaveDialog}

      {thumbnailOpen && (
        <ThumbnailModal
          open
          onClose={() => setThumbnailOpen(false)}
          asset={asset}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: assetKey(asset.id) });
            queryClient.invalidateQueries({ queryKey: ['playback-info'] });
            queryClient.invalidateQueries({ queryKey: ['assets'] });
            setPosterVersion(Date.now());
          }}
        />
      )}
    </div>
  );
}

function DetailSkeleton() {
  const { t } = useT();
  return (
    <div className="mx-auto w-full max-w-[1400px]" aria-busy="true">
      <span className="sr-only" role="status">{t.common.loading}</span>
      <Skeleton className="mb-4 h-4 w-40" />
      <Skeleton className="mb-6 h-8 w-2/3 max-w-md" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton className="aspect-video w-full rounded-lg" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
      <Skeleton className="mt-8 h-10 w-full max-w-lg" />
    </div>
  );
}
