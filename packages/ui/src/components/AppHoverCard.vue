<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, useId, watch } from 'vue';
import { anchorTo, placementClasses, type Placement } from '../lib/anchor';
import { hidePopover, isPopoverOpen, showPopover, supportsInterestFor } from '../lib/top-layer';

/**
 * AppHoverCard — a preview shown on hover and focus: Master UI's `popover` as `popover="hint"`, opened by
 * `interestfor` on its trigger (interest invokers). No script opens it; the browser does, and on a touch screen
 * a long press does. The preview only adds to its trigger: the trigger is a link or a button that works on its
 * own, and nothing may be reachable in the preview alone.
 *
 * Three ways to wire the trigger:
 *   1. `#trigger` slot — wrapped in a `display: contents` span. Its first element gets `interestfor`, so it must
 *      be an `<a href>` or a `<button>` (the only elements interest invokers work on).
 *   2. `referenceEl` — one element elsewhere gets `interestfor`.
 *   3. `delegateRoot` + `delegateSelector` — every element under the root that matches the selector gets
 *      `interestfor`, now and as the content changes; one preview shared by many triggers, also inside `v-html`.
 *      Markup rendered as a string may also write `interestfor` itself: the id is the `id` slot prop and the
 *      exposed `id`.
 * The default slot gets `trigger`: the element the preview is for now (set on pointer over and focus, before
 * the browser shows it), so a shared preview renders the right content.
 *
 * `fallback`: where the browser has no interest invokers, show and hide the preview from pointer (mouse and
 * pen, not touch) and focus events after `openDelay` / `closeDelay`, and hide it on Escape. Without it such a
 * browser shows no preview, as Master UI's contract says, and the trigger stays a plain link or button.
 * The trigger's own clicks are never touched.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    referenceEl?: HTMLElement | null;
    delegateRoot?: HTMLElement | null;
    /** Which elements under `delegateRoot` are triggers. */
    delegateSelector?: string;
    placement?: Placement;
    fallback?: boolean;
    /** Fallback only: how long the pointer or focus stays before the preview shows (ms). */
    openDelay?: number;
    /** Fallback only: how long after the pointer or focus leaves the preview hides (ms). */
    closeDelay?: number;
}>(), {
    referenceEl: null,
    delegateRoot: null,
    delegateSelector: '',
    placement: 'bottom-start',
    fallback: false,
    openDelay: 500,
    closeDelay: 250
});

const emit = defineEmits<{
    (e: 'show', trigger: HTMLElement | null): void;
    (e: 'hide'): void;
}>();

const id = `karyl-hover-card-${useId()}`;
const triggerWrap = ref<HTMLElement | null>(null);
const popoverEl = ref<HTMLElement | null>(null);
/** The trigger the preview is for now. */
const active = shallowRef<HTMLElement | null>(null);

/** Where trigger events are listened for. */
function root(): HTMLElement | null {
    if (props.delegateRoot) return props.delegateRoot;
    if (props.referenceEl) return props.referenceEl;
    return triggerWrap.value;
}

function isDelegated() {
    return !!props.delegateRoot && !!props.delegateSelector;
}

/** The trigger an event target belongs to, if any. */
function triggerOf(target: EventTarget | null): HTMLElement | null {
    const element = target instanceof Element ? target : null;
    if (!element) return null;
    if (isDelegated()) {
        const match = element.closest(props.delegateSelector);
        return match instanceof HTMLElement && props.delegateRoot!.contains(match) ? match : null;
    }
    if (props.delegateRoot) return null;
    if (props.referenceEl) return props.referenceEl.contains(element) ? props.referenceEl : null;
    const first = triggerWrap.value?.firstElementChild;
    return first instanceof HTMLElement && first.contains(element) ? first : null;
}

// ── interestfor on the triggers ─────────────────────────────────────────
const tagged = new Set<HTMLElement>();
let observer: MutationObserver | null = null;

function tag(element: HTMLElement) {
    if (element.getAttribute('interestfor') !== id) element.setAttribute('interestfor', id);
    tagged.add(element);
}

function untagAll() {
    for (const element of tagged) {
        if (element.getAttribute('interestfor') === id) element.removeAttribute('interestfor');
    }
    tagged.clear();
}

function tagTriggers() {
    for (const element of [...tagged]) {
        if (!element.isConnected) tagged.delete(element);
    }
    if (isDelegated()) {
        props.delegateRoot!.querySelectorAll<HTMLElement>(props.delegateSelector).forEach(tag);
    } else if (props.referenceEl) {
        tag(props.referenceEl);
    } else if (!props.delegateRoot) {
        const first = triggerWrap.value?.firstElementChild;
        if (first instanceof HTMLElement) tag(first);
    }
}

// ── Showing ─────────────────────────────────────────────────────────────
let release: (() => void) | null = null;

function place() {
    release?.();
    release = null;
    const popover = popoverEl.value;
    if (popover && active.value) release = anchorTo(active.value, popover);
}

/** Before the browser shows it (and after, where `beforetoggle` is missing): line it up with its trigger. */
function onBeforeToggle(event: Event) {
    if ((event as ToggleEvent).newState === 'open') place();
}

function onToggle(event: Event) {
    const state = (event as ToggleEvent).newState;
    const shown = state ? state === 'open' : !!popoverEl.value && isPopoverOpen(popoverEl.value);
    if (shown) {
        if (!release) place();
        emit('show', active.value);
    } else {
        release?.();
        release = null;
        cancelTimers();
        emit('hide');
    }
}

/** Interest invokers name the trigger that showed the preview on the `interest` event. */
function onInterest(event: Event) {
    const source = (event as Event & { source?: Element | null }).source;
    if (source instanceof HTMLElement) {
        active.value = source;
        place();
    }
}

