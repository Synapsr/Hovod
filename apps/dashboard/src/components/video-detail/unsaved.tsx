import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import { isLeavingPage, setLeaveAsker } from '../../lib/leave-guard.js';
import { ConfirmDialog } from '../ui/index.js';
import { leaveNeedsConfirm } from './leave.js';

/* ─── Which editors hold unsaved changes ─────────────────── */

type Report = (key: string, dirty: boolean) => void;

const DirtyContext = createContext<Report>(() => {});

/** An editor says whether it holds unsaved changes (cleared when it unmounts). */
export function useReportDirty(key: string, dirty: boolean) {
  const report = useContext(DirtyContext);
  useEffect(() => {
    report(key, dirty);
    return () => report(key, false);
  }, [report, key, dirty]);
}

/** Wrap the editors of a page with it, giving it `report` from `useDirtyRegistry`. */
export const DirtyReportProvider = DirtyContext.Provider;

/** Which editors of a page hold unsaved changes. */
export function useDirtyRegistry() {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set());
  const report = useCallback<Report>((key, dirty) => {
    setKeys((prev) => {
      if (prev.has(key) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  return { dirty: keys.size > 0, report };
}

/* ─── Asking before unsaved changes are dropped ──────────── */

/**
 * While `dirty`, anything that would drop the edits asks first: switching tabs
 * (through `guard`), every in-app navigation (links, Back/Forward, `navigate`),
 * held by the router before it happens, switching or creating an organization
 * and signing out (through `confirmLeave`, before the session changes), and
 * closing or reloading the browser tab (the browser's own prompt, skipped once
 * the user already agreed here). Leaving after "Discard" navigates once.
 */
export function useLeaveGuard(dirty: boolean) {
  const { t } = useT();
  const [pending, setPending] = useState<{ proceed: () => void; cancel?: () => void } | null>(null);
  /** Set while a navigation the user already agreed to runs (a guarded tab switch). */
  const agreed = useRef(false);

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => !agreed.current && leaveNeedsConfirm(dirty, currentLocation, nextLocation),
    [dirty],
  );
  const blocker = useBlocker(shouldBlock);

  /** Runs `action` now, or after the user agrees to drop the edits. */
  const guard = useCallback((action: () => void, onCancel?: () => void) => {
    const run = () => {
      // The router checks its blocker synchronously when the navigation starts.
      agreed.current = true;
      try {
        action();
      } finally {
        agreed.current = false;
      }
    };
    if (!dirty) run();
    else setPending({ proceed: run, cancel: onCancel });
  }, [dirty]);

  // Organization switch, creation and sign-out (outside the page): asked before any side effect.
  useEffect(() => {
    if (!dirty) return;
    return setLeaveAsker((proceed) => setPending({ proceed }));
  }, [dirty]);

  // Closing or reloading the tab.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isLeavingPage()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // The edits were saved or discarded while a navigation was held: let it go.
  useEffect(() => {
    if (blocker.state === 'blocked' && !dirty) blocker.proceed();
  }, [blocker, dirty]);

  const held = blocker.state === 'blocked' && dirty;
  const open = pending !== null || held;

  const dialog = open ? (
    <ConfirmDialog
      title={t.videoDetail.leaveTitle}
      description={t.videoDetail.leaveDescription}
      confirmLabel={t.videoDetail.leaveConfirm}
      cancelLabel={t.videoDetail.leaveCancel}
      onClose={() => {
        if (pending) {
          const cancel = pending.cancel;
          setPending(null);
          cancel?.();
        }
        if (blocker.state === 'blocked') blocker.reset();
      }}
      onConfirm={() => {
        if (pending) {
          const proceed = pending.proceed;
          setPending(null);
          proceed();
        }
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  ) : null;

  return { guard, dialog };
}
