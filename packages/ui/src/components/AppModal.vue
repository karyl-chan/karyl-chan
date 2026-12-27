<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, useSlots, watch, watchEffect } from 'vue';
import XIcon from '@master/icons-vue/native/16/soft/x';
import { drawer } from '@master/ui/behaviors/drawer.js';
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
 * (`dialog-sheet dialog-swipe`): its parts sit in a `dialog-panel` under a grab handle, and Master UI's
 * drawer behavior lets a finger swipe it down to close it (reported as `close`). Otherwise it is the centred
 * `dialog`, `size` wide (`dialog-sm` 22rem, 28rem, `dialog-lg` 40rem).
 *
 * Parts follow Master UI's dialog contract: the header holds `title` (or the `#header` slot) and
 * `description`, the default slot is the scrolling `dialog-body`, and `#footer` is `dialog-footer` with the
 * actions, the main one last. `description` also describes the dialog (`aria-describedby`), so it is read when the
 * dialog opens.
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
    /** Width of the centred dialog. The sheet on a phone spans the screen, up to 28rem. */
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
const descriptionId = useId();
const hasHeader = computed(() => !!props.title || !!slots.header);
const classes = computed(() => (isMobile.value
    ? ['dialog', 'dialog-sheet', 'dialog-swipe']
    : ['dialog', props.size === 'md' ? null : `dialog-${props.size}`]));

// The swiped sheet: the drawer behavior closes it when it is swiped away, and on a press on the scrim when
// `closedby="any"` (the track covers the scrim, so the press-outside check below never sees one there).
watchEffect((onCleanup) => {
    const dialog = root.value;
    if (!dialog || !isMobile.value) return;
    let detach = () => {};
    const onToggle = (event: Event) => {
        if ((event as ToggleEvent).newState === 'open') restSheet(dialog);
        else attach();
    };
    /*
     * The behavior, and this handler after the drawer's own `toggle` handler (which nudges the panel to its rest
     * with a `scrollBy`, below). It is attached afresh each time the sheet closes: a mouse drag let go of outside
     * the window never sees its release, and the behavior would carry the panel with the next plain move of the
     * mouse once the sheet opens again, swiping it straight away.
     */
    function attach() {
        dialog!.removeEventListener('toggle', onToggle);
        detach();
        detach = drawer(dialog!);
        dialog!.addEventListener('toggle', onToggle);
    }
    attach();
    onCleanup(() => {
        dialog.removeEventListener('toggle', onToggle);
        detach();
    });
}, { flush: 'post' });
/*
 * Keep an opening sheet at the panel's rest: the track's start, since it runs bottom-up. Two things scroll it
 * to the gone rest instead, and the sheet opens off screen over an inert page:
 * - a sheet swiped away keeps its track at the gone rest, and the browser snaps back to it on reopening;
 * - the drawer behavior puts the panel at its rest with a relative `scrollBy` measured while the sheet slides
 *   in, and a sub-pixel error there (-0.00003px) is a scroll toward the gone rest, which Chrome snaps on to.
 * `scrollTo` an absolute 0 snaps to the nearest rest instead: run it when the dialog opens, after the drawer's
 * `toggle`, and once the parts have laid out.
 */
function restSheet(dialog: HTMLDialogElement) {
    const rest = () => dialog.scrollTo?.({ top: 0, behavior: 'instant' });
    rest();
    requestAnimationFrame(rest);
}
const closedBy = computed(() => (isMobile.value ? (props.closeOnBackdrop ? 'any' : 'closerequest') : undefined));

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
        if (isMobile.value) restSheet(dialog);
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

/**
 * Something else closed the dialog (a form with method="dialog"): report it, and reopen if still visible.
 * `close` arrives a task after the dialog closed. When it finds the dialog open, it belongs to a close from
 * `sync` that the caller has since taken back by showing the modal again, and there is nothing to report.
 */
function onClose() {
    if (props.visible && !root.value?.open) {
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
            :aria-describedby="description ? descriptionId : undefined"
            :closedby="closedBy"
            v-bind="$attrs"
            @cancel="onCancel"
            @close="onClose"
            @pointerdown="onPointerDown"
            @click="onClick"
        >
            <div v-if="rendered" :class="isMobile ? 'dialog-panel' : 'karyl-dialog-parts'">
                <div v-if="isMobile" class="dialog-handle" aria-hidden="true"></div>
                <header v-if="hasHeader || description" class="dialog-header">
                    <h2 v-if="hasHeader" :id="titleId" class="dialog-title">
                        <slot name="header">{{ title }}</slot>
                    </h2>
                    <p v-if="description" :id="descriptionId" class="dialog-description">{{ description }}</p>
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
            </div>
        </dialog>
    </Teleport>
</template>

<style scoped>
/* On a desktop the dialog is its own panel: the wrapper stays out of its layout. */
.karyl-dialog-parts {
    display: contents;
}
</style>
