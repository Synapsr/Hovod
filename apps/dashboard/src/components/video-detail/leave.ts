import type { Location } from 'react-router-dom';

/**
 * Navigation state that leaves without asking, for a navigation that must not
 * be held (after the video was deleted, its edits are gone anyway):
 * `navigate('/videos', { state: LEAVE_WITHOUT_ASKING })`.
 */
export const LEAVE_WITHOUT_ASKING = { leaveWithoutAsking: true } as const;

/**
 * Whether a navigation from `current` to `next` must be confirmed while the
 * page holds unsaved edits. Moving within the same address (a hash) keeps the
 * page, so it is let through.
 */
export function leaveNeedsConfirm(dirty: boolean, current: Pick<Location, 'pathname' | 'search'>, next: Pick<Location, 'pathname' | 'search' | 'state'>): boolean {
  if (!dirty) return false;
  if ((next.state as { leaveWithoutAsking?: unknown } | null)?.leaveWithoutAsking === true) return false;
  return current.pathname !== next.pathname || current.search !== next.search;
}
