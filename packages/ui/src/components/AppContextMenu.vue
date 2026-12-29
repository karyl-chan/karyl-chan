<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from 'vue';
import { contextMenu, menu as menuBehavior } from '@master/ui/behaviors/menu.js';
import { useBreakpoint } from '../composables/use-breakpoint';
import { isPopoverOpen } from '../lib/top-layer';
import AppModal from './AppModal.vue';

/**
 * AppContextMenu — a Master UI `menu` of actions that takes the place of the browser's context menu: it opens at
 * the pointer, or at an element, instead of against a trigger of its own.
 *
 * - Desktop: a native `popover` with the classes `menu menu-context`, pinned at the point (`--menu-x`,
 *   `--menu-y`) and turned back at the window's edges by Master UI's stylesheet. Master UI's menu behavior gives
 *   it the keys of a menu: focus moves to the first item on open, the arrows, Home, End and typed letters move
 *   through the items. Escape and Tab close it, and focus goes back to the element it was opened for (unless an
 *   item moved it somewhere on purpose).
 * - Phone-sized viewport: the items in a sheet that rises from the bottom, as AppMenu's.
 *
 * Two ways to open it:
 *   1. `target` (and `on`): the element whose context menu it is. Master UI's `contextMenu` behavior opens it on
 *      a right click, a long press (iOS too), the ContextMenu key and Shift+F10, the keys at the middle of the
 *      element. With `on`, a selector, it opens only for the items of the target that match (one menu for the
 *      rows of a list); elsewhere the browser keeps its own menu. The target must be focusable to hear the keys.
 *   2. `openAt(event, element?)`, exposed: from the caller's own `@contextmenu` or key handler. A mouse event
 *      with a position opens at the pointer; a keyboard event, or a `contextmenu` the keyboard raised (no
 *      position), opens at the middle of `element` (default: the event's `currentTarget`).
 *
 * The element it opened for is emitted with `open`, and given to the slot as `item`, so one menu can serve many
 * rows. Items are Master UI markup in the default slot:
 *
 *   <AppContextMenu :target="list" on="[data-row]" aria-label="Row actions" drawer-title="Row" @open="row = $event">
 *     <button type="button" class="menu-item" role="menuitem" @click="rename(row)">Rename</button>
 *     <hr class="menu-separator">
 *     <button type="button" class="menu-item menu-item-danger" role="menuitem" @click="remove(row)">Delete</button>
 *   </AppContextMenu>
 *
 * A click on an item closes the menu unless `closeOnItemClick` is false; the menu closes and focus goes back
 * before the item's own handler runs, so a dialog the item opens keeps the focus it takes.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    /** The element whose context menu this is. Without it, open the menu with `openAt`. */
    target?: HTMLElement | null;
    /** A selector for the items of `target` the menu opens for. */
    on?: string;
    /** Close after a click on an item. */
    closeOnItemClick?: boolean;
    /** Heading of the sheet on a phone. */
    drawerTitle?: string;
}>(), {
    target: null,
    on: undefined,
    closeOnItemClick: true,
    drawerTitle: ''
});

const emit = defineEmits<{
    /** The menu opened for this element: the target, its item that matches `on`, or `openAt`'s element. */
    (e: 'open', element: HTMLElement): void;
    (e: 'close'): void;
}>();

const { isMobile } = useBreakpoint();

const menuEl = ref<HTMLElement | null>(null);
const sheetOpen = ref(false);
/** The element the menu is open for, and where focus goes back to. */
const forEl = shallowRef<HTMLElement | null>(null);

function isOpen(): boolean {
    return sheetOpen.value || (!!menuEl.value && isPopoverOpen(menuEl.value));
}

function remember(element: HTMLElement | null) {
    forEl.value = element;
}

/** Back to the element the menu was opened for, unless focus already went somewhere on purpose. */
function restoreFocus() {
    const origin = forEl.value;
    if (!origin?.isConnected) return;
    const active = document.activeElement;
    if (!active || active === document.body || menuEl.value?.contains(active)) {
        origin.focus({ preventScroll: true });
    }
}

/** Shows the menu at a viewport point: the popover on a desktop, the sheet on a phone. */
function show(x: number, y: number) {
    if (isMobile.value) {
        showSheet();
        return;
    }
    const element = menuEl.value;
    if (!element) return;
    element.style.setProperty('--menu-x', `${Math.round(x)}px`);
    element.style.setProperty('--menu-y', `${Math.round(y)}px`);
    // Shown again, an open menu moves to the new place, as Master UI's context menu does.
    if (isPopoverOpen(element)) element.hidePopover();
    element.showPopover();
}

