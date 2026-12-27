/**
 * Placing a popover or a menu against what it belongs to.
 *
 * Master UI's `popover` and `menu` stylesheets place themselves with CSS anchor positioning (the theme's
 * `--anchored` recipe): `position-area` against the element's default anchor, read through
 * `--anchored-block` / `--anchored-inline`. These helpers name the anchor and turn a placement into Master UI's
 * modifier classes, or into those two properties where it has no class. A point with no element (a virtual
 * element) is placed at its coordinates instead, the way Master UI's context menu is.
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

type Side = 'top' | 'bottom' | 'left' | 'right';
/** Which edge of the anchor the popover lines up with; centred on it without one. */
type Align = 'start' | 'end' | undefined;

function parts(placement: Placement): [Side, Align] {
  return placement.split('-') as [Side, Align];
}

/**
 * Master UI's modifiers for a placement: `popover-top`, `popover-inline-start` / `popover-inline-end` (beside the
 * anchor), `popover-end`, `popover-center`, `menu-top`, `menu-end`. They also set the margins, where the popover
 * goes when it does not fit, and the edge it grows from. Opening below, lined up with the start edge, is the default
 * and has no class. A menu has no modifier for a side or for the middle: `placementStyle` stands in.
 */
export function placementClasses(surface: 'popover' | 'menu', placement: Placement): string[] {
  const [side, align] = parts(placement);
  const classes: string[] = [];
  const beside = side === 'left' || side === 'right';
  if (beside && surface === 'menu') return classes;
  if (beside) classes.push(side === 'left' ? 'popover-inline-start' : 'popover-inline-end');
  if (side === 'top') classes.push(`${surface}-top`);
  if (align === 'end') classes.push(`${surface}-end`);
  if (!align && surface === 'popover') classes.push('popover-center');
  return classes;
}

/**
 * The `--anchored` properties for a placement no class covers: a menu beside the anchor (with the recipe's own gap,
 * `--anchored-gap` or 6px, turned to that axis) or centred on it. `span-all` centres, as in `popover-center`.
 */
export function placementStyle(surface: 'popover' | 'menu', placement: Placement): Record<string, string> {
  if (surface === 'popover') return {};
  const [side, align] = parts(placement);
  if (side === 'top' || side === 'bottom') return align ? {} : { '--anchored-inline': 'span-all' };
  return {
    '--anchored-block': align === 'start' ? 'span-block-end' : align === 'end' ? 'span-block-start' : 'span-all',
    '--anchored-inline': side === 'left' ? 'inline-start' : 'inline-end',
    margin: '0 var(--anchored-gap, 6px)',
  };
}

/** Inline style that pins a popover at a point (a virtual element), as Master UI's context menu does. */
export function pointStyle(anchor: VirtualElement): Record<string, string> {
  const rect = anchor.getBoundingClientRect();
  return {
    inset: `${Math.round(rect.bottom)}px auto auto ${Math.round(rect.left)}px`,
    margin: '0',
    'position-area': 'none',
    'transform-origin': 'top left',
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

/**
 * Keep a popover placed at `anchor` inside the viewport once it has a size. Its layout size, not its drawn one: it
 * is still growing from Master UI's opening scale.
 */
export function keepInViewport(popover: HTMLElement, anchor: VirtualElement): void {
  const { offsetWidth: width, offsetHeight: height } = popover;
  if (!width && !height) return;
  const rect = anchor.getBoundingClientRect();
  // The half rem a Master UI popover keeps clear of the viewport's sides (popover.css).
  const margin = 8;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  const top = rect.bottom + height > window.innerHeight - margin
    ? Math.max(margin, rect.top - height)
    : rect.bottom;
  popover.style.setProperty('inset', `${Math.round(top)}px auto auto ${Math.round(left)}px`);
}
