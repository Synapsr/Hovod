import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../../lib/i18n/index.js';
import {
  Button,
  IconButton,
  IconChevronDown,
  IconCircleAlert,
  IconCircleCheck,
  IconCloudUpload,
  IconX,
  ProgressBar,
  cn,
} from '../ui/index.js';
import { plural } from '../library/plural.js';
import { ACTIVE_PHASES, useUploads, type UploadItem } from './UploadManager.js';
import { useUploadText } from './text.js';

/**
 * Bottom-left panel listing the uploads of this tab. It stays mounted across
 * dashboard pages, so navigating never interrupts an upload; it can be folded
 * to its header and closed once nothing is running.
 *
 * Layering: z-35 keeps it above the page and its sticky header (z-30) but
 * under the mobile drawer (z-40), dialogs (z-50), menus (z-60), tooltips
 * (z-70) and toasts (z-80). While it is shown, the page gets the same height
 * of bottom clearance (`--hv-tray-clearance`), so nothing stays hidden behind it.
 */
export function UploadTray() {
  const { t, locale } = useT();
  const { items, activeCount, clearFinished } = useUploads();
  const [expanded, setExpanded] = useState(true);
  const left = useSidebarOffset();
  const listId = useId();
  const trayRef = useRef<HTMLElement>(null);
  const shown = items.length > 0;
  useTrayClearance(trayRef, shown);

  // A new upload unfolds the tray again.
  useEffect(() => {
    if (activeCount > 0) setExpanded(true);
  }, [activeCount]);

  if (items.length === 0) return null;

  const transferring = items.filter((x) => x.kind === 'file' && ACTIVE_PHASES.has(x.phase));
  const total = transferring.reduce((sum, x) => sum + x.total, 0);
  const loaded = transferring.reduce((sum, x) => sum + x.loaded, 0);
  const overall = total > 0 ? Math.floor((loaded / total) * 100) : null;
  const failed = items.filter((x) => x.phase === 'error').length;

  const title = activeCount > 0
    ? plural(locale, activeCount, { one: t.upload.trayActive_one, other: t.upload.trayActive_other })
    : failed > 0
      ? plural(locale, failed, { one: t.upload.trayFailed_one, other: t.upload.trayFailed_other })
      : plural(locale, items.length, { one: t.upload.trayDone_one, other: t.upload.trayDone_other });

  return (
    <section
      ref={trayRef}
      aria-label={t.upload.trayLabel}
      className="fixed bottom-4 z-[35] w-[min(23rem,calc(100vw-2rem))] motion-safe:animate-slideUp"
      style={{ left }}
    >
      <div className="overflow-hidden rounded-lg border border-border bg-surface-raised shadow-lg">
        <div className="flex h-12 items-center gap-2.5 pl-4 pr-1.5">
          <span className={cn(failed > 0 && activeCount === 0 ? 'text-danger' : activeCount > 0 ? 'text-accent-text' : 'text-success')}>
            {failed > 0 && activeCount === 0 ? <IconCircleAlert size={18} /> : activeCount > 0 ? <IconCloudUpload size={18} /> : <IconCircleCheck size={18} />}
          </span>
          <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-fg">{title}</h2>
          {overall !== null && activeCount > 0 && (
            <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">{overall}%</span>
          )}
          <IconButton
            size="sm"
            label={expanded ? t.upload.collapseTray : t.upload.expandTray}
            aria-expanded={expanded}
            aria-controls={listId}
            icon={<IconChevronDown size={16} className={cn('transition-transform duration-150 motion-reduce:transition-none', !expanded && 'rotate-180')} />}
            onClick={() => setExpanded((v) => !v)}
          />
          {activeCount === 0 && failed === 0 && (
            <IconButton size="sm" label={t.upload.closeTray} icon={<IconX size={16} />} onClick={clearFinished} />
          )}
        </div>
        {/* Announces state changes (not every progress tick). */}
        <p role="status" className="sr-only">{title}</p>
        <ul id={listId} hidden={!expanded} className="max-h-[min(50vh,22rem)] divide-y divide-border overflow-y-auto border-t border-border">
          {items.map((item) => <TrayRow key={item.id} item={item} />)}
        </ul>
      </div>
    </section>
  );
}

function TrayRow({ item }: { item: UploadItem }) {
  const { t } = useT();
  const { cancel, retry, dismiss } = useUploads();
  const text = useUploadText();
  const active = ACTIVE_PHASES.has(item.phase);

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-fg" title={item.title}>{item.title}</p>
          <p className={cn('mt-0.5 text-xs', item.phase === 'error' ? 'font-semibold text-danger' : 'text-fg-subtle')}>
            {text.itemLine(item)}
          </p>
        </div>
        {active && (
          <IconButton size="sm" label={`${t.upload.cancelUpload}: ${item.title}`} tooltip={false} icon={<IconX size={15} />} onClick={() => cancel(item.id)} />
        )}
        {item.phase === 'done' && item.assetId && (
          <Link
            to={`/videos/${item.assetId}`}
            className="shrink-0 rounded-sm text-[13px] font-bold text-accent-text underline-offset-4 hover:underline"
          >
            {t.upload.open}
          </Link>
        )}
      </div>
      {item.phase === 'uploading' && (
        <ProgressBar className="mt-2" size="sm" value={item.percent} showValue={false} aria-label={`${t.upload.progressLabel}: ${item.title}`} />
      )}
      {(item.phase === 'creating' || item.phase === 'importing' || item.phase === 'starting') && (
        <ProgressBar className="mt-2" size="sm" showValue={false} aria-label={`${t.upload.progressLabel}: ${item.title}`} />
      )}
      {item.phase === 'error' && (
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => retry(item.id)}>{t.common.retry}</Button>
          <Button size="sm" variant="ghost" onClick={() => dismiss(item.id)}>
            {item.failedAt === 'process' ? t.common.dismiss : t.common.remove}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Room under the page for the tray: its height plus its bottom offset and a gap. */
const TRAY_CLEARANCE_VAR = '--hv-tray-clearance';
const TRAY_MARGIN_PX = 16 + 16;

function useTrayClearance(ref: RefObject<HTMLElement | null>, shown: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!shown || !el) {
      root.style.removeProperty(TRAY_CLEARANCE_VAR);
      return;
    }
    const measure = () => root.style.setProperty(TRAY_CLEARANCE_VAR, `${Math.ceil(el.getBoundingClientRect().height) + TRAY_MARGIN_PX}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(TRAY_CLEARANCE_VAR);
    };
  }, [ref, shown]);
}

/**
 * Left edge of the tray: beside the desktop sidebar (which can be collapsed),
 * at the page margin when the sidebar is hidden (phones).
 */
function useSidebarOffset(): number {
  const [left, setLeft] = useState(16);
  useEffect(() => {
    const sidebar = document.getElementById('hv-sidebar');
    if (!sidebar) return;
    const measure = () => setLeft(sidebar.offsetParent === null ? 16 : sidebar.getBoundingClientRect().width + 16);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sidebar);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return left;
}
