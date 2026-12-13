import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../lib/i18n/index.js';
import {
  Button,
  EmptyState,
  IconCircleAlert,
  IconCloudUpload,
  IconPlus,
  IconSearch,
  IconTriangleAlert,
  SearchInput,
  Tabs,
  buttonClasses,
  cn,
} from '../components/ui/index.js';
import { AssetCard } from '../components/AssetCard.js';
import { AssetActionsProvider } from '../components/library/actions.js';
import { AssetList } from '../components/library/AssetList.js';
import { AnalyticsStrip } from '../components/library/AnalyticsStrip.js';
import { DropCard, useQuickUpload } from '../components/library/DropCard.js';
import { GettingStarted } from '../components/library/GettingStarted.js';
import { GRID_CLASSES, LibrarySkeleton, SortMenu, ViewToggle } from '../components/library/parts.js';
import { rememberLibrarySearch, useLibraryParams, type StatusFilter } from '../components/library/params.js';
import { PAGE_SIZE, useAssetList, useStatusCounts, useViewCounts } from '../components/library/queries.js';
import { plural } from '../components/library/plural.js';
import { DropZone } from '../components/upload/DropZone.js';
import { useUploads } from '../components/upload/UploadManager.js';

/** A library this short ends with a tile to drop more videos on. */
const SHORT_LIBRARY = 12;
/** The checklist card stays next to the videos while the library is this small. */
const CHECKLIST_MAX_VIDEOS = 6;

export function VideosPage() {
  return (
    <AssetActionsProvider>
      <Library />
    </AssetActionsProvider>
  );
}

