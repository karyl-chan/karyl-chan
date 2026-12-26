/**
 * Placing a popover or a menu against what it belongs to.
 *
 * Master UI's `popover` and `menu` stylesheets place themselves with CSS anchor positioning (the theme's
 * `--anchored` recipe): `position-area` against the element's default anchor, read through
 * `--anchored-block` / `--anchored-inline`. These helpers name the anchor and turn a placement into those
 * two properties. A point with no element (a virtual element) is placed at its coordinates instead, the way
 * Master UI's context menu is.
 */

/** A rectangle-only stand-in for an element: anchors a popover to a point, a text range or a canvas spot. */
export interface VirtualElement {
  getBoundingClientRect(): Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left' | 'width' | 'height' | 'x' | 'y'>;
  contextElement?: Element;
}

export type Placement =
  | 'top' | 'top-start' | 'top-end'
  | 'bottom' | 'bottom-start' | 'bottom-end'
  | 'left' | 'left-start' | 'left-end'
  | 'right' | 'right-start' | 'right-end';

/** A virtual element at a viewport point. */
export function createVirtualElement(x: number, y: number, contextElement?: Element): VirtualElement {
  return {
    contextElement,
    getBoundingClientRect: () => ({ width: 0, height: 0, top: y, right: x, bottom: y, left: x, x, y }),
  };
}

/** A virtual element at the pointer of a mouse event. */
export function createVirtualElementFromEvent(event: MouseEvent): VirtualElement {
  return createVirtualElement(event.clientX, event.clientY);
}

export function isElement(value: unknown): value is HTMLElement {
  return typeof HTMLElement !== 'undefined' && value instanceof HTMLElement;
}

/**
 * The `--anchored-block` / `--anchored-inline` pair (and the margin that keeps the gap on the right axis)
 * for a placement. The start/end half says which edge of the anchor the popover lines up with.
 */
export function placementStyle(placement: Placement): Record<string, string> {
  const [side, align] = placement.split('-') as [string, 'start' | 'end' | undefined];
  const gap = 'var(--anchored-gap, 6px)';
  if (side === 'top' || side === 'bottom') {
    return {
      '--anchored-block': side === 'top' ? 'block-start' : 'block-end',
      '--anchored-inline': align === 'start' ? 'span-inline-end' : align === 'end' ? 'span-inline-start' : 'center',
    };
  }
  return {
    '--anchored-block': align === 'start' ? 'span-block-end' : align === 'end' ? 'span-block-start' : 'center',
    '--anchored-inline': side === 'left' ? 'inline-start' : 'inline-end',
    margin: `0 ${gap}`,
  };
}

/** Inline style that pins a popover at a point (a virtual element), as Master UI's context menu does. */
export function pointStyle(anchor: VirtualElement): Record<string, string> {
  const rect = anchor.getBoundingClientRect();
  return {
    inset: `${Math.round(rect.bottom)}px auto auto ${Math.round(rect.left)}px`,
    margin: '0',
    'position-area': 'none',
  };
}

let names = 0;

/**
 * Names `element` as the anchor of `popover` until the returned function is called. Each pairing gets its own
 * name, so one element can anchor several popovers over its life without them reading each other's.
 */
export function anchorTo(element: HTMLElement, popover: HTMLElement): () => void {
  const name = `--karyl-anchor-${++names}`;
  const previous = element.style.getPropertyValue('anchor-name');
  element.style.setProperty('anchor-name', name);
  popover.style.setProperty('position-anchor', name);
  return () => {
    if (element.style.getPropertyValue('anchor-name') === name) {
      if (previous) element.style.setProperty('anchor-name', previous);
      else element.style.removeProperty('anchor-name');
    }
    if (popover.style.getPropertyValue('position-anchor') === name) popover.style.removeProperty('position-anchor');
  };
}

/** Keep a point-placed popover inside the viewport once it has a size. */
export function keepInViewport(popover: HTMLElement): void {
  const rect = popover.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const margin = 8;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - rect.width - margin));
  const top = rect.bottom > window.innerHeight - margin
    ? Math.max(margin, rect.top - rect.height)
    : rect.top;
  popover.style.setProperty('inset', `${Math.round(top)}px auto auto ${Math.round(left)}px`);
}