function openSheet() {
    if (sheetOpen.value) return;
    sheetOpen.value = true;
    if (forEl.value) emit('open', forEl.value);
}

/*
 * A finger's long press has its click still to come when the menu opens: on its release, or after it. The sheet
 * light-dismisses, so that click, landing on its backdrop, would close it at once. It opens once the click has
 * come (and is not sent on: it belongs to the press that opened the menu), or a moment after the release.
 */
const clickWait = 400;
let touchDown = false;
let touchEndedAt = -Infinity;
let waitsForRelease = false;
let stopWaiting = () => {};

function showSheet() {
    if (sheetOpen.value) return;
    if (touchDown) {
        waitsForRelease = true;
        return;
    }
    if (performance.now() - touchEndedAt < clickWait) {
        afterTheClick();
        return;
    }
    openSheet();
}

function afterTheClick() {
    stopWaiting();
    const finish = () => {
        stopWaiting();
        openSheet();
    };
    const onClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        finish();
    };
    const timer = setTimeout(finish, clickWait);
    document.addEventListener('click', onClick, true);
    stopWaiting = () => {
        clearTimeout(timer);
        document.removeEventListener('click', onClick, true);
        stopWaiting = () => {};
    };
}

function close() {
    waitsForRelease = false;
    stopWaiting();
    if (sheetOpen.value) {
        sheetOpen.value = false;
        emit('close');
    }
    const element = menuEl.value;
    if (element && isPopoverOpen(element)) element.hidePopover();
}

/*
 * Some engines send `contextmenu` while the secondary button is still down; an `auto` popover opened then is
 * light-dismissed by that same release. Opening waits for the release, as in Master UI's context menu.
 */
let secondaryDown = false;
let pending: (() => void) | null = null;
function onPointerdown(event: PointerEvent) {
    secondaryDown = event.button === 2 || (event.button === 0 && event.ctrlKey && event.pointerType === 'mouse');
    if (event.pointerType === 'touch' && event.isPrimary) touchDown = true;
}
function touchEnded(event: PointerEvent) {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    touchDown = false;
    touchEndedAt = performance.now();
    if (waitsForRelease) {
        waitsForRelease = false;
        afterTheClick();
    }
}
function onPointerup(event: PointerEvent) {
    secondaryDown = false;
    touchEnded(event);
    const run = pending;
    pending = null;
    run?.();
}
function onPointercancel(event: PointerEvent) {
    secondaryDown = false;
    pending = null;
    touchEnded(event);
}
onMounted(() => {
    document.addEventListener('pointerdown', onPointerdown, true);
    document.addEventListener('pointerup', onPointerup, true);
    document.addEventListener('pointercancel', onPointercancel, true);
});
onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onPointerdown, true);
    document.removeEventListener('pointerup', onPointerup, true);
    document.removeEventListener('pointercancel', onPointercancel, true);
    pending = null;
    stopWaiting();
});

/** The middle of an element: where the keyboard, which has no pointer, opens the menu. */
function middleOf(element: Element): [number, number] {
    const box = element.getBoundingClientRect();
    return [box.left + box.width / 2, box.top + box.height / 2];
}

/**
 * Opens the menu for `element` (default: the event's `currentTarget`): at the pointer of a mouse event, or at
 * the middle of the element for a keyboard event or a `contextmenu` the keyboard raised. Takes over the
 * browser's own menu.
 */
function openAt(event: MouseEvent | KeyboardEvent, element?: HTMLElement | null) {
    event.preventDefault();
    const at = element ?? (event.currentTarget instanceof HTMLElement ? event.currentTarget : null);
    remember(at);
    const pointer = typeof MouseEvent !== 'undefined' && event instanceof MouseEvent && (event.clientX || event.clientY);
    const place = (): [number, number] => {
        if (pointer) return [(event as MouseEvent).clientX, (event as MouseEvent).clientY];
        return at ? middleOf(at) : [0, 0];
    };
    const run = () => show(...place());
    if (pointer && secondaryDown) pending = run;
    else run();
}

/*
 * The `target` path. Master UI's contextMenu() does the gestures and the placing; this only learns which element
 * the menu is for, from the same events, in the capture phase, before the behavior opens it.
 */
