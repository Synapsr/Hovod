import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { getCurrentOrgId } from '../../lib/auth.js';

/**
 * The library's filters, sort, layout and search live in the URL, so a reload,
 * a shared link and the Back button all show the same list. The layout also
 * falls back to the last one chosen in this workspace.
 */

export const STATUS_FILTERS = ['all', 'ready', 'processing', 'error'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const SORT_KEYS = ['newest', 'oldest', 'title', 'duration'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type ViewMode = 'grid' | 'list';

/** API statuses behind each tab. "Processing" covers everything still on its way to ready. */
export const STATUS_QUERY: Record<Exclude<StatusFilter, 'all'>, string[]> = {
  ready: ['ready'],
  processing: ['created', 'uploaded', 'queued', 'processing'],
  error: ['error'],
};

const SEARCH_DEBOUNCE_MS = 300;
const VIEW_KEY_PREFIX = 'hovod_library_view_';

function viewKey(): string {
  return `${VIEW_KEY_PREFIX}${getCurrentOrgId() ?? 'default'}`;
}

function readStoredView(): ViewMode {
  try {
    return localStorage.getItem(viewKey()) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/* The library's query string when the user last opened a video from it. */
let returnSearch: string | null = null;

/** Call when leaving the library for a video: coming back restores this list. */
export function rememberLibrarySearch(search: string): void {
  returnSearch = search;
}

export function useLibraryParams() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  /* Back from a video (by any route): bring back the list that was left. */
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = returnSearch;
    returnSearch = null;
    if (saved && saved !== '?' && !location.search) setParams(new URLSearchParams(saved), { replace: true });
  }, [location.search, setParams]);

  const status = pick(params.get('status'), STATUS_FILTERS, 'all');
  const sort = pick(params.get('sort'), SORT_KEYS, 'newest');
  const urlView = params.get('view');
  const view: ViewMode = urlView === 'list' || urlView === 'grid' ? urlView : readStoredView();
  const q = (params.get('q') ?? '').trim();

  const update = useCallback((name: string, value: string | null) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    }, { replace: true });
  }, [setParams]);

  const setSort = useCallback((next: SortKey) => update('sort', next === 'newest' ? null : next), [update]);
  const setView = useCallback((next: ViewMode) => {
    try {
      localStorage.setItem(viewKey(), next);
    } catch { /* storage blocked: the URL still carries it */ }
    update('view', next);
  }, [update]);
  const setStatus = useCallback((next: StatusFilter) => update('status', next === 'all' ? null : next), [update]);

  /* Search: typed text is local, the URL gets it once typing pauses. */
  const [query, setQuery] = useState(q);
  const lastWritten = useRef(q);
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === lastWritten.current) return;
    const id = window.setTimeout(() => {
      lastWritten.current = trimmed;
      update('q', trimmed || null);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [query, update]);
  // The URL changed on its own (Back, a link): show its query in the field.
  useEffect(() => {
    if (q === lastWritten.current) return;
    lastWritten.current = q;
    setQuery(q);
  }, [q]);

  const hasFilters = status !== 'all' || q !== '';

  return { status, sort, view, q, query, setQuery, setSort, setView, setStatus, hasFilters, search: location.search };
}
