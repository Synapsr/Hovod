import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { abortUpload, isAbortError, uploadVideoFile, type UploadProgress } from '../../lib/upload.js';
import { useT } from '../../lib/i18n/index.js';
import type { AiOptions } from '../../lib/types.js';
import { createTransferMeter, type TransferMeter } from './transfer.js';

/**
 * The upload queue lives above the pages, so an upload keeps going while the
 * user moves around the dashboard; the tray shows it everywhere. Files go up
 * one at a time (the multipart engine already runs three parts in parallel),
 * each one: create the video → send the bytes (or the URL) → start processing.
 */

export type UploadPhase = 'queued' | 'creating' | 'uploading' | 'importing' | 'starting' | 'done' | 'error';

/** The step an item failed at, so Retry redoes only what is missing. */
type FailedAt = 'create' | 'transfer' | 'process';

export interface UploadItem {
  id: string;
  kind: 'file' | 'url';
  title: string;
  file: File | null;
  sourceUrl: string | null;
  /** AI options sent with the processing request; null when AI is off on this server. */
  aiOptions: AiOptions | null;
  assetId: string | null;
  phase: UploadPhase;
  loaded: number;
  total: number;
  percent: number;
  completedParts: number;
  totalParts: number;
  bytesPerSecond: number | null;
  secondsLeft: number | null;
  error: string | null;
  failedAt: FailedAt | null;
}

export const ACTIVE_PHASES: ReadonlySet<UploadPhase> = new Set(['queued', 'creating', 'uploading', 'importing', 'starting']);

export interface FileToUpload {
  file: File;
  title: string;
}

interface UploadsContextValue {
  items: UploadItem[];
  /** Items still queued or running. */
  activeCount: number;
  addFiles: (files: FileToUpload[], aiOptions: AiOptions | null) => void;
  addUrl: (input: { url: string; title: string }, aiOptions: AiOptions | null) => void;
  cancel: (id: string) => void;
  retry: (id: string) => void;
  /** Forget a finished or failed item (a failed one that never got its bytes also loses its empty video). */
  dismiss: (id: string) => void;
  clearFinished: () => void;
  /** The upload feeding this video, if one is running or failed in this tab. */
  forAsset: (assetId: string) => UploadItem | undefined;
}

const UploadsContext = createContext<UploadsContextValue | null>(null);

export function useUploads(): UploadsContextValue {
  const ctx = useContext(UploadsContext);
  if (!ctx) throw new Error('useUploads must be used inside UploadProvider');
  return ctx;
}

/** Same as `useUploads`, or null outside the dashboard shell. */
export function useOptionalUploads(): UploadsContextValue | null {
  return useContext(UploadsContext);
}

let nextLocalId = 1;
const localId = () => `upload-${Date.now().toString(36)}-${nextLocalId++}`;

function baseItem(kind: UploadItem['kind'], title: string, aiOptions: AiOptions | null): Omit<UploadItem, 'file' | 'sourceUrl' | 'total'> {
  return {
    id: localId(),
    kind,
    title,
    aiOptions,
    assetId: null,
    phase: 'queued',
    loaded: 0,
    percent: 0,
    completedParts: 0,
    totalParts: 0,
    bytesPerSecond: null,
    secondsLeft: null,
    error: null,
    failedAt: null,
  };
}

const PROGRESS_FLUSH_MS = 250;

