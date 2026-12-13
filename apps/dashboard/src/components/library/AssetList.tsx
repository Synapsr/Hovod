import { Link } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import { formatTime } from '../../lib/helpers.js';
import type { Asset } from '../../lib/types.js';
import { IconChevronDown, IconChevronsUpDown, StatusBadge, cn } from '../ui/index.js';
import { AssetMenu } from './AssetMenu.js';
import { PosterState, StatusLine, useAssetState, viewsLabel } from './AssetState.js';
import { Poster } from './Poster.js';
import type { SortKey } from './params.js';

interface AssetListProps {
  assets: Asset[];
  views: (assetId: string) => number | undefined;
  sort: SortKey;
  onSort: (sort: SortKey) => void;
  onOpen: () => void;
}

/** Compact list: one row per video, sortable columns, the same actions as the grid. */
export function AssetList({ assets, views, sort, onSort, onOpen }: AssetListProps) {
  const { t } = useT();
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="sr-only">{t.library.listCaption}</caption>
        <thead className="border-b border-border bg-surface text-xs font-semibold text-fg-subtle">
          <tr>
            <SortHeader label={t.library.columnVideo} active={sort === 'title'} direction="asc" onClick={() => onSort('title')} className="pl-3 sm:pl-4" />
            <th scope="col" className="hidden w-[11rem] px-3 py-2.5 md:table-cell">{t.library.columnStatus}</th>
            <SortHeader label={t.library.columnDuration} active={sort === 'duration'} direction="desc" onClick={() => onSort('duration')} className="hidden w-[6.5rem] sm:table-cell" />
            <th scope="col" className="hidden w-[7rem] px-3 py-2.5 lg:table-cell">{t.library.columnViews}</th>
            <SortHeader
              label={t.library.columnAdded}
              active={sort === 'newest' || sort === 'oldest'}
              direction={sort === 'oldest' ? 'asc' : 'desc'}
              onClick={() => onSort(sort === 'newest' ? 'oldest' : 'newest')}
              className="hidden w-[9rem] md:table-cell"
            />
            <th scope="col" className="w-12 py-2.5 pr-2"><span className="sr-only">{t.library.columnActions}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {assets.map((asset) => (
            <AssetRow key={asset.id} asset={asset} views={views(asset.id)} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SortHeader({ label, active, direction, onClick, className }: { label: string; active: boolean; direction: 'asc' | 'desc'; onClick: () => void; className?: string }) {
  const { t } = useT();
  return (
    <th scope="col" aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('px-3 py-1.5', className)}>
      <button
        type="button"
        onClick={onClick}
        title={t.library.sortBy.replace('{column}', label)}
        className={cn('-mx-1.5 inline-flex h-7 items-center gap-1 rounded-sm px-1.5 hover:bg-surface-raised hover:text-fg', active && 'text-fg')}
      >
        {label}
        {active
          ? <IconChevronDown size={14} className={direction === 'asc' ? 'rotate-180' : undefined} />
          : <IconChevronsUpDown size={13} className="opacity-60" />}
      </button>
    </th>
  );
}

function AssetRow({ asset, views, onOpen }: { asset: Asset; views: number | undefined; onOpen: () => void }) {
  const { t, fmt, locale } = useT();
  const state = useAssetState(asset);
  const ready = asset.status === 'ready';
  const href = `/videos/${asset.id}`;

  return (
    <tr className="bg-background transition-colors duration-150 hover:bg-surface">
      <td className="py-2.5 pl-3 pr-3 sm:pl-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={href} onClick={onOpen} tabIndex={-1} aria-hidden="true" className="w-24 shrink-0 sm:w-28">
            <Poster src={ready ? asset.thumbnailUrl : null} rounded="rounded-md">
              {!ready && <PosterState state={state} compact />}
            </Poster>
          </Link>
          <div className="min-w-0">
            <Link to={href} onClick={onOpen} title={asset.title} className="block truncate rounded-xs font-bold text-fg hover:underline underline-offset-4">
              {asset.title}
            </Link>
            {/* Narrow screens: status under the title instead of its own column. */}
            <StatusLine state={state} views={views} className="mt-0.5 md:hidden" />
          </div>
        </div>
      </td>
      <td className="hidden px-3 py-2.5 md:table-cell">
        <StatusBadge status={asset.status} appearance="inline" percent={asset.status === 'processing' ? state.percent : undefined} />
        {state.upload?.phase === 'uploading' ? (
          <p className="mt-0.5 font-mono text-xs tabular-nums text-fg-subtle">{t.library.uploading} {Math.floor(state.upload.percent)}%</p>
        ) : asset.status === 'error' && asset.errorMessage ? (
          <p className="mt-0.5 truncate text-xs text-fg-subtle" title={asset.errorMessage}>{asset.errorMessage}</p>
        ) : null}
      </td>
      <td className="hidden px-3 py-2.5 font-mono text-[13px] tabular-nums text-fg-muted sm:table-cell">
        {asset.durationSec ? formatTime(asset.durationSec) : <span className="text-fg-faint" aria-label={t.library.unknown}>—</span>}
      </td>
      <td className="hidden px-3 py-2.5 text-[13px] text-fg-muted lg:table-cell">
        {views === undefined ? <span className="text-fg-faint" aria-label={t.library.unknown}>—</span> : viewsLabel(locale, views, t, fmt.compact)}
      </td>
      <td className="hidden px-3 py-2.5 text-[13px] text-fg-muted md:table-cell">
        <time dateTime={asset.createdAt} title={fmt.date(asset.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}>{fmt.relativeTime(asset.createdAt)}</time>
      </td>
      <td className="py-2.5 pr-2 text-right">
        <AssetMenu asset={asset} />
      </td>
    </tr>
  );
}
