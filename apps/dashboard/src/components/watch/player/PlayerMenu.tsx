import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CheckIcon, ChevronIcon } from './icons.js';

export interface PlayerMenuItem {
  key: string;
  label: string;
  /** Radio items (speed, quality) carry their state; plain items leave it undefined. */
  checked?: boolean;
  /** Current value shown on the right of an item that opens a submenu. */
  detail?: string;
  submenu?: boolean;
  onSelect: () => void;
}

interface PlayerMenuProps {
  id: string;
  label: string;
  items: PlayerMenuItem[];
  /** Back to the parent menu (a submenu of the compact settings menu). */
  onBack?: () => void;
  backLabel?: string;
  /** `restoreFocus`: Escape returns to the trigger; a click outside does not. */
  onClose: (restoreFocus: boolean) => void;
}

/**
 * A menu drawn inside the player (so it also works in fullscreen), above the
 * control bar. Keyboard: arrows, Home and End move; Enter or Space picks;
 * Escape closes (or goes back from a submenu) and returns focus; Tab closes.
 */
export function PlayerMenu({ id, label, items, onBack, backLabel, onClose }: PlayerMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'));
    const checked = buttons.find((b) => b.getAttribute('aria-checked') === 'true' && !b.dataset.back);
    (checked ?? buttons.find((b) => !b.dataset.back) ?? buttons[0])?.focus();
  }, [items.length, label]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    switch (e.key) {
      case 'ArrowDown': next = (index + 1) % buttons.length; break;
      case 'ArrowUp': next = (index - 1 + buttons.length) % buttons.length; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      case 'ArrowLeft':
        // Consumed even at the top level, so it never seeks the video behind the menu.
        e.preventDefault();
        e.stopPropagation();
        if (onBack) onBack();
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        if (onBack) onBack();
        else onClose(true);
        return;
      case 'Tab':
        onClose(false);
        return;
      default:
        // Every other key stays in the menu: the player's shortcuts must not fire behind it.
        if (e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    buttons[next]?.focus();
  };

  return (
    <div ref={ref} id={id} role="menu" aria-label={label} className="hp-menu" onKeyDown={onKeyDown}>
      {onBack && (
        <button type="button" role="menuitem" data-back="1" className="hp-menu-item hp-menu-back" onClick={onBack}>
          <ChevronIcon back />
          <span>{backLabel ?? label}</span>
        </button>
      )}
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked === undefined ? undefined : item.checked}
          aria-haspopup={item.submenu ? 'menu' : undefined}
          className="hp-menu-item"
          data-checked={item.checked ? '' : undefined}
          onClick={item.onSelect}
          onKeyDown={(e) => {
            if (item.submenu && e.key === 'ArrowRight') {
              e.preventDefault();
              e.stopPropagation();
              item.onSelect();
            }
          }}
        >
          {item.checked !== undefined && <span className="hp-menu-check">{item.checked && <CheckIcon />}</span>}
          <span className="hp-menu-label">{item.label}</span>
          {item.detail && <span className="hp-menu-detail">{item.detail}</span>}
          {item.submenu && <ChevronIcon />}
        </button>
      ))}
    </div>
  );
}