function Library() {
  const { t, locale, fmt } = useT();
  const location = useLocation();
  const params = useLibraryParams();
  const uploads = useUploads();
  const keepPolling = uploads.activeCount > 0;

  const list = useAssetList({ status: params.status, q: params.q, sort: params.sort, locale, keepPolling });
  const counts = useStatusCounts({ keepPolling });
  const views = useViewCounts();

  const allAssets = useMemo(() => list.data?.pages.flatMap((p) => p.data) ?? [], [list.data]);
  const clientSorted = list.data?.pages.some((p) => p.clientSorted) ?? false;
  const capped = list.data?.pages.some((p) => p.capped) ?? false;
  // A list sorted here arrives whole: show it a page at a time, like the API's pages.
  const listKey = `${params.status}|${params.q}|${params.sort}`;
  const [shown, setShown] = useState({ key: listKey, count: PAGE_SIZE });
  const visibleCount = shown.key === listKey ? shown.count : PAGE_SIZE;
  const assets = clientSorted ? allAssets.slice(0, visibleCount) : allAssets;
  const moreHere = clientSorted && allAssets.length > visibleCount;
  const hasMore = list.hasNextPage || moreHere;
  const showMore = () => {
    if (moreHere) setShown({ key: listKey, count: visibleCount + PAGE_SIZE });
    else void list.fetchNextPage();
  };
  const total = counts.data?.all;
  const c = counts.data;
  const firstReady = assets.find((a) => a.status === 'ready') ?? null;
  const remember = () => rememberLibrarySearch(location.search);

  const tabs: Array<{ value: StatusFilter; label: ReactNode; count?: string }> = [
    {
      value: 'all',
      // Phones get the short word so the four tabs fit without scrolling.
      label: <><span className="sm:hidden">{t.library.tabAllShort}</span><span className="hidden sm:inline">{t.library.tabAll}</span></>,
      count: c ? fmt.integer(c.all) : undefined,
    },
    // A partial count is never shown as exact: minimums get a "+", ready (the difference) is left out.
    { value: 'ready', label: t.library.tabReady, count: c && !c.capped ? fmt.integer(c.ready) : undefined },
    { value: 'processing', label: t.library.tabProcessing, count: c ? fmt.integer(c.processing) + (c.capped ? '+' : '') : undefined },
    { value: 'error', label: t.library.tabError, count: c ? fmt.integer(c.error) + (c.capped ? '+' : '') : undefined },
  ];
  // Library-wide counts would not describe a searched list: drop them while searching.
  const tabItems = params.q ? tabs.map(({ count: _count, ...rest }) => rest) : tabs;

  /* Keep "New video" reachable once the header has scrolled away. */
  const newButtonRef = useRef<HTMLAnchorElement>(null);
  const [headerHidden, setHeaderHidden] = useState(false);
  useEffect(() => {
    const el = newButtonRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setHeaderHidden(!entry.isIntersecting), { threshold: 0 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const libraryEmpty = !list.isLoading && !list.isError && allAssets.length === 0 && !params.hasFilters && (total === undefined || total === 0);
  const showDropCard = !hasMore && params.status === 'all' && !params.q && assets.length > 0 && assets.length < SHORT_LIBRARY;
  const resultsText = params.q && list.data
    ? plural(locale, allAssets.length, { one: t.library.results_one, other: t.library.results_other }) + (list.hasNextPage || capped ? '+' : '')
    : '';

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-4">
        <h1 className="text-page-title text-fg">{t.library.title}</h1>
        <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">
          <SearchInput
            className="min-w-0 flex-1 sm:w-64 sm:flex-none"
            label={t.library.searchLabel}
            placeholder={t.library.searchPlaceholder}
            value={params.query}
            onValueChange={params.setQuery}
          />
          <Link ref={newButtonRef} to="/videos/new" className={buttonClasses({ variant: 'primary', className: 'shrink-0' })}>
            <IconPlus size={16} />
            {t.library.newVideo}
          </Link>
        </div>
      </header>

      {/* Phones: sort and layout get their own row, so the status tabs keep the full width. */}
      <div className="mt-4 flex items-center justify-between sm:hidden">
        <SortMenu value={params.sort} onChange={params.setSort} showLabel />
        <ViewToggle value={params.view} onChange={params.setView} />
      </div>
      <Tabs
        className="mt-2 sm:mt-6 max-sm:[&_[role=tablist]]:gap-4"
        label={t.library.statusFilter}
        value={params.status}
        onValueChange={(v) => params.setStatus(v as StatusFilter)}
        items={tabItems}
        end={
          <div className="hidden items-center gap-2 sm:flex">
            <SortMenu value={params.sort} onChange={params.setSort} />
            <ViewToggle value={params.view} onChange={params.setView} />
          </div>
        }
      />
      <p role="status" className="sr-only">{resultsText}</p>
      {c?.capped && !params.q && (
        <p className="mt-2 text-[13px] text-fg-subtle">{t.library.countsPartial.replace('{count}', fmt.integer(c.walked))}</p>
      )}

      <div className="mt-6">
        {list.isLoading ? (
          <div aria-busy="true" aria-label={t.common.loading}>
            <LibrarySkeleton view={params.view} />
          </div>
        ) : list.isError && assets.length === 0 ? (
          <EmptyState
            icon={<IconCircleAlert size={28} className="text-danger" />}
            title={t.library.loadFailed}
            description={list.error?.message || t.common.somethingWentWrong}
            action={<Button onClick={() => list.refetch()} loading={list.isFetching}>{t.common.retry}</Button>}
          />
        ) : libraryEmpty ? (
          <EmptyLibrary />
        ) : allAssets.length === 0 ? (
          <EmptyState
            icon={<IconSearch size={28} />}
            title={params.q ? t.library.noMatchSearch.replace('{query}', params.q) : t.library.noMatchFilter}
            description={t.library.noMatchHint}
            action={
              <Button onClick={() => { params.setQuery(''); params.setStatus('all'); }}>
                {t.library.clearFilters}
              </Button>
            }
          />
        ) : (
          <>
            {capped && (
              <div role="note" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-warning-border bg-warning-subtle px-3.5 py-2.5 text-[13px] text-fg">
                <IconTriangleAlert size={16} className="shrink-0 text-warning" />
                <p className="min-w-0 flex-1">{t.library.sortCapped.replace('{count}', fmt.integer(allAssets.length))}</p>
                <Button size="sm" variant="secondary" onClick={() => params.setSort('newest')}>{t.library.sortShowAll}</Button>
              </div>
            )}
            {total !== undefined && total <= CHECKLIST_MAX_VIDEOS && !params.hasFilters && (
              <GettingStarted total={total} firstReady={firstReady} variant="card" />
            )}
            <div
              aria-busy={list.isPlaceholderData || undefined}
              className={cn('transition-opacity duration-150', list.isPlaceholderData && 'opacity-60')}
            >
              {params.view === 'grid' ? (
                <ul className={GRID_CLASSES} aria-label={t.library.title}>
                  {assets.map((asset) => (
                    <li key={asset.id} className="min-w-0">
                      <AssetCard asset={asset} views={views(asset)} onOpen={remember} />
                    </li>
                  ))}
                  {showDropCard && <li><DropCard /></li>}
                </ul>
              ) : (
                <>
                  <AssetList assets={assets} views={views} sort={params.sort} onSort={params.setSort} onOpen={remember} />
                  {showDropCard && <div className="mt-4"><DropCard layout="bar" /></div>}
                </>
              )}
            </div>

            {list.isError && (
              <p role="alert" className="mt-4 text-[13px] font-semibold text-danger">{t.library.refreshFailed}</p>
            )}
            {hasMore && (
              <div className="mt-8 flex justify-center">
                <Button onClick={showMore} loading={list.isFetchingNextPage}>{t.library.loadMore}</Button>
              </div>
            )}
          </>
        )}
      </div>

      {!libraryEmpty && !list.isLoading && (total ?? assets.length) > 0 && <AnalyticsStrip />}

      {headerHidden && (
        <Link
          to="/videos/new"
          className={buttonClasses({
            variant: 'primary',
            // Above the page, under the drawer, dialogs and menus (z-35, like the upload tray).
            // On a phone the upload tray takes the bottom of the screen: it wins.
            className: cn('fixed bottom-4 right-4 z-[35] shadow-lg motion-safe:animate-slideUp sm:bottom-5 sm:right-5', uploads.items.length > 0 && 'max-sm:hidden'),
          })}
        >
          <IconPlus size={16} />
          {t.library.newVideo}
        </Link>
      )}
    </>
  );
}

/** An empty workspace: one big drop target, the way to import, and the first steps. */
function EmptyLibrary() {
  const { t } = useT();
  const upload = useQuickUpload();
  return (
    <div className="space-y-6">
      <DropZone
        onFiles={upload}
        className="rounded-lg border border-dashed border-border-strong bg-surface transition-colors duration-150"
        draggingClassName="border-accent bg-accent-subtle"
      >
        {({ dragging, browse }) => (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <IconCloudUpload size={32} className={dragging ? 'text-accent-text' : 'text-fg-muted'} />
            <h2 className="mt-3 text-lg font-bold tracking-[-0.035em] text-fg">{dragging ? t.upload.dropNow : t.library.emptyTitle}</h2>
            <p className="mt-1 max-w-md text-sm text-fg-muted">{t.library.emptyText}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={<IconCloudUpload size={16} />} onClick={browse}>{t.upload.chooseFiles}</Button>
              <Link to="/videos/new?source=import" className={buttonClasses({ variant: 'secondary' })}>{t.library.importFromUrl}</Link>
            </div>
          </div>
        )}
      </DropZone>
      <p className="text-center"><Link to="/assistants" className={buttonClasses({ variant: 'link' })}>{t.assistants.ask} →</Link></p>
      <GettingStarted total={0} firstReady={null} variant="empty" />
    </div>
  );
}
