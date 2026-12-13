import { createContext, useContext, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from './cn.js';

export interface TabItem {
  value: string;
  label: ReactNode;
  /**
   * Count chip after the label (totals across all pages, not just the visible
   * one). A string carries a formatted or partial figure, such as "2,000+".
   */
  count?: number | string;
  icon?: ReactNode;
  disabled?: boolean;
}

interface TabsContextValue {
  baseId: string;
  value: string;
  hasPanels: boolean;
}

const TabsContext = createContext<TabsContextValue | null>(null);

export interface TabsProps {
  items: TabItem[];
  /** Accessible name of the tab list. */
  label: string;
  /** Controlled value. Ignored when `param` is set. */
  value?: string;
  onValueChange?: (value: string) => void;
  /**
   * Keep the selected tab in this URL search parameter (e.g. `?status=ready`),
   * so it survives a reload and the back button. The first item is the default
   * and is not written to the URL.
   */
  param?: string;
  /** Render `TabPanel`s as children; without them the tabs act as filters. */
  children?: ReactNode;
  className?: string;
  /** Extra content at the right end of the tab bar (sort, view toggle). */
  end?: ReactNode;
}

/**
 * Underline tabs. Arrow keys move between tabs (selection follows focus),
 * Home/End jump to the ends; only the selected tab is in the Tab order.
 */
export function Tabs(props: TabsProps) {
  return props.param ? <UrlTabs {...props} param={props.param} /> : <TabsView {...props} value={props.value ?? props.items[0]?.value ?? ''} />;
}

function UrlTabs({ param, onValueChange, ...props }: TabsProps & { param: string }) {
  const [params, setParams] = useSearchParams();
  const fallback = props.items[0]?.value ?? '';
  const raw = params.get(param);
  const value = raw && props.items.some((i) => i.value === raw) ? raw : fallback;
  const change = (next: string) => {
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === fallback) p.delete(param);
      else p.set(param, next);
      return p;
    }, { replace: true });
    onValueChange?.(next);
  };
  return <TabsView {...props} value={value} onValueChange={change} />;
}

function TabsView({ items, label, value, onValueChange, children, className, end }: TabsProps & { value: string }) {
  const baseId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const hasPanels = children != null;

  const enabled = items.filter((i) => !i.disabled);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Start from the focused tab: a URL-synced value can lag one render behind fast key presses.
    const focused = (e.target as HTMLElement).closest<HTMLElement>('[role="tab"]')?.dataset.value ?? value;
    const idx = enabled.findIndex((i) => i.value === focused);
    let next: TabItem | undefined;
    if (e.key === 'ArrowRight') next = enabled[(idx + 1) % enabled.length];
    else if (e.key === 'ArrowLeft') next = enabled[(idx - 1 + enabled.length) % enabled.length];
    else if (e.key === 'Home') next = enabled[0];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    if (!next) return;
    e.preventDefault();
    onValueChange?.(next.value);
    listRef.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus();
  };

  return (
    <TabsContext.Provider value={{ baseId, value, hasPanels }}>
      <div className={cn('flex min-h-[55px] items-stretch gap-6 border-b border-border', className)}>
        <div
          ref={listRef}
          role="tablist"
          aria-label={label}
          aria-orientation="horizontal"
          onKeyDown={onKeyDown}
          className="-mb-px flex min-w-0 items-stretch gap-6 overflow-x-auto [scrollbar-width:none]"
        >
          {items.map((item) => {
            const selected = item.value === value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                id={`${baseId}-tab-${item.value}`}
                data-value={item.value}
                aria-selected={selected}
                aria-controls={hasPanels ? `${baseId}-panel-${item.value}` : undefined}
                tabIndex={selected ? 0 : -1}
                disabled={item.disabled}
                onClick={() => onValueChange?.(item.value)}
                className={cn(
                  'relative flex shrink-0 items-center gap-[7px] whitespace-nowrap border-b-[3px] pt-[3px] text-sm transition-colors duration-150',
                  'focus-visible:outline-offset-[-2px]! disabled:opacity-50',
                  selected ? 'border-accent font-[750] text-fg' : 'border-transparent font-semibold text-fg-muted hover:text-fg',
                )}
              >
                {item.icon}
                {item.label}
                {item.count !== undefined && (
                  <span
                    className={cn(
                      'rounded-xs border px-1.5 py-px font-mono text-[11px] font-semibold leading-4 tabular-nums',
                      selected ? 'border-transparent bg-accent text-accent-foreground' : 'border-border bg-surface-raised text-fg-muted',
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {end && <div className="ml-auto flex shrink-0 items-center gap-2">{end}</div>}
      </div>
      {children}
    </TabsContext.Provider>
  );
}

/** Content of one tab; rendered only while its tab is selected. */
export function TabPanel({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('TabPanel must be rendered inside Tabs');
  if (ctx.value !== value) return null;
  return (
    <div
      role="tabpanel"
      id={`${ctx.baseId}-panel-${value}`}
      aria-labelledby={`${ctx.baseId}-tab-${value}`}
      tabIndex={0}
      className={cn('focus-visible:outline-offset-4!', className)}
    >
      {children}
    </div>
  );
}
