import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import { isLeavingPage, setLeaveAsker } from '../../lib/leave-guard.js';
import { Button, ConfirmDialog, cn } from '../ui/index.js';

/**
 * While `dirty`, anything that would drop the edits asks first: switching tabs
 * (through `guard`), following an in-app link, Back/Forward, switching or
 * creating an organization and signing out (through `confirmLeave`), and
 * closing or reloading the browser tab (the browser's own prompt, skipped once
 * the user already agreed here).
 *
 * The app uses a declarative router, which has no navigation blocker, so links
 * are intercepted before the router sees the click and Back/Forward is undone
 * and replayed once the user agrees.
 */
export function useLeaveGuard(dirty: boolean) {
  const { t } = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const [pending, setPending] = useState<{ proceed: () => void; cancel?: () => void } | null>(null);
  const bypassPop = useRef(false);

  /** Runs `action` now, or after the user agrees to drop the edits. */
  const guard = useCallback((action: () => void, onCancel?: () => void) => {
    if (!dirty) action();
    else setPending({ proceed: action, cancel: onCancel });
  }, [dirty]);

  // Organization switch, creation and sign-out (outside the page): asked before any side effect.
  useEffect(() => {
    if (!dirty) return;
    return setLeaveAsker((proceed) => setPending({ proceed }));
  }, [dirty]);

  // Closing or reloading the browser tab.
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

  // In-app links (sidebar, org switcher…): stopped before the router handles the click.
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute('download')) return;
      if (anchor.target && anchor.target !== '_self') return;
      const url = new URL(anchor.href, window.location.href);
      // Other sites unload the page: the beforeunload prompt covers them.
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPending({ proceed: () => navigate(`${url.pathname}${url.search}${url.hash}`) });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty, navigate]);

  // Back / Forward: undone before the router sees it, replayed if the user agrees.
  useEffect(() => {
    if (!dirty) return;
    const here = (window.history.state as { idx?: unknown } | null)?.idx;
    let restoring = false;
    const onPopState = (e: PopStateEvent) => {
      if (bypassPop.current) {
        bypassPop.current = false;
        return;
      }
      if (restoring) {
        restoring = false;
        e.stopImmediatePropagation();
        return;
      }
      const target = (e.state as { idx?: unknown } | null)?.idx;
      if (typeof here !== 'number' || typeof target !== 'number' || target === here) return;
      e.stopImmediatePropagation();
      const delta = here - target;
      restoring = true;
      window.history.go(delta);
      setPending({
        proceed: () => {
          bypassPop.current = true;
          window.history.go(-delta);
        },
      });
    };
    window.addEventListener('popstate', onPopState, true);
    return () => window.removeEventListener('popstate', onPopState, true);
  }, [dirty, location.key]);

  const dialog = pending ? (
    <ConfirmDialog
      title={t.settings.leaveTitle}
      description={t.settings.leaveDescription}
      confirmLabel={t.settings.leaveConfirm}
      cancelLabel={t.settings.leaveCancel}
      onClose={() => {
        const cancel = pending.cancel;
        setPending(null);
        cancel?.();
      }}
      onConfirm={() => {
        const proceed = pending.proceed;
        setPending(null);
        proceed();
      }}
    />
  ) : null;

  return { guard, dialog };
}

/**
 * Sticky bar at the bottom of a tab while it holds unsaved changes: Revert
 * drops them, Save sends them. Rendered at the end of the tab's content so it
 * rests under the last card once the page is scrolled to the bottom.
 */
export function SaveBar({
  dirty,
  saving,
  canSave = true,
  onSave,
  onRevert,
}: {
  dirty: boolean;
  saving: boolean;
  /** False while a field is invalid: Save stays disabled. */
  canSave?: boolean;
  onSave: () => void;
  onRevert: () => void;
}) {
  const { t } = useT();
  const visible = dirty || saving;
  const barRef = useRef<HTMLDivElement>(null);

  // Toasts rise above the bar while it is shown, so Revert and Save stay reachable.
  useEffect(() => {
    const bar = barRef.current;
    if (!visible || !bar) return;
    const root = document.documentElement;
    const update = () => {
      const offset = parseFloat(getComputedStyle(bar).bottom) || 0;
      root.style.setProperty('--hv-bottom-bar', `${Math.ceil(bar.offsetHeight + offset)}px`);
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(bar);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--hv-bottom-bar');
    };
  }, [visible]);

  if (!visible) return null;
  return (
    <div
      ref={barRef}
      role="region"
      aria-label={t.settings.saveBarLabel}
      className={cn(
        'sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-lg sm:border sm:shadow-lg',
        'pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-4 sm:pb-3',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning-solid" />
          {t.settings.unsavedChanges}
        </p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onRevert} disabled={saving}>{t.settings.revert}</Button>
          <Button variant="primary" onClick={onSave} loading={saving} disabled={!canSave}>
            {t.common.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