function itemOf(event: Event): HTMLElement | null {
    const target = props.target;
    if (!target) return null;
    if (!props.on) return target;
    const found = event.target instanceof Element ? event.target.closest(props.on) : null;
    return found instanceof HTMLElement && target.contains(found) ? found : null;
}
function onTargetContextmenu(event: Event) {
    if (menuEl.value?.contains(event.target as Node)) return;
    const item = itemOf(event);
    if (item) remember(item);
}
function onTargetKeydown(event: KeyboardEvent) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    if (menuEl.value?.contains(event.target as Node)) return;
    const item = itemOf(event);
    if (item) remember(item);
}
watchEffect((onCleanup) => {
    const target = props.target;
    const element = menuEl.value;
    if (!target || !element) return;
    const on = props.on;
    target.addEventListener('contextmenu', onTargetContextmenu, true);
    target.addEventListener('keydown', onTargetKeydown, true);
    const detach = contextMenu(target, element, on ? { on } : {});
    onCleanup(() => {
        detach();
        target.removeEventListener('contextmenu', onTargetContextmenu, true);
        target.removeEventListener('keydown', onTargetKeydown, true);
    });
}, { flush: 'post' });

watchEffect((onCleanup) => {
    const element = menuEl.value;
    if (!element || typeof element.showPopover !== 'function') return;
    onCleanup(menuBehavior(element));
}, { flush: 'post' });

/**
 * The behavior shows the popover itself. On a phone the sheet opens instead: the popover's opening is cancelled
 * where the browser lets it be (`beforetoggle`), and is closed at once where it does not.
 */
function onBeforetoggle(event: Event) {
    if ((event as ToggleEvent).newState !== 'open' || !isMobile.value) return;
    event.preventDefault();
    show(0, 0);
}
function onToggle(event: Event) {
    const element = menuEl.value;
    if (!element) return;
    const state = (event as ToggleEvent).newState;
    const shown = state ? state === 'open' : isPopoverOpen(element);
    if (shown && isMobile.value) {
        element.hidePopover();
        show(0, 0);
        return;
    }
    if (shown) {
        if (forEl.value) emit('open', forEl.value);
        return;
    }
    restoreFocus();
    emit('close');
}

function onKeydown(event: KeyboardEvent) {
    // A submenu closes itself on Escape and prevents the key: one press closes one level.
    if (event.defaultPrevented) return;
    if (event.key !== 'Escape' && event.key !== 'Tab') return;
    if (!isOpen()) return;
    // Back to the element the menu is for, not on through the page from a hidden item.
    event.preventDefault();
    event.stopPropagation();
    close();
    forEl.value?.focus({ preventScroll: true });
}

/**
 * Capture phase, so the menu is closed and focus is back on its element before the item's own handler runs: a
 * dialog the item opens then keeps the focus it takes.
 */
function onItemClick(event: MouseEvent) {
    if (!props.closeOnItemClick) return;
    const item = (event.target as Element | null)?.closest('.menu-item, [role^="menuitem"]');
    if (!item || item.matches(':disabled, [aria-disabled="true"]')) return;
    // An item that opens a submenu stays: the submenu is the next step.
    if (item.getAttribute('aria-haspopup') === 'menu') return;
    close();
    forEl.value?.focus({ preventScroll: true });
}

defineExpose({ openAt, close, isOpen });
</script>

<template>
    <Teleport to="body">
        <div
            ref="menuEl"
            popover="auto"
            class="menu menu-context"
            role="menu"
            v-bind="$attrs"
            @beforetoggle="onBeforetoggle"
            @toggle="onToggle"
            @keydown="onKeydown"
            @click.capture="onItemClick"
        >
            <slot v-if="!isMobile" :close="close" :item="forEl" />
        </div>
    </Teleport>

    <AppModal
        v-if="isMobile"
        :visible="sheetOpen"
        :title="drawerTitle"
        :aria-label="drawerTitle ? undefined : ($attrs['aria-label'] as string | undefined)"
        @close="close"
    >
        <div class="karyl-menu-sheet" role="menu" @click.capture="onItemClick">
            <slot :close="close" :item="forEl" />
        </div>
    </AppModal>
</template>

<style scoped>
/* As AppMenu's sheet (see there): the list repeats what a menu's items read from it. */
.karyl-menu-sheet {
    --menu-inset: 4px;
    --menu-item-radius: var(--radius-control-sm);
    margin-inline: calc(-1 * (var(--menu-inset) + .5rem));
    padding: var(--menu-inset);
    color: var(--color-text-strong);
    font: 400 var(--font-size-control)/1.2 var(--font-family-sans);
    font-feature-settings: inherit;
}
</style>
