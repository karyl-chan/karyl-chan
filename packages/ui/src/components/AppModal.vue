<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useSlots, watch } from 'vue';
import XIcon from '@master/icons-vue/native/16/soft/x';
import { useBreakpoint } from '../composables/use-breakpoint';

/**
 * AppModal — a controlled modal on Master UI's native `<dialog class="dialog">`.
 *
 * The browser does the modal work: the top layer, the focus trap, moving focus in and back, and scroll
 * locking (Master UI's stylesheet). This component keeps the open state in the caller's hands: it opens
 * and closes the dialog from `visible`, and turns Escape and a press on the backdrop into `close` events
 * instead of closing by itself, so a caller that keeps `visible` true keeps the dialog up.
 *
 * On a phone-sized viewport the same dialog is drawn as a sheet that rises from the bottom
 * (`dialog-sheet`); otherwise it is the centred `dialog`, `size` wide (`dialog-sm` 22rem, 28rem,
 * `dialog-lg` 40rem).
 *
 * Parts follow Master UI's dialog contract: the header holds `title` (or the `#header` slot) and
 * `description`, the default slot is the scrolling `dialog-body`, and `#footer` is `dialog-footer` with the
 * actions, the main one last.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    visible: boolean;
    /** Heading in the header. Names the dialog. */
    title?: string;
    /** A quiet sentence under the title. */
    description?: string;
    /** Accessible name when there is no title or `#header`. */
    ariaLabel?: string;
    /** Accessible name of the header's close button. */
    closeLabel?: string;
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
    /** Width of the centred dialog. The sheet on a phone is as wide as the screen. */
    size?: 'sm' | 'md' | 'lg';
}>(), {
    title: '',
    description: '',
    ariaLabel: undefined,
    closeLabel: 'Close',
    closeOnBackdrop: true,
    closeOnEscape: true,
    size: 'md'
});

const emit = defineEmits<{
    (e: 'close'): void;
}>();

const slots = useSlots();
const { isMobile } = useBreakpoint();
const root = ref<HTMLDialogElement | null>(null);

const titleId = useId();
const hasHeader = computed(() => !!props.title || !!slots.header);
const classes = computed(() => [
    'dialog',
    isMobile.value ? 'dialog-sheet' : props.size === 'md' ? null : `dialog-${props.size}`
]);

/*
 * The parts mount when the dialog opens and stay until it has finished leaving, so the exit transition
 * shows them instead of an empty sheet. Callers that reset a form on open still get a fresh mount.
 */
const rendered = ref(props.visible);

async function sync() {
    const dialog = root.value;
    if (!dialog || typeof dialog.showModal !== 'function') return;
    if (props.visible && !dialog.open) {
        dialog.showModal();
    } else if (!props.visible && dialog.open) {
        dialog.close();
        const leaving = dialog.getAnimations?.() ?? [];
        await Promise.allSettled(leaving.map((animation) => animation.finished));
    }
    if (!props.visible) rendered.value = false;
}

watch(() => props.visible, (visible) => {
    if (visible) rendered.value = true;
    nextTick(sync);
}, { flush: 'post' });
onMounted(sync);
onBeforeUnmount(() => {
    if (root.value?.open) root.value.close();
});

/** Escape: the browser's cancel. Report it; the caller decides. */
function onCancel(event: Event) {
    event.preventDefault();
    if (props.closeOnEscape) emit('close');
}

/** Something else closed the dialog (a form with method="dialog"): report it, and reopen if still visible. */
function onClose() {
    if (props.visible) {
        emit('close');
        nextTick(sync);
    }
}

/*
 * A press on the backdrop lands on the dialog element itself, outside its box. Only a press that both
 * starts and ends there closes, so a text selection dragged out of the dialog does not.
 */
let pressedOutside = false;
function outside(event: MouseEvent): boolean {
    const dialog = root.value;
    if (!dialog || event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right
        || event.clientY < rect.top || event.clientY > rect.bottom;
}
function onPointerDown(event: PointerEvent) {
    pressedOutside = outside(event);
}
function onClick(event: MouseEvent) {
    const started = pressedOutside;
    pressedOutside = false;
    if (started && outside(event) && props.closeOnBackdrop) emit('close');
}

/** The native `<dialog>`, for a Master UI behavior that drives one (the select's search sheet). */
defineExpose({ dialog: root });
</script>

<template>
    <Teleport to="body">
        <dialog
            ref="root"
            :class="classes"
            :aria-labelledby="hasHeader ? titleId : undefined"
            :aria-label="hasHeader ? undefined : ariaLabel"
            v-bind="$attrs"
            @cancel="onCancel"
            @close="onClose"
            @pointerdown="onPointerDown"
            @click="onClick"
        >
            <template v-if="rendered">
                <header v-if="hasHeader || description" class="dialog-header">
                    <h2 v-if="hasHeader" :id="titleId" class="dialog-title">
                        <slot name="header">{{ title }}</slot>
                    </h2>
                    <p v-if="description" class="dialog-description">{{ description }}</p>
                </header>
                <button
                    v-if="hasHeader"
                    type="button"
                    class="btn btn-quiet btn-square btn-sm dialog-close"
                    :aria-label="closeLabel"
                    @click="emit('close')"
                >
                    <XIcon class="icon" aria-hidden="true" />
                </button>
                <div v-if="$slots.default" class="dialog-body">
                    <slot />
                </div>
                <footer v-if="$slots.footer" class="dialog-footer">
                    <slot name="footer" />
                </footer>
            </template>
        </dialog>
    </Teleport>
</template>
