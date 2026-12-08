/**
 * Small guards around the top layer (`<dialog>` and `popover`), so a browser or a test DOM that lacks part of
 * it degrades instead of throwing.
 */

/** Whether a popover element is showing. */
export function isPopoverOpen(element: HTMLElement): boolean {
  // `data-popover-open` is the test DOM's stand-in (vitest.setup.ts); a browser never sets it.
  if (element.hasAttribute('data-popover-open')) return true;
  try {
    return element.matches(':popover-open');
  } catch {
    return false;
  }
}

export function showPopover(element: HTMLElement): void {
  if (!isPopoverOpen(element)) element.showPopover?.();
}

export function hidePopover(element: HTMLElement): void {
  if (isPopoverOpen(element)) element.hidePopover?.();
}
