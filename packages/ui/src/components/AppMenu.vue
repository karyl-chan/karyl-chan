<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { menu as menuBehavior } from '@master/ui/behaviors/menu.js';
import { useBreakpoint } from '../composables/use-breakpoint';
import { useAnchoredPopover, useTriggerAria, useTriggerPress } from '../composables/use-anchored-popover';
import type { Placement } from '../lib/anchor';
import AppModal from './AppModal.vue';

/**
 * AppMenu — a Master UI `menu` of actions, opened from a trigger.
 *
 * - Desktop: a native `popover` with the `menu` class, anchored to the trigger. Master UI's menu behavior
 *   gives it the keys of a menu: focus moves to the first item on open, the arrows, Home, End and typed
 *   letters move through the items, Tab and Escape close it.
 * - Phone-sized viewport: the items in a sheet that rises from the bottom.
 *
 * The slotted trigger gets `aria-haspopup="menu"` and `aria-expanded`.
 *
 * Items are Master UI markup in the default slot:
 *
 *   <AppMenu>
 *     <template #trigger><button type="button" class="btn btn-quiet btn-square" aria-label="More">…</button></template>
 *     <button type="button" class="menu-item" role="menuitem" @click="rename">Rename</button>
 *     <hr class="menu-separator">
 *     <button type="button" class="menu-item menu-item-danger" role="menuitem" @click="remove">Delete</button>
 *   </AppMenu>
 *
 * A click on an item closes the menu unless `closeOnItemClick` is false.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    placement?: Placement;
    /** Close after a click inside the menu. */
    closeOnItemClick?: boolean;
    /** Heading of the sheet on a phone. */
    drawerTitle?: string;
}>(), {
    placement: 'bottom-end',
    closeOnItemClick: true,
    drawerTitle: ''
});

const { isMobile } = useBreakpoint();

const isOpen = ref(false);
const desktopOpen = computed<boolean>({
    get: () => !isMobile.value && isOpen.value,
    set: (value) => { if (!isMobile.value) isOpen.value = value; }
});
function toggle() { isOpen.value = !isOpen.value; }
function close() { isOpen.value = false; }

const triggerWrap = ref<HTMLElement | null>(null);
const menuEl = ref<HTMLElement | null>(null);

const { onToggle } = useAnchoredPopover({
    popover: menuEl,
    anchor: () => (triggerWrap.value?.firstElementChild as HTMLElement | null) ?? null,
    open: desktopOpen,
    placement: () => props.placement
});
const trigger = useTriggerPress(isOpen);
useTriggerAria(triggerWrap, isOpen, 'menu');

watchEffect((onCleanup) => {
    const element = menuEl.value;
    if (!element || typeof element.showPopover !== 'function') return;
    onCleanup(menuBehavior(element));
}, { flush: 'post' });

function onItemClick(event: MouseEvent) {
    if (!props.closeOnItemClick) return;
    const item = (event.target as Element | null)?.closest('.menu-item, [role^="menuitem"]');
    if (item && !item.matches(':disabled, [aria-disabled="true"]')) close();
}
</script>

<template>
    <span
        ref="triggerWrap"
        class="karyl-menu-trigger"
        @pointerdown="trigger.onPointerdown"
        @click="trigger.onClick"
    >
        <slot name="trigger" :is-open="isOpen" :toggle="toggle" :close="close" />
    </span>

    <Teleport to="body">
        <div
            v-if="!isMobile"
            ref="menuEl"
            popover="auto"
            class="menu"
            role="menu"
            v-bind="$attrs"
            @toggle="onToggle"
            @click="onItemClick"
        >
            <slot :close="close" :is-open="isOpen" />
        </div>
    </Teleport>

    <AppModal
        v-if="isMobile"
        :visible="isOpen"
        :title="drawerTitle"
        :aria-label="drawerTitle ? undefined : ($attrs['aria-label'] as string | undefined)"
        @close="close"
    >
        <div class="karyl-menu-sheet" role="menu" @click="onItemClick">
            <slot :close="close" :is-open="isOpen" />
        </div>
    </AppModal>
</template>

<style scoped>
.karyl-menu-trigger {
    display: contents;
}

/*
 * In a sheet the items stand in a column in the menu's own type and inset (a `menu` is drawn only as a popover),
 * pulled out by the inset and an item's padding so their words line up with the sheet's title.
 */
.karyl-menu-sheet {
    --menu-inset: 4px;
    display: flex;
    flex-direction: column;
    /* Rows a hair apart, as in the select's sheet, so a pressed row and a focused one stay two rows. */
    gap: .125rem;
    margin-inline: calc(-1 * (var(--menu-inset) + .5rem));
    padding: var(--menu-inset);
    color: var(--color-text-strong);
    font: 400 var(--font-size-control)/1.2 var(--font-family-sans);
}
</style>