export function UploadProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [items, setItems] = useState<UploadItem[]>([]);
  // The runner reads and writes the latest list synchronously; state follows for rendering.
  const itemsRef = useRef<UploadItem[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const meters = useRef(new Map<string, TransferMeter>());
  const running = useRef<string | null>(null);
  const flushTimer = useRef<number | undefined>(undefined);
  const somethingWentWrong = useRef(t.common.somethingWentWrong);
  somethingWentWrong.current = t.common.somethingWentWrong;

  const commit = useCallback(() => {
    window.clearTimeout(flushTimer.current);
    flushTimer.current = undefined;
    setItems(itemsRef.current);
  }, []);

  const patch = useCallback((id: string, change: Partial<UploadItem>, { lazy = false } = {}) => {
    itemsRef.current = itemsRef.current.map((item) => (item.id === id ? { ...item, ...change } : item));
    if (!lazy) commit();
    else if (flushTimer.current === undefined) flushTimer.current = window.setTimeout(commit, PROGRESS_FLUSH_MS);
  }, [commit]);

  const find = (id: string) => itemsRef.current.find((item) => item.id === id);

  const refreshLibrary = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['assets'] });
  }, [queryClient]);

  /* ─── One item, from wherever it stopped ─────────────────────────────── */

  const run = useCallback(async (id: string) => {
    const controller = new AbortController();
    controllers.current.set(id, controller);
    let step: FailedAt = 'create';
    try {
      let item = find(id);
      if (!item) return;

      if (!item.assetId) {
        patch(id, { phase: 'creating', error: null, failedAt: null });
        const created = await api<{ id: string }>('/v1/assets', {
          method: 'POST',
          body: JSON.stringify({ title: item.title }),
        });
        if (controller.signal.aborted) {
          // Cancelled while the video was being created: do not leave it behind.
          void api(`/v1/assets/${created.id}`, { method: 'DELETE' }).catch(() => {});
          throw new DOMException('Upload aborted', 'AbortError');
        }
        patch(id, { assetId: created.id });
        refreshLibrary();
        item = find(id)!;
      }
      const assetId = item.assetId!;

      if (item.failedAt !== 'process') {
        step = 'transfer';
        if (item.kind === 'file' && item.file) {
          const meter = createTransferMeter();
          meters.current.set(id, meter);
          patch(id, { phase: 'uploading', error: null, failedAt: null, bytesPerSecond: null, secondsLeft: null });
          await uploadVideoFile({
            assetId,
            file: item.file,
            signal: controller.signal,
            onProgress: (p: UploadProgress) => {
              const estimate = meter.update(p.loaded, p.total, performance.now());
              patch(id, {
                loaded: p.loaded,
                total: p.total,
                percent: p.percent,
                completedParts: p.completedParts,
                totalParts: p.totalParts,
                bytesPerSecond: estimate.bytesPerSecond,
                secondsLeft: estimate.secondsLeft,
              }, { lazy: true });
            },
          });
        } else if (item.sourceUrl) {
          patch(id, { phase: 'importing', error: null, failedAt: null });
          await api(`/v1/assets/${assetId}/import`, {
            method: 'POST',
            body: JSON.stringify({ sourceUrl: item.sourceUrl }),
          });
        }
      }

      // Cancelled during the import (the request itself cannot be aborted): stop here.
      if (controller.signal.aborted) throw new DOMException('Upload aborted', 'AbortError');
      step = 'process';
      patch(id, { phase: 'starting', percent: 100, error: null, failedAt: null, secondsLeft: 0 });
      await api(`/v1/assets/${assetId}/process`, {
        method: 'POST',
        body: item.aiOptions ? JSON.stringify({ aiOptions: item.aiOptions }) : undefined,
      });
      patch(id, { phase: 'done' });
      refreshLibrary();
    } catch (err) {
      if (isAbortError(err)) return;
      patch(id, {
        phase: 'error',
        failedAt: step,
        error: err instanceof Error && err.message ? err.message : somethingWentWrong.current,
      });
      refreshLibrary();
    } finally {
      controllers.current.delete(id);
      meters.current.delete(id);
    }
  }, [patch, refreshLibrary]);

  /* ─── The queue: one item at a time ─────────────────────────────────── */

  const pump = useCallback(() => {
    if (running.current) return;
    const next = itemsRef.current.find((item) => item.phase === 'queued');
    if (!next) return;
    running.current = next.id;
    void run(next.id).finally(() => {
      running.current = null;
      pump();
    });
  }, [run]);

  const enqueue = useCallback((added: UploadItem[]) => {
    if (added.length === 0) return;
    itemsRef.current = [...itemsRef.current, ...added];
    commit();
    pump();
  }, [commit, pump]);

  const addFiles = useCallback<UploadsContextValue['addFiles']>((files, aiOptions) => {
    enqueue(files.map(({ file, title }) => ({
      ...baseItem('file', title, aiOptions),
      file,
      sourceUrl: null,
      total: file.size,
    })));
  }, [enqueue]);

  const addUrl = useCallback<UploadsContextValue['addUrl']>(({ url, title }, aiOptions) => {
    enqueue([{ ...baseItem('url', title, aiOptions), file: null, sourceUrl: url, total: 0 }]);
  }, [enqueue]);

  /** Remove the item; when its video never received a source, remove that empty video too. */
  const drop = useCallback((id: string, { discardAsset }: { discardAsset: boolean }) => {
    const item = find(id);
    if (!item) return;
    controllers.current.get(id)?.abort();
    itemsRef.current = itemsRef.current.filter((x) => x.id !== id);
    commit();
    if (item.assetId && discardAsset) {
      const assetId = item.assetId;
      void (async () => {
        if (item.kind === 'file') await abortUpload(assetId).catch(() => {});
        await api(`/v1/assets/${assetId}`, { method: 'DELETE' }).catch(() => {});
        refreshLibrary();
      })();
    }
  }, [commit, refreshLibrary]);

  const cancel = useCallback((id: string) => {
    const item = find(id);
    if (!item || !ACTIVE_PHASES.has(item.phase)) return;
    // Once processing was requested the video is complete: cancelling only forgets the row.
    drop(id, { discardAsset: item.phase !== 'starting' });
  }, [drop]);

  const dismiss = useCallback((id: string) => {
    const item = find(id);
    if (!item || ACTIVE_PHASES.has(item.phase)) return;
    drop(id, { discardAsset: item.phase === 'error' && item.failedAt !== 'process' });
  }, [drop]);

  const retry = useCallback((id: string) => {
    const item = find(id);
    if (!item || item.phase !== 'error') return;
    patch(id, { phase: 'queued', error: null });
    pump();
  }, [patch, pump]);

  const clearFinished = useCallback(() => {
    itemsRef.current = itemsRef.current.filter((x) => x.phase !== 'done');
    commit();
  }, [commit]);

  const forAsset = useCallback((assetId: string) => items.find((x) => x.assetId === assetId), [items]);

  const activeCount = items.filter((x) => ACTIVE_PHASES.has(x.phase)).length;
  const transferring = items.some((x) => ACTIVE_PHASES.has(x.phase) && x.phase !== 'starting');

  /* Leaving the site (reload, closing the tab, another address) would lose the bytes in flight. */
  useEffect(() => {
    if (!transferring) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers show this text; current ones show their own wording.
      e.returnValue = t.upload.leaveWarning;
      return t.upload.leaveWarning;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [transferring, t]);

  /* Signing out or switching organization unmounts the shell: stop what is running. */
  useEffect(() => {
    const live = controllers.current;
    return () => {
      window.clearTimeout(flushTimer.current);
      for (const controller of live.values()) controller.abort();
    };
  }, []);

  const value = useMemo<UploadsContextValue>(() => ({
    items,
    activeCount,
    addFiles,
    addUrl,
    cancel,
    retry,
    dismiss,
    clearFinished,
    forAsset,
  }), [items, activeCount, addFiles, addUrl, cancel, retry, dismiss, clearFinished, forAsset]);

  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}
