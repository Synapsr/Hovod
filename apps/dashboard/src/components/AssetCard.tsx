import { Link } from 'react-router-dom';
import type { Asset } from '../lib/types.js';
import { formatTime } from '../lib/helpers.js';
import { Poster } from './library/Poster.js';
import { AssetMenu } from './library/AssetMenu.js';
import { PosterState, StatusLine, useAssetState } from './library/AssetState.js';

/**
 * A video in the library grid: the poster touches the page, title and state
 * sit below it (readable over any footage). The title is the link; its hit
 * area covers the whole card, while the menu and inline actions stay above it
 * (no transform on hover: it would stack the poster, and its buttons, below the link).
 */
export function AssetCard({ asset, views, onOpen }: { asset: Asset; views: number | undefined; onOpen?: () => void }) {
  const state = useAssetState(asset);
  const ready = asset.status === 'ready';

  return (
    <article className="group relative flex min-w-0 flex-col">
      <Poster
        src={ready ? asset.thumbnailUrl : null}
        className="ring-1 ring-inset ring-border/60 transition-shadow duration-150 group-hover:ring-border-strong"
      >
        {ready ? (
          asset.durationSec != null && asset.durationSec > 0 && (
            <span className="absolute bottom-2 right-2 rounded-xs bg-black/75 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-white">
              {formatTime(asset.durationSec)}
            </span>
          )
        ) : (
          <PosterState state={state} />
        )}
      </Poster>
      <div className="mt-2.5 flex items-start gap-1.5">
        <h3 className="min-w-0 flex-1 text-[15px] font-bold leading-5 tracking-[-0.02em] text-fg">
          <Link
            to={`/videos/${asset.id}`}
            onClick={onOpen}
            title={asset.title}
            className="block truncate rounded-xs underline-offset-4 group-hover:underline after:absolute after:inset-0 after:rounded-[10px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-focus-ring"
          >
            {asset.title}
          </Link>
        </h3>
        <AssetMenu asset={asset} className="-mr-1.5 -mt-1.5" />
      </div>
      <StatusLine state={state} views={views} className="mt-1" />
    </article>
  );
}
