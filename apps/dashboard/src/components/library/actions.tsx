import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api.js';
import { getCurrentOrgId } from '../../lib/auth.js';
import { useT } from '../../lib/i18n/index.js';
import type { Asset } from '../../lib/types.js';
import { ConfirmDialog, copyText, useToast } from '../ui/index.js';
import { useDefaultAiOptions } from '../upload/ai-defaults.js';

/**
 * What a card, a list row and their "…" menus can do with a video. One provider
 * per library page holds the delete confirmation, so it is mounted once.
 */

interface AssetActions {
  copyShareLink: (asset: Asset) => void;
  copyPlaybackId: (asset: Asset) => void;
  /** Run processing again from the original (error), or for the first time (uploaded). */
  process: (asset: Asset) => Promise<void>;
  /** Ids with a processing request in flight. */
  pending: ReadonlySet<string>;
  requestDelete: (asset: Asset) => void;
}

const ActionsContext = createContext<AssetActions | null>(null);

export function useAssetActions(): AssetActions {
  const ctx = useContext(ActionsContext);
  if (!ctx) throw new Error('useAssetActions must be used inside AssetActionsProvider');
  return ctx;
}

const SHARED_KEY_PREFIX = 'hovod_library_shared_';

/** Whether someone copied a share link from this library (checklist step 2). */
export function readSharedFlag(): boolean {
  try {
    return localStorage.getItem(`${SHARED_KEY_PREFIX}${getCurrentOrgId() ?? 'default'}`) === '1';
  } catch {
    return false;
  }
}

function writeSharedFlag(): void {
  try {
    localStorage.setItem(`${SHARED_KEY_PREFIX}${getCurrentOrgId() ?? 'default'}`, '1');
  } catch { /* storage blocked: views will tick the step instead */ }
}

export const SHARED_FLAG_EVENT = 'hovod:library-shared';

export function shareUrl(asset: Pick<Asset, 'playbackId'>): string {
  return `${window.location.origin}/watch/${asset.playbackId}`;
}

export function AssetActionsProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { options: aiOptions } = useDefaultAiOptions();
  const [toDelete, setToDelete] = useState<Asset | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const copy = useCallback(async (value: string, done: string) => {
    const ok = await copyText(value);
    toast(ok ? { title: done, tone: 'success' } : { title: t.ui.copyFailed, description: value, tone: 'danger' });
    return ok;
  }, [toast, t]);

  const copyShareLink = useCallback((asset: Asset) => {
    void copy(shareUrl(asset), t.library.shareLinkCopied).then((ok) => {
      if (!ok) return;
      writeSharedFlag();
      window.dispatchEvent(new Event(SHARED_FLAG_EVENT));
    });
  }, [copy, t]);

  const copyPlaybackId = useCallback((asset: Asset) => {
    void copy(asset.playbackId, t.library.playbackIdCopied);
  }, [copy, t]);

  const process = useCallback(async (asset: Asset) => {
    setPending((prev) => new Set(prev).add(asset.id));
    try {
      await api(`/v1/assets/${asset.id}/process`, {
        method: 'POST',
        body: aiOptions ? JSON.stringify({ aiOptions }) : undefined,
      });
      toast({ title: t.library.processingStarted.replace('{title}', asset.title), tone: 'success' });
    } catch (err) {
      // 402 opens the plan dialog by itself; anything else is reported here.
      if (!(err instanceof ApiError && err.status === 402)) {
        toast({
          title: t.library.processFailed,
          description: err instanceof Error ? err.message : t.common.somethingWentWrong,
          tone: 'danger',
        });
      }
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(asset.id);
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
    }
  }, [aiOptions, queryClient, toast, t]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await api(`/v1/assets/${toDelete.id}`, { method: 'DELETE', timeoutMs: 120_000 });
    } catch (err) {
      // Kept open with a message that says what to do next.
      if (err instanceof ApiError && err.status === 409) throw new Error(t.library.deleteStillProcessing);
      if (err instanceof ApiError && err.status === 502) throw new Error(t.library.deleteStorageFailed);
      if (err instanceof ApiError && err.status === 404) {
        // Already gone (another tab, a teammate): the goal is reached.
      } else {
        throw err;
      }
    }
    const title = toDelete.title;
    setToDelete(null);
    toast({ title: t.library.deleted.replace('{title}', title), tone: 'success' });
    void queryClient.invalidateQueries({ queryKey: ['assets'] });
    void queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const value = useMemo<AssetActions>(() => ({
    copyShareLink,
    copyPlaybackId,
    process,
    pending,
    requestDelete: setToDelete,
  }), [copyShareLink, copyPlaybackId, process, pending]);

  return (
    <ActionsContext.Provider value={value}>
      {children}
      {toDelete && (
        <ConfirmDialog
          title={t.library.deleteTitle}
          description={
            <>
              {/* Spans: the dialog also renders this text inside a <p> for screen readers. */}
              <span className="block">{t.library.deleteBody.replace('{title}', toDelete.title)}</span>
              {MOVING_FOR_DELETE.has(toDelete.status) && <span className="mt-2 block font-semibold text-warning">{t.library.deleteWhileProcessing}</span>}
            </>
          }
          confirmLabel={t.library.deleteConfirm}
          onConfirm={confirmDelete}
          onClose={() => setToDelete(null)}
        />
      )}
    </ActionsContext.Provider>
  );
}

const MOVING_FOR_DELETE = new Set(['queued', 'processing']);
