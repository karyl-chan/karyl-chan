<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import FileIcon from '@master/icons-vue/native/16/soft/file';
import XIcon from '@master/icons-vue/native/16/soft/x';
import AppImageLightbox from './AppImageLightbox.vue';
import { formatFileSize, isPreviewableImage } from '../lib/files';

/**
 * AppPendingFiles — files picked but not sent yet: a thumbnail for an image, otherwise an icon, the name and
 * the size; each has a remove button, which reports `remove` with the file's index (the caller drops it from
 * `files`). A thumbnail is a button that opens the image in AppImageLightbox.
 *
 * Thumbnails are local object URLs, made the first time a file is drawn and revoked once it leaves `files` or
 * the component unmounts; nothing is uploaded to show them. `isImage` says which files get one (by default the
 * raster types of `PREVIEWABLE_IMAGE_TYPES`).
 *
 * In Master UI's composer, give it `class="composer-attachments"`: that row lays the files out above the field.
 * Elsewhere they wrap in a row of their own. Nothing renders while `files` is empty.
 */
const props = withDefaults(defineProps<{
    files: File[];
    /** Disables the remove buttons (while the message is being sent). */
    disabled?: boolean;
    /** Accessible name of the list. */
    label?: string;
    /** Accessible name of a thumbnail's button. */
    viewLabel?: (name: string) => string;
    /** Accessible name of a remove button; it must include the file's name. */
    removeLabel?: (name: string) => string;
    /** Accessible name of the lightbox's close button. */
    closeLabel?: string;
    /** Which files are shown as a thumbnail. */
    isImage?: (file: File) => boolean;
}>(), {
    disabled: false,
    label: 'Files to attach',
    viewLabel: (name: string) => `View image ${name}`,
    removeLabel: (name: string) => `Remove ${name}`,
    closeLabel: 'Close',
    isImage: isPreviewableImage
});

const emit = defineEmits<{
    (e: 'remove', index: number): void;
}>();

const viewing = ref<File | null>(null);

const urls = new Map<File, string>();
function preview(file: File): string | null {
    if (!props.isImage(file)) return null;
    let url = urls.get(file);
    if (!url) {
        url = URL.createObjectURL(file);
        urls.set(file, url);
    }
    return url;
}

// A copy, so a caller that splices `files` in place is heard as well as one that replaces it.
watch(() => props.files.slice(), (files) => {
    if (viewing.value && !files.includes(viewing.value)) viewing.value = null;
    for (const [file, url] of urls) {
        if (files.includes(file)) continue;
        URL.revokeObjectURL(url);
        urls.delete(file);
    }
});
onBeforeUnmount(() => {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
});
</script>

<template>
    <ul v-if="files.length" class="karyl-pending-files" :aria-label="label">
        <li
            v-for="(file, i) in files"
            :key="`${i}:${file.name}:${file.size}`"
            :class="['karyl-pending-file', { 'karyl-pending-file-image': !!preview(file) }]"
        >
            <button
                v-if="preview(file)"
                type="button"
                class="karyl-pending-file-open"
                :aria-label="viewLabel(file.name)"
                :title="file.name"
                @click="viewing = file"
            >
                <img :src="preview(file)!" :alt="file.name" class="karyl-pending-file-thumb" />
            </button>
            <template v-else>
                <FileIcon class="icon karyl-pending-file-icon" aria-hidden="true" />
                <span class="karyl-pending-file-text">
                    <span class="karyl-pending-file-name" :title="file.name">{{ file.name }}</span>
                    <span class="karyl-pending-file-size">{{ formatFileSize(file.size) }}</span>
                </span>
            </template>
            <button
                type="button"
                class="btn btn-sm btn-square btn-quiet karyl-pending-file-remove"
                :aria-label="removeLabel(file.name)"
                :disabled="disabled"
                @click.stop="emit('remove', i)"
            >
                <XIcon class="icon" aria-hidden="true" />
            </button>
        </li>
        <AppImageLightbox
            :visible="!!viewing"
            :src="viewing ? preview(viewing) : null"
            :name="viewing?.name ?? ''"
            :close-label="closeLabel"
            @close="viewing = null"
        >
            <template v-if="viewing">{{ formatFileSize(viewing.size) }}</template>
        </AppImageLightbox>
    </ul>
</template>

<style scoped>
/* Outside a composer the files wrap in their own row; in one, composer-attachments lays them out. */
.karyl-pending-files {
    display: flex;
    flex-wrap: wrap;
    gap: .375rem;
    min-width: 0;
    max-width: 100%;
    list-style: none;
    margin: 0;
    padding: 0;
}
.karyl-pending-file {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    min-width: 0;
    max-inline-size: min(16rem, 100%);
    min-block-size: 3.5rem;
    padding: var(--spacing-3xs) 2.5rem var(--spacing-3xs) var(--spacing-xs);
    border: 1px solid var(--color-line-divider);
    border-radius: calc(var(--radius-control) * var(--corner-scale, 1));
    corner-shape: var(--corner-shape);
    background: var(--color-surface-raised);
}
.karyl-pending-file-image {
    padding: 0;
    overflow: hidden;
}
.karyl-pending-file-open {
    display: block;
    padding: 0;
    border: 0;
    background: none;
    cursor: zoom-in;
}
.karyl-pending-file-open:focus-visible {
    outline: 2px solid var(--color-brand);
    outline-offset: -2px;
}
.karyl-pending-file-thumb {
    display: block;
    inline-size: 3.5rem;
    block-size: 3.5rem;
    object-fit: cover;
}
.karyl-pending-file-icon {
    flex: none;
    color: var(--color-text-muted);
}
.karyl-pending-file-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
}
.karyl-pending-file-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.875rem;
}
.karyl-pending-file-size {
    font-size: 0.75rem;
    color: var(--color-text-muted);
}
.karyl-pending-file-remove {
    position: absolute;
    inset-block-start: 0.125rem;
    inset-inline-end: 0.125rem;
    background: var(--color-surface-raised);
}
</style>
