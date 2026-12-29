<script setup lang="ts">
/**
 * AppCopyButton — an icon-only button that copies one value (a branch, a path, a full commit) and says so beside it.
 *
 * - `value`: the text that is copied.
 * - `label`: what is copied, in words. It names the button (`buttonLabel`, by default `Copy <label>`), also as its
 *   `title`.
 * - `buttonLabel`: the button's accessible name, for another language (`複製<label>`).
 * - `copiedMessage` / `failedMessage` / `emptyMessage` / `controlCharactersMessage`: what the status beside the button
 *   says; English defaults, this component does not depend on vue-i18n.
 *
 * After a click the icon turns into a check for a moment, and a `role="status"` beside the button says "Copied" or
 * why it did not copy; the words go away after 3 seconds. Clicking again says the same words again, and they are
 * announced again. A value with control characters (a newline, an escape sequence) is not copied: pasted into a
 * terminal it could run something other than what the page showed (see `copyRefusal`).
 */
import { computed, onUnmounted, ref } from 'vue';
import CopyIcon from '@master/icons-vue/native/16/soft/copy';
import CheckIcon from '@master/icons-vue/native/16/soft/check';
import { copyRefusal } from '../lib/copy';

const props = withDefaults(defineProps<{
    value: string;
    /** What is copied, in words. */
    label: string;
    buttonLabel?: string;
    copiedMessage?: string;
    failedMessage?: string;
    emptyMessage?: string;
    controlCharactersMessage?: string;
}>(), {
    buttonLabel: undefined,
    copiedMessage: 'Copied',
    failedMessage: 'Could not copy. Select the text instead.',
    emptyMessage: 'Nothing to copy',
    controlCharactersMessage: 'Not copied: it has control characters',
});

const emit = defineEmits<{
    /** The value was written to the clipboard. */
    copied: [value: string];
}>();

/** How long the check and the words stay, in milliseconds. */
const STATUS_DURATION = 3000;

const name = computed(() => props.buttonLabel ?? `Copy ${props.label}`);
const status = ref('');
const copied = ref(false);
let clearTimer: ReturnType<typeof setTimeout> | undefined;
let frame: number | undefined;

function cancelPending(): void {
    clearTimeout(clearTimer);
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
}
onUnmounted(cancelPending);

async function copy(): Promise<void> {
    cancelPending();
    status.value = '';
    copied.value = false;
    const value = props.value;
    const refusal = copyRefusal(value);
    let text = refusal === 'empty' ? props.emptyMessage
        : refusal === 'control-characters' ? props.controlCharactersMessage
        : props.copiedMessage;
    if (!refusal) {
        try {
            await navigator.clipboard.writeText(value);
            copied.value = true;
            emit('copied', value);
        } catch {
            text = props.failedMessage;
        }
    }
    // Empty first, then the words on the next frame, so the same words said again are announced again.
    frame = requestAnimationFrame(() => {
        frame = undefined;
        status.value = text;
    });
    clearTimer = setTimeout(() => {
        status.value = '';
        copied.value = false;
    }, STATUS_DURATION);
}
</script>

<template>
    <span class="karyl-copy-button">
        <button
            type="button"
            class="btn btn-sm btn-square btn-quiet"
            :aria-label="name"
            :title="name"
            @click="copy"
        >
            <CheckIcon v-if="copied" class="icon" aria-hidden="true" />
            <CopyIcon v-else class="icon" aria-hidden="true" />
        </button>
        <span role="status" class="karyl-copy-button-status">{{ status }}</span>
    </span>
</template>

<style scoped>
/* The status stays in the layout even when empty (a live region hidden with display: none may not be announced);
   it only takes room once it has words. */
.karyl-copy-button {
    display: inline-flex;
    align-items: center;
    vertical-align: middle;
}
.karyl-copy-button-status {
    color: var(--color-text-muted);
    font-size: var(--font-size-secondary);
}
.karyl-copy-button-status:not(:empty) {
    margin-inline-start: var(--spacing-3xs);
}
</style>
