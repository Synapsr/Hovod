/**
 * Actions outside a page that would drop its unsaved edits (switching or
 * creating an organization, signing out) ask that page first. A page with
 * unsaved edits registers how to ask; the action runs once the user agrees,
 * before any side effect such as storing another session.
 */
type Ask = (proceed: () => void) => void;

let ask: Ask | null = null;
let leaving = false;

/** Registers how to ask about unsaved edits; returns the unregister function. */
export function setLeaveAsker(fn: Ask): () => void {
  ask = fn;
  return () => {
    if (ask === fn) ask = null;
  };
}

/** Runs `proceed` now, or once the user agrees to drop the unsaved edits. */
export function confirmLeave(proceed: () => void): void {
  if (ask) ask(proceed);
  else proceed();
}

/** True once the page is being left on purpose: the browser's own prompt is skipped. */
export function isLeavingPage(): boolean {
  return leaving;
}

/** Loads another page after the user already agreed (no second prompt from the browser). */
export function leavePage(href: string): void {
  leaving = true;
  window.location.href = href;
}

/** Reloads the page after the user asked for it (no second prompt from the browser). */
export function reloadPage(): void {
  leaving = true;
  window.location.reload();
}
