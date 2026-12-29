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
 * Whether the browser has interest invokers (`interestfor` opening a `popover="hint"` on hover and focus).
 * Read each time, so a test can add or remove the property.
 */
export function supportsInterestFor(): boolean {
  if (typeof HTMLElement === 'undefined') return false;
  return [HTMLElement, globalThis.HTMLButtonElement, globalThis.HTMLAnchorElement]
    .some((type) => !!type && 'interestForElement' in type.prototype);
}
