import type { Asset } from '../../lib/types.js';
import type { SortKey } from './params.js';

/** Orders a fully loaded list; ties fall back to newest first, like the API. */
export function sortAssets(rows: Asset[], sort: SortKey, locale: string): Asset[] {
  const byNewest = (a: Asset, b: Asset) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const out = [...rows];
  switch (sort) {
    case 'oldest':
      return out.sort((a, b) => -byNewest(a, b));
    case 'title': {
      const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
      return out.sort((a, b) => collator.compare(a.title, b.title) || byNewest(a, b));
    }
    case 'duration':
      // Longest first; videos without a duration yet go last.
      return out.sort((a, b) => (b.durationSec ?? -1) - (a.durationSec ?? -1) || byNewest(a, b));
    default:
      return out.sort(byNewest);
  }
}
