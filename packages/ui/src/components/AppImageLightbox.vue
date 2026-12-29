<script setup lang="ts">
import { nextTick, watch } from 'vue';
import AppModal from './AppModal.vue';

/**
 * AppImageLightbox — one image shown larger, at its own size and scaled down to fit the window when it is
 * bigger. Built on AppModal, so it is controlled the same way (`visible` + `@close`): Escape, a press on the
 * backdrop and the close button report `close`, and on a phone it is the bottom sheet. Focus goes back to
 * what opened it.
 *
 * `name` is the dialog's title and the image's alt text. The default slot is a caption under the image (its
 * size, a download link). AppPendingFiles and AppAttachmentList open their images in it; use it directly for
 * any other picture a reader may want to see large.
 */
const props = withDefaults(defineProps<{
    visible: boolean;
    src: string | null;
    name: string;
    /** Accessible name of the close button. */
    closeLabel?: string;
}>(), {
    closeLabel: 'Close'
});

const emit = defineEmits<{
    (e: 'close'): void;
}>();

let opener: HTMLElement | null = null;
watch(() => props.visible, async (visible) => {
    if (visible) {
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return;
    }
    const back = opener;
    opener = null;
    await nextTick();
    if (back?.isConnected) back.focus();
}, { flush: 'pre' });
</script>

<template>
    <AppModal
        :visible="visible"
        :title="name"
        :close-label="closeLabel"
        size="lg"
        class="karyl-image-lightbox"
        @close="emit('close')"
    >
        <figure v-if="visible && src" class="karyl-image-lightbox-view">
            <img :src="src" :alt="name" />
            <figcaption v-if="$slots.default"><slot /></figcaption>
        </figure>
    </AppModal>
</template>

<style>
/* Teleported to <body>, so not scoped: wide enough for a large image, never wider than the window. */
dialog.dialog.karyl-image-lightbox {
    --dialog-width: 72rem;
}
.karyl-image-lightbox-view {
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--spacing-xs);
    min-width: 0;
}
.karyl-image-lightbox-view img {
    display: block;
    max-inline-size: 100%;
    max-block-size: 75vh;
    object-fit: contain;
}
.karyl-image-lightbox-view figcaption {
    font-size: 0.8125rem;
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
    text-align: center;
}
</style>
