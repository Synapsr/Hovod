import type { ReactNode, SVGProps } from 'react';
import { useT } from '../../lib/i18n/index.js';
import {
  DropdownMenu,
  IconLayoutGrid,
  IconList,
  MenuRadioItem,
  Skeleton,
  buttonClasses,
  cn,
} from '../ui/index.js';
import { SORT_KEYS, type SortKey, type ViewMode } from './params.js';

/** Lucide "arrow-down-wide-narrow" (ISC), in the kit's stroke. */
function IconSort({ size = 16, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="shrink-0" {...rest}>
      <path d="m3 16 4 4 4-4" /><path d="M7 20V4" /><path d="M11 4h10" /><path d="M11 8h7" /><path d="M11 12h4" />
    </svg>
  );
}

export function SortMenu({ value, onChange, showLabel = false }: { value: SortKey; onChange: (sort: SortKey) => void; showLabel?: boolean }) {
  const { t } = useT();
  const labels: Record<SortKey, string> = {
    newest: t.library.sortNewest,
    oldest: t.library.sortOldest,
    title: t.library.sortTitle,
    duration: t.library.sortDuration,
  };
  return (
    <DropdownMenu
      align="end"
      label={t.library.sortLabel}
      trigger={(props, { open }) => (
        <button
          type="button"
          {...props}
          aria-label={`${t.library.sortLabel}: ${labels[value]}`}
          className={buttonClasses({ variant: 'ghost', size: 'sm', className: cn('-ml-1 px-2 text-fg-muted sm:ml-0 sm:px-2.5', open && 'bg-surface-raised text-fg') })}
        >
          <IconSort size={16} />
          <span className={showLabel ? undefined : 'hidden sm:inline'}>{labels[value]}</span>
        </button>
      )}
    >
      {SORT_KEYS.map((key) => (
        <MenuRadioItem key={key} checked={value === key} onSelect={() => onChange(key)}>{labels[key]}</MenuRadioItem>
      ))}
    </DropdownMenu>
  );
}

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (view: ViewMode) => void }) {
  const { t } = useT();
  const options: Array<{ value: ViewMode; label: string; icon: ReactNode }> = [
    { value: 'grid', label: t.library.viewGrid, icon: <IconLayoutGrid size={16} /> },
    { value: 'list', label: t.library.viewList, icon: <IconList size={16} /> },
  ];
  return (
    <div role="group" aria-label={t.library.viewLabel} className="flex rounded-md border border-border bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => onChange(o.value)}
          className={cn(
            'grid h-7 w-8 place-items-center rounded-sm transition-colors duration-150',
            value === o.value ? 'bg-surface-raised text-fg shadow-sm' : 'text-fg-subtle hover:text-fg',
          )}
        >
          {o.icon}
        </button>
      ))}
    </div>
  );
}

export const GRID_CLASSES = 'grid grid-cols-1 gap-x-5 gap-y-7 min-[520px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

export function LibrarySkeleton({ view }: { view: ViewMode }) {
  if (view === 'list') {
    return (
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-2.5">
            <Skeleton className="aspect-video w-24 shrink-0 rounded-md sm:w-28" />
            <div className="flex-1">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="mt-2 h-3 w-1/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={GRID_CLASSES} aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i}>
          <Skeleton className="aspect-video w-full rounded-[10px]" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
