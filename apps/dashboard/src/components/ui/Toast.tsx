import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn.js';
import { IconCircleAlert, IconCircleCheck, IconInfo, IconX } from './icons.js';
import { useT } from '../../lib/i18n/index.js';

export type ToastTone = 'neutral' | 'success' | 'danger';

export interface ToastOptions {
  title: ReactNode;
  description?: ReactNode;
  tone?: ToastTone;
  /** Milliseconds before it hides; 0 keeps it until dismissed. Errors default to 8 s;
   *  a toast with an action stays until dismissed, so it can be reached from the keyboard. */
  duration?: number;
  action?: { label: string; onClick: () => void };
}

interface ToastEntry extends ToastOptions {
  id: number;
}

interface ToastContextValue {
  toast: (options: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const ICON: Record<ToastTone, ReactNode> = {
  neutral: <IconInfo size={18} className="text-info" />,
  success: <IconCircleCheck size={18} className="text-success" />,
  danger: <IconCircleAlert size={18} className="text-danger" />,
};

/** Feedback for an action that finished (saved, copied, failed). Mount once near the root. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((options: ToastOptions) => {
    const id = nextId.current++;
    // Keep the last few only: a burst of errors must not cover the page.
    setToasts((list) => [...list.slice(-3), { ...options, id }]);
    return id;
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

function ToastViewport({ toasts, onDismiss }: { toasts: ToastEntry[]; onDismiss: (id: number) => void }) {
  const { t } = useT();
  const polite = toasts.filter((x) => x.tone !== 'danger');
  const assertive = toasts.filter((x) => x.tone === 'danger');
  // Two live regions that always exist, so screen readers pick up new entries. `--hv-bottom-bar`
  // is the height of a bar pinned to the bottom (a save bar), so toasts never cover its buttons.
  return (
    <section aria-label={t.ui.notifications} className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+var(--hv-bottom-bar,0px))] z-[80] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-[calc(1.25rem+var(--hv-bottom-bar,0px))]">
      <div role="status" aria-live="polite" className="flex flex-col items-end gap-2">
        {polite.map((x) => <ToastItem key={x.id} toast={x} onDismiss={onDismiss} />)}
      </div>
      <div role="alert" aria-live="assertive" className="flex flex-col items-end gap-2">
        {assertive.map((x) => <ToastItem key={x.id} toast={x} onDismiss={onDismiss} />)}
      </div>
    </section>
  );
}

function ToastItem({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (id: number) => void }) {
  const { t } = useT();
  const tone = toast.tone ?? 'neutral';
  const duration = toast.duration ?? (toast.action ? 0 : tone === 'danger' ? 8000 : 5000);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (duration <= 0 || paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), duration);
    return () => window.clearTimeout(timer);
  }, [duration, paused, onDismiss, toast.id]);

  return (
    <div
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'pointer-events-auto flex w-full items-start sm:w-[22rem] gap-3 rounded-lg border bg-surface-raised px-4 py-3 text-sm text-fg shadow-lg motion-safe:animate-slideUp',
        tone === 'danger' ? 'border-danger-border' : tone === 'success' ? 'border-success-border' : 'border-border',
      )}
    >
      <span className="mt-px">{ICON[tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-[13px] text-fg-muted">{toast.description}</p>}
        {toast.action && (
          <button
            type="button"
            onClick={() => { toast.action!.onClick(); onDismiss(toast.id); }}
            className="mt-2 text-[13px] font-bold text-accent-text hover:underline underline-offset-4"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={t.ui.dismissNotification}
        className="-mr-1.5 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-hover hover:text-fg"
      >
        <IconX size={14} />
      </button>
    </div>
  );
}
