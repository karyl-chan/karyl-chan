import { nextTick, onBeforeUnmount, onMounted, onUpdated, watch, type Ref, type WritableComputedRef } from 'vue';
import {
    anchorTo,
    isElement,
    keepInViewport,
    placementStyle,
    pointStyle,
    type Placement,
    type VirtualElement
} from '../lib/anchor';
import { hidePopover, isPopoverOpen, showPopover } from '../lib/top-layer';

export interface AnchoredPopoverOptions {
    /** The element with the `popover` attribute (Master UI's `popover` or `menu`). */
    popover: Ref<HTMLElement | null>;
    /** What it opens against: an element, a point, or nothing (the browser then centres it). */
    anchor: () => HTMLElement | VirtualElement | null;
    /** The open state the owner holds. Written back when the browser closes the popover. */
    open: Ref<boolean> | WritableComputedRef<boolean>;
    /** Which Master UI stylesheet draws it: what its modifiers do not place is placed here. */
    surface: 'popover' | 'menu';
    placement: () => Placement;
    /** At least as wide as the anchor element. */
    sameWidth?: () => boolean;
    /** Close on Escape when the popover is `manual` (an `auto` one always does). */
    closeOnEscape?: () => boolean;
}

/**
 * Drives a native popover from an owner's open state: opens it anchored to an element (CSS anchor
 * positioning, read by Master UI's `--anchored` recipe) or pinned at a point, and reports the browser's
 * own closes (light dismiss, Escape) back to the owner.
 *
 * Internal to @karyl-chan/ui: AppPopover and AppMenu share it.
 */
export function useAnchoredPopover(options: AnchoredPopoverOptions) {
    let release: (() => void) | null = null;

    function place(element: HTMLElement) {
        release?.();
        release = null;
        for (const property of [
            '--anchored-block', '--anchored-inline', 'margin', 'inset', 'position-area', 'transform-origin', 'min-width'
        ]) {
            element.style.removeProperty(property);
        }
        const anchor = options.anchor();
        if (isElement(anchor)) {
            release = anchorTo(anchor, element);
            for (const [property, value] of Object.entries(placementStyle(options.surface, options.placement()))) {
                element.style.setProperty(property, value);
            }
            if (options.sameWidth?.()) element.style.setProperty('min-width', 'anchor-size(width)');
        } else if (anchor) {
            for (const [property, value] of Object.entries(pointStyle(anchor))) {
                element.style.setProperty(property, value);
            }
        }
    }

    function sync() {
        const element = options.popover.value;
        if (!element) return;
        if (options.open.value && !isPopoverOpen(element)) {
            place(element);
            showPopover(element);
            const anchor = options.anchor();
            if (anchor && !isElement(anchor)) requestAnimationFrame(() => keepInViewport(element, anchor));
        } else if (!options.open.value && isPopoverOpen(element)) {
            hidePopover(element);
        }
    }

    /** The browser's toggle event: tell the owner when the popover closed by itself. */
    function onToggle(event: Event) {
        const state = (event as ToggleEvent).newState;
        const shown = state ? state === 'open' : !!options.popover.value && isPopoverOpen(options.popover.value);
        if (!shown) {
            release?.();
            release = null;
        }
        if (shown !== options.open.value) options.open.value = shown;
    }

    function onKeydown(event: KeyboardEvent) {
        if (event.key !== 'Escape' || !options.open.value) return;
        if (options.popover.value?.getAttribute('popover') !== 'manual') return;
        if (options.closeOnEscape?.() === false) return;
        event.stopPropagation();
        options.open.value = false;
    }

    // Opened from the start, or later by the owner.
    onMounted(() => nextTick(sync));
    watch(() => options.open.value, () => nextTick(sync), { flush: 'post' });
    watch(() => options.anchor(), () => {
        const element = options.popover.value;
        if (element && options.open.value && isPopoverOpen(element)) {
            place(element);
        }
    });
    onBeforeUnmount(() => {
        release?.();
        const element = options.popover.value;
        if (element) hidePopover(element);
    });

    return {
        onToggle,
        onKeydown,
        /** Place it again: after the anchor moved, or a virtual anchor was mutated in place. */
        update: () => {
            const element = options.popover.value;
            if (element && isPopoverOpen(element)) place(element);
        }
    };
}

/**
 * Tells assistive tech what the trigger opens and whether it is open: `aria-haspopup` and `aria-expanded` on the
 * slotted trigger, the first element in its `display: contents` wrapper. Set again after each render, since the
 * caller's slot may swap the element. An `aria-haspopup` the caller wrote is kept.
 */
export function useTriggerAria(
    wrap: Ref<HTMLElement | null>,
    open: Ref<boolean> | WritableComputedRef<boolean>,
    haspopup: 'menu' | 'dialog'
) {
    function apply() {
        const element = wrap.value?.firstElementChild;
        if (!element) return;
        if (!element.hasAttribute('aria-haspopup')) element.setAttribute('aria-haspopup', haspopup);
        element.setAttribute('aria-expanded', open.value ? 'true' : 'false');
    }
    watch([wrap, () => open.value], apply, { flush: 'post' });
    onMounted(apply);
    onUpdated(apply);
}

/**
 * The trigger of a light-dismissable popover. A press on the trigger of an open popover first light-dismisses
 * it, then clicks; without this the click would open it again. The trigger remembers whether the popover was
 * open when the press began, and a click from the keyboard (no press) just toggles.
 */
export function useTriggerPress(open: Ref<boolean> | WritableComputedRef<boolean>) {
    let openAtPress: boolean | null = null;
    return {
        onPointerdown() {
            openAtPress = open.value;
        },
        onClick() {
            const was = openAtPress ?? open.value;
            openAtPress = null;
            open.value = !was;
        }
    };
}
