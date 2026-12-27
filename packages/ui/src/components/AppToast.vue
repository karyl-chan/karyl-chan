<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import { toast as toastBehavior } from '@master/ui/behaviors/toast.js';
import AlertCircleIcon from '@master/icons-vue/native/16/soft/alert-circle';
import AlertTriangleIcon from '@master/icons-vue/native/16/soft/alert-triangle';
import CheckCircleIcon from '@master/icons-vue/native/16/soft/check-circle';
import InfoCircleIcon from '@master/icons-vue/native/16/soft/info-circle';
import XIcon from '@master/icons-vue/native/16/soft/x';
import { useToastStore, type ToastItem, type ToastType } from '../stores/toastStore';
import { hidePopover, showPopover } from '../lib/top-layer';

/**
 * Toast host — mount once near the app root. Renders `useToastStore()` items as Master UI toasts in a
 * `toast-region` at the bottom end of the screen.
 *
 * - The region is a manual popover, raised again with each new toast, so toasts stay above an open modal.
 * - Each toast is an open `<dialog class="toast">` with the status icon in its hue.
 * - `error` / `warn` toasts are `role="alert"` (assertive); the region announces the rest politely.
 * - Timed toasts leave on their own (the store's timer) or on a click; sticky ones (`duration: 0`) carry a
 *   dismiss button and leave only by it.
 * - A finger or a pen flicks any toast away sideways (Master UI's toast behavior closes it).
 */
withDefaults(defineProps<{
    /** Accessible name of the region. */
    label?: string;
    /** Accessible label of the dismiss button. */
    closeLabel?: string;
}>(), {
    label: 'Notifications',
    closeLabel: 'Dismiss'
});

const toast = useToastStore();
const region = ref<HTMLElement | null>(null);

let detach: (() => void) | null = null;
onMounted(() => {
    if (!region.value) return;
    showPopover(region.value);
    // Master UI's toast behavior hands Escape on to the modal under a toast (a toast that opened over a modal
    // would otherwise swallow it). Vue owns the list, so it removes nothing itself.
    detach = toastBehavior(region.value, { remove: false });
});
onBeforeUnmount(() => detach?.());

// The top layer stacks in the order things opened: a modal opened after the region would cover it. A new
// toast shows the region again, which puts it back on top (in one task, so nothing flickers).
watch(() => toast.items.length, (count, before) => {
    const element = region.value;
    if (!element || count <= before) return;
    hidePopover(element);
    showPopover(element);
});

const TONE: Record<ToastType, string> = {
    info: 'toast-info',
    success: 'toast-success',
    warn: 'toast-warning',
    error: 'toast-danger'
};
const ICON: Record<ToastType, Component> = {
    info: InfoCircleIcon,
    success: CheckCircleIcon,
    warn: AlertTriangleIcon,
    error: AlertCircleIcon
};

function isSticky(item: ToastItem) {
    return item.duration === 0;
}
function isAssertive(item: ToastItem) {
    return item.type === 'error' || item.type === 'warn';
}
/**
 * The behavior closed a toast that was flicked away: take it out of the store once it has left the way it was
 * carried. A new toast shows the region again, and with it this one's exit, so a cancelled exit counts as over too.
 */
async function onItemClose(item: ToastItem, event: Event) {
    const element = event.target as HTMLElement;
    const leaving = element.getAnimations?.() ?? [];
    await Promise.allSettled(leaving.map((animation) => animation.finished));
    toast.dismiss(item.id);
}
function onItemClick(item: ToastItem) {
    if (!isSticky(item)) toast.dismiss(item.id);
}
</script>

<template>
    <Teleport to="body">
        <div
            ref="region"
            class="toast-region"
            role="region"
            :aria-label="label"
            aria-live="polite"
            popover="manual"
        >
            <dialog
                v-for="item in toast.items"
                :key="item.id"
                open
                :class="['toast', TONE[item.type]]"
                :role="isAssertive(item) ? 'alert' : undefined"
                :aria-label="item.message"
                aria-atomic="true"
                @click="onItemClick(item)"
                @close="onItemClose(item, $event)"
            >
                <component :is="ICON[item.type]" class="icon toast-icon" aria-hidden="true" />
                <div class="toast-body">
                    <p class="toast-description">{{ item.message }}</p>
                </div>
                <button
                    v-if="isSticky(item)"
                    type="button"
                    class="btn btn-quiet btn-square btn-xs toast-close"
                    :aria-label="closeLabel"
                    @click.stop="toast.dismiss(item.id)"
                >
                    <XIcon class="icon" aria-hidden="true" />
                </button>
            </dialog>
        </div>
    </Teleport>
</template>
