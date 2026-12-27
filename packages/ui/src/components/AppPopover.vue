<script setup lang="ts">
import { computed, ref } from 'vue';
import { useBreakpoint } from '../composables/use-breakpoint';
import { useAnchoredPopover, useTriggerAria, useTriggerPress } from '../composables/use-anchored-popover';
import { isElement, placementClasses, type Placement, type VirtualElement } from '../lib/anchor';
import AppModal from './AppModal.vue';

/**
 * AppPopover — a Master UI `popover` (a native `popover` element) with a controlled open state.
 *
 * - Desktop: the popover sheet, anchored to its trigger with CSS anchor positioning.
 * - Phone-sized viewport: the same content in a sheet that rises from the bottom (AppModal's sheet).
 *
 * Two ways to wire the trigger:
 *   1. `#trigger` slot — wrapped in a `display: contents` span, so it sits in the caller's layout as is;
 *      a click anywhere on it toggles the popover, and its first element is the anchor. That element gets
 *      `aria-haspopup="dialog"` (unless it names its own) and `aria-expanded`.
 *   2. `referenceEl` — an element elsewhere, or a point (`createVirtualElement(x, y)`), for one popover
 *      shared by many rows or opened at a text selection. No click wiring; the caller drives `open`.
 *      After mutating a virtual element in place, call the exposed `update()`.
 *
 * Open state is `v-model:open`; unbound, the component keeps it.
 *
 * `closeOnClickOutside` makes it an `auto` popover: the browser closes it on a press outside and on Escape.
 * Without it the popover is `manual`, and only Escape (unless `closeOnEscape` is false) or the owner closes it.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    referenceEl?: HTMLElement | VirtualElement | null;
    open?: boolean;
    placement?: Placement;
    /** Heading of the sheet on a phone. */
    drawerTitle?: string;
    closeOnClickOutside?: boolean;
    closeOnEscape?: boolean;
    /** Close after any click inside the content (lists of choices). */
    closeOnContentClick?: boolean;
    /** At least as wide as the trigger. */
    sameWidth?: boolean;
}>(), {
    referenceEl: null,
    // `undefined`, not Vue's boolean-cast `false`, so an unbound popover keeps its own state.
    open: undefined,
    placement: 'bottom-start',
    drawerTitle: '',
    closeOnClickOutside: true,
    closeOnEscape: true,
    closeOnContentClick: false,
    sameWidth: false
});

const emit = defineEmits<{
    (e: 'update:open', value: boolean): void;
}>();

const { isMobile } = useBreakpoint();

const internalOpen = ref(false);
const isOpen = computed<boolean>({
    get: () => props.open ?? internalOpen.value,
    set: (value) => {
        if (value === isOpen.value) return;
        internalOpen.value = value;
        emit('update:open', value);
    }
});
const desktopOpen = computed<boolean>({
    get: () => !isMobile.value && isOpen.value,
    set: (value) => { if (!isMobile.value) isOpen.value = value; }
});

const triggerWrap = ref<HTMLElement | null>(null);
const popoverEl = ref<HTMLElement | null>(null);

const { onToggle, onKeydown, update } = useAnchoredPopover({
    popover: popoverEl,
    anchor: () => props.referenceEl ?? (triggerWrap.value?.firstElementChild as HTMLElement | null) ?? null,
    open: desktopOpen,
    surface: 'popover',
    placement: () => props.placement,
    sameWidth: () => props.sameWidth,
    closeOnEscape: () => props.closeOnEscape
});
/** A point has no edges to line up with: `placement` applies to an element only. */
const placed = computed(() => (props.referenceEl && !isElement(props.referenceEl)
    ? []
    : placementClasses('popover', props.placement)));
const trigger = useTriggerPress(isOpen);
useTriggerAria(triggerWrap, isOpen, 'dialog');

function open() { isOpen.value = true; }
function close() { isOpen.value = false; }
function toggle() { isOpen.value = !isOpen.value; }

function onContentClick() {
    if (props.closeOnContentClick) close();
}

defineExpose({ open, close, toggle, update });
</script>

<template>
    <span
        v-if="!referenceEl"
        ref="triggerWrap"
        class="karyl-popover-trigger"
        @pointerdown="trigger.onPointerdown"
        @click="trigger.onClick"
    >
        <slot name="trigger" :is-open="isOpen" :toggle="toggle" :open="open" :close="close" />
    </span>

    <Teleport to="body">
        <div
            v-if="!isMobile"
            ref="popoverEl"
            :popover="closeOnClickOutside ? 'auto' : 'manual'"
            :class="['popover', placed]"
            v-bind="$attrs"
            @toggle="onToggle"
            @keydown="onKeydown"
            @click="onContentClick"
        >
            <slot :close="close" :is-open="isOpen" />
        </div>
    </Teleport>

    <AppModal
        v-if="isMobile"
        :visible="isOpen"
        :title="drawerTitle"
        :aria-label="drawerTitle ? undefined : ($attrs['aria-label'] as string | undefined)"
        :close-on-backdrop="closeOnClickOutside"
        :close-on-escape="closeOnEscape"
        @close="close"
        @click="onContentClick"
    >
        <slot :close="close" :is-open="isOpen" />
    </AppModal>
</template>

<style scoped>
.karyl-popover-trigger {
    display: contents;
}
</style>
