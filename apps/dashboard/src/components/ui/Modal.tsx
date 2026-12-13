import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cn } from './cn.js';
import { IconX } from './icons.js';
import { firstFocusable, isTopLayer, lockBodyScroll, trapTab, useLayer } from './layers.js';
import { Portal } from './portal.js';
import { useT } from '../../lib/i18n/index.js';

export interface ModalProps {
  /** Called for Escape, the close button and a backdrop click. */
  onClose: () => void;
  /** Dialog title; also its accessible name. */
  title: string;
  /** Short text under the title, announced as the dialog's description. */
  description?: ReactNode;
  children: ReactNode;
  /** false while a request is in flight: Escape, backdrop and close button do nothing. */
  dismissible?: boolean;
  /** Render the title bar. Turn it off for dialogs that draw their own header (the title stays for screen readers). */
  showHeader?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  align?: 'top' | 'center';
  /** Element to focus first instead of the first focusable one. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Use alertdialog for confirmations that interrupt the user. */
  role?: 'dialog' | 'alertdialog';
  /** Extra classes on the dialog panel. */
  className?: string;
}

const WIDTH = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-2xl' };

/**
 * Accessible dialog: rendered in a portal, focus moved in and trapped, restored
 * on close, Escape and backdrop close it, body scroll locked, labelled by its
 * title. Mount it conditionally (`{open && <Modal …/>}`) so its content
 * remounts, which keeps form drafts from going stale between openings.
 */
export function Modal({
  onClose,
  title,
  description,
  children,
  dismissible = true,
  showHeader = true,
  size = 'md',
  align = 'top',
  initialFocusRef,
  role = 'dialog',
  className,
}: ModalProps) {
  const { t } = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  // `dismissible` changes while a request is in flight; keep the handlers stable.
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;

  const requestClose = useCallback(() => {
    if (dismissibleRef.current) onClose();
  }, [onClose]);

  const layerId = useLayer(true, requestClose);

  useEffect(lockBodyScroll, []);

  // Read during the first render, before a child's autoFocus moves focus inside.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  /* Initial focus, and focus restore on close. */
  useEffect(() => {
    const panel = panelRef.current;
    const alreadyInside = panel && document.activeElement && panel.contains(document.activeElement) && document.activeElement !== panel;
    if (!alreadyInside) {
      const target = initialFocusRef?.current
        ?? panel?.querySelector<HTMLElement>('[data-autofocus]')
        ?? (panel ? firstFocusable(panel) : undefined)
        ?? panel;
      target?.focus();
    }
    return () => {
      if (opener && opener !== document.body && document.contains(opener)) opener.focus();
    };
    // Run once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Focus trap while this dialog is the top layer. */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panelRef.current || !isTopLayer(layerId)) return;
      trapTab(e, panelRef.current);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [layerId]);

  return (
    <Portal>
      <div className={cn('fixed inset-0 z-50 flex justify-center', align === 'center' ? 'items-center p-4' : 'items-start pt-[8dvh]')}>
        <div
          className="fixed inset-0 bg-overlay/60 backdrop-blur-sm motion-safe:animate-fadeIn"
          onClick={requestClose}
          aria-hidden="true"
        />
        <div
          ref={panelRef}
          role={role}
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          tabIndex={-1}
          className={cn(
            'relative z-10 max-h-[84dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl border border-border bg-surface text-fg shadow-lg outline-none animate-slideUp',
            WIDTH[size],
            className,
          )}
        >
          {showHeader ? (
            <div className="flex items-start justify-between gap-4 px-6 pt-5">
              <div className="min-w-0">
                <h2 id={titleId} className="text-lg font-bold leading-6 tracking-[-0.035em] text-fg">{title}</h2>
                {description && <p id={descId} className="mt-1 text-sm text-fg-muted">{description}</p>}
              </div>
              <button
                type="button"
                data-modal-close
                onClick={requestClose}
                disabled={!dismissible}
                aria-label={t.common.close}
                className="-mr-2 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-raised hover:text-fg disabled:opacity-40"
              >
                <IconX size={16} />
              </button>
            </div>
          ) : (
            <>
              <h2 id={titleId} className="sr-only">{title}</h2>
              {description && <p id={descId} className="sr-only">{description}</p>}
            </>
          )}
          {children}
        </div>
      </div>
    </Portal>
  );
}

/** Padded body of a dialog. */
export function ModalBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('px-6 py-5', className)}>{children}</div>;
}

/** Action row at the bottom of a dialog: secondary first, primary last. */
export function ModalFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('flex flex-wrap items-center justify-end gap-2 px-6 pb-5', className)}>{children}</div>;
}