// ── Fallback: pointer and focus ─────────────────────────────────────────
let openTimer: ReturnType<typeof setTimeout> | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;

function cancelTimers() {
    if (openTimer) clearTimeout(openTimer);
    if (closeTimer) clearTimeout(closeTimer);
    openTimer = closeTimer = null;
}

function usingFallback() {
    return props.fallback && !supportsInterestFor();
}

function scheduleShow(trigger: HTMLElement) {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = null;
    const popover = popoverEl.value;
    if (!popover) return;
    if (isPopoverOpen(popover) && active.value === trigger) return;
    if (openTimer) clearTimeout(openTimer);
    openTimer = setTimeout(() => {
        openTimer = null;
        active.value = trigger;
        if (isPopoverOpen(popover)) place();
        else showPopover(popover);
    }, props.openDelay);
}

function scheduleHide() {
    if (openTimer) clearTimeout(openTimer);
    openTimer = null;
    const popover = popoverEl.value;
    if (!popover || !isPopoverOpen(popover) || closeTimer) return;
    closeTimer = setTimeout(() => {
        closeTimer = null;
        hidePopover(popover);
    }, props.closeDelay);
}

function keepShown() {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = null;
}

/** Whether a node is in the preview, or in the trigger it is shown for. */
function insideCard(node: EventTarget | null, trigger: HTMLElement | null) {
    if (!(node instanceof Node)) return false;
    return !!popoverEl.value?.contains(node) || !!trigger?.contains(node);
}

// ── Trigger events (all modes) ──────────────────────────────────────────
function onPointerOver(event: PointerEvent) {
    const trigger = triggerOf(event.target);
    if (!trigger) return;
    if (!usingFallback()) {
        active.value = trigger;
        return;
    }
    if (event.pointerType === 'touch') return;
    scheduleShow(trigger);
}

function onPointerOut(event: PointerEvent) {
    if (!usingFallback() || event.pointerType === 'touch') return;
    const trigger = triggerOf(event.target);
    if (!trigger || insideCard(event.relatedTarget, trigger)) return;
    scheduleHide();
}

function onFocusIn(event: FocusEvent) {
    const trigger = triggerOf(event.target);
    if (!trigger) return;
    if (usingFallback()) scheduleShow(trigger);
    else active.value = trigger;
}

function onFocusOut(event: FocusEvent) {
    if (!usingFallback()) return;
    const trigger = triggerOf(event.target);
    if (!trigger || insideCard(event.relatedTarget, trigger)) return;
    scheduleHide();
}

function onCardPointerLeave(event: PointerEvent) {
    if (!usingFallback() || event.pointerType === 'touch') return;
    if (insideCard(event.relatedTarget, active.value)) return;
    scheduleHide();
}

function onCardFocusOut(event: FocusEvent) {
    if (!usingFallback() || insideCard(event.relatedTarget, active.value)) return;
    scheduleHide();
}

function onDocumentKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !usingFallback()) return;
    const popover = popoverEl.value;
    if (!popover || !isPopoverOpen(popover)) return;
    cancelTimers();
    hidePopover(popover);
}

// ── Wiring ──────────────────────────────────────────────────────────────
let listening: HTMLElement | null = null;

function unlisten() {
    if (!listening) return;
    listening.removeEventListener('pointerover', onPointerOver);
    listening.removeEventListener('pointerout', onPointerOut);
    listening.removeEventListener('focusin', onFocusIn);
    listening.removeEventListener('focusout', onFocusOut);
    listening = null;
}

function wire() {
    unlisten();
    observer?.disconnect();
    observer = null;
    untagAll();
    const element = root();
    if (!element) return;
    element.addEventListener('pointerover', onPointerOver);
    element.addEventListener('pointerout', onPointerOut);
    element.addEventListener('focusin', onFocusIn);
    element.addEventListener('focusout', onFocusOut);
    listening = element;
    tagTriggers();
    if (isDelegated() && typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(tagTriggers);
        observer.observe(element, { childList: true, subtree: true });
    }
}

onMounted(() => {
    wire();
    document.addEventListener('keydown', onDocumentKeydown);
});
// The caller's trigger slot may swap its element.
onUpdated(tagTriggers);
watch(() => [props.referenceEl, props.delegateRoot, props.delegateSelector], wire, { flush: 'post' });

onBeforeUnmount(() => {
    cancelTimers();
    unlisten();
    observer?.disconnect();
    untagAll();
    release?.();
    document.removeEventListener('keydown', onDocumentKeydown);
    if (popoverEl.value) hidePopover(popoverEl.value);
});

defineExpose({
    id,
    /** Hide the preview now. */
    hide: () => {
        cancelTimers();
        if (popoverEl.value) hidePopover(popoverEl.value);
    }
});
</script>

<template>
    <span v-if="!referenceEl && !delegateRoot" ref="triggerWrap" class="karyl-hover-card-trigger">
        <slot name="trigger" :id="id" />
    </span>

    <Teleport to="body">
        <div
            :id="id"
            ref="popoverEl"
            popover="hint"
            :class="['popover', placementClasses('popover', placement)]"
            v-bind="$attrs"
            @beforetoggle="onBeforeToggle"
            @toggle="onToggle"
            @interest="onInterest"
            @pointerenter="keepShown"
            @pointerleave="onCardPointerLeave"
            @focusin="keepShown"
            @focusout="onCardFocusOut"
        >
            <slot :trigger="active" :id="id" />
        </div>
    </Teleport>
</template>

<style scoped>
.karyl-hover-card-trigger {
    display: contents;
}
</style>
