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

/**
 * Whether the top layer holds something that closes on Escape by itself: a modal dialog or an `auto` popover.
 * Manual popovers (the toast region) do not count.
 */
export function escapeOwnedByTopLayer(document: Document = globalThis.document): boolean {
  // The `data-*` selectors are the test DOM's stand-ins (vitest.setup.ts); a browser never sets them.
  if (document.querySelector('dialog[data-modal], [popover="auto"][data-popover-open], [popover=""][data-popover-open]')) {
    return true;
  }
  try {
    return !!document.querySelector('dialog:modal, [popover="auto"]:popover-open, [popover=""]:popover-open');
  } catch {
    return false;
  }
}
