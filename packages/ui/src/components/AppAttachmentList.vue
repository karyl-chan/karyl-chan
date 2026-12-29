<script setup lang="ts">
import { computed, ref } from 'vue';
import FileIcon from '@master/icons-vue/native/16/soft/file';
import DownloadIcon from '@master/icons-vue/native/16/soft/download';
import XIcon from '@master/icons-vue/native/16/soft/x';
import AppImageLightbox from './AppImageLightbox.vue';
import { formatFileSize } from '../lib/files';

/** One attachment that was sent or saved. The caller says where its bytes are and whether it is an image. */
export interface AttachmentItem {
    id: string;
    name: string;
    /** Bytes; shown beside a file and under an opened image when given. */
    size?: number;
    /** Where the bytes are: an image's thumbnail and its large view. */
    url: string;
    /** The download link (a file's name, an image's "download"); `url` when left out. */
    downloadUrl?: string;
    /** Shown inline as a thumbnail. Say so only for a raster image the server sends as one. */
    image?: boolean;
    /** A short caveat drawn as a badge beside it ("too large to read"); `#flag` draws it otherwise. */
    flag?: string;
    /** The badge's longer explanation (its title). */
    flagTitle?: string;
}

/**
 * AppAttachmentList — the attachments of a message, a ticket or a note. Images are thumbnails in a wrapping
 * row; a thumbnail is a button that opens the image in AppImageLightbox, with its size and a download link
 * under it. Every other file is a row of its own whose name is the download link (`download`, never opened
 * in the page). A long name ends in an ellipsis, so the list never grows wider than its container.
 *
 * With `removable` each one has a remove button, which reports `remove` with its id; the one whose id is
 * `busyId` waits (`aria-busy`, disabled). An item's `flag` is a badge beside it; the `#flag` slot (with
 * `{ item }`) draws something else in its place. Nothing renders while `items` is empty.
 */
const props = withDefaults(defineProps<{
    items: AttachmentItem[];
    removable?: boolean;
    /** The one being removed: its button waits. */
    busyId?: string | null;
    /** Accessible name of the row of images. */
    imagesLabel?: string;
    /** Accessible name of the list of files. */
    filesLabel?: string;
    /** Accessible name of a thumbnail's button. */
    viewLabel?: (name: string) => string;
    /** Accessible name of a remove button; it must include the name. */
    removeLabel?: (name: string) => string;
    /** The download link under an opened image. */
    downloadLabel?: string;
    /** Accessible name of the lightbox's close button. */
    closeLabel?: string;
}>(), {
    removable: false,
    busyId: null,
    imagesLabel: 'Images',
    filesLabel: 'Files',
    viewLabel: (name: string) => `View image ${name}`,
    removeLabel: (name: string) => `Remove ${name}`,
    downloadLabel: 'Download',
    closeLabel: 'Close'
});

const emit = defineEmits<{
    (e: 'remove', id: string): void;
}>();

defineSlots<{
    flag?: (props: { item: AttachmentItem }) => unknown;
}>();

const images = computed(() => props.items.filter((a) => a.image));
const files = computed(() => props.items.filter((a) => !a.image));
const viewing = ref<AttachmentItem | null>(null);

function download(a: AttachmentItem): string {
    return a.downloadUrl ?? a.url;
}
</script>

<template>
    <div v-if="items.length" class="karyl-attachments">
        <ul v-if="images.length" class="karyl-attachments-images" :aria-label="imagesLabel">
            <li v-for="a in images" :key="a.id" class="karyl-attachment-image">
                <button
                    type="button"
                    class="karyl-attachment-thumb"
                    :aria-label="viewLabel(a.name)"
                    :title="a.name"
                    @click="viewing = a"
                >
                    <img :src="a.url" :alt="a.name" loading="lazy" decoding="async" />
                </button>
                <span v-if="$slots.flag || a.flag" class="karyl-attachment-flag">
                    <slot name="flag" :item="a">
                        <span class="badge badge-sm badge-warning" :title="a.flagTitle">{{ a.flag }}</span>
                    </slot>
                </span>
                <button
                    v-if="removable"
                    type="button"
                    class="btn btn-sm btn-square btn-quiet karyl-attachment-image-remove"
                    :aria-label="removeLabel(a.name)"
                    :aria-busy="busyId === a.id"
                    :disabled="busyId === a.id"
                    @click="emit('remove', a.id)"
                >
                    <XIcon class="icon" aria-hidden="true" />
                </button>
            </li>
        </ul>
        <ul v-if="files.length" class="karyl-attachments-files" :aria-label="filesLabel">
            <li v-for="a in files" :key="a.id" class="karyl-attachment-file">
                <FileIcon class="icon karyl-attachment-file-icon" aria-hidden="true" />
                <a :href="download(a)" class="karyl-attachment-name" download :title="a.name">{{ a.name }}<DownloadIcon class="icon karyl-attachment-download" aria-hidden="true" /></a>
                <span v-if="a.size !== undefined" class="karyl-attachment-size">{{ formatFileSize(a.size) }}</span>
                <slot v-if="$slots.flag" name="flag" :item="a" />
                <span v-else-if="a.flag" class="badge badge-sm badge-warning karyl-attachment-file-flag" :title="a.flagTitle">{{ a.flag }}</span>
                <button
                    v-if="removable"
                    type="button"
                    class="btn btn-sm btn-square btn-quiet"
                    :aria-label="removeLabel(a.name)"
                    :aria-busy="busyId === a.id"
                    :disabled="busyId === a.id"
                    @click="emit('remove', a.id)"
                >
                    <XIcon class="icon" aria-hidden="true" />
                </button>
            </li>
        </ul>
        <AppImageLightbox
            :visible="!!viewing"
            :src="viewing?.url ?? null"
            :name="viewing?.name ?? ''"
            :close-label="closeLabel"
            @close="viewing = null"
        >
            <template v-if="viewing">
                <template v-if="viewing.size !== undefined">{{ formatFileSize(viewing.size) }}・</template>
                <a :href="download(viewing)" download class="karyl-attachment-lightbox-link">{{ downloadLabel }}</a>
            </template>
        </AppImageLightbox>
    </div>
</template>

<style scoped>
.karyl-attachments {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-xs);
    min-width: 0;
    max-width: 100%;
}
.karyl-attachments-images,
.karyl-attachments-files {
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
}
.karyl-attachments-images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-xs);
}
.karyl-attachment-image {
    position: relative;
}
.karyl-attachment-thumb {
    display: block;
    padding: 0;
    border: 1px solid var(--color-line-divider);
    border-radius: calc(var(--radius-control) * var(--corner-scale, 1));
    corner-shape: var(--corner-shape);
    overflow: hidden;
    background: var(--color-surface-inset);
    cursor: zoom-in;
}
.karyl-attachment-thumb:focus-visible {
    outline: 2px solid var(--color-brand);
    outline-offset: 2px;
}
.karyl-attachment-thumb img {
    display: block;
    inline-size: 7.5rem;
    block-size: 7.5rem;
    object-fit: cover;
}
.karyl-attachment-flag {
    position: absolute;
    inset-inline-start: var(--spacing-3xs);
    inset-block-end: var(--spacing-3xs);
    max-inline-size: calc(100% - 2 * var(--spacing-3xs));
}
.karyl-attachment-image-remove {
    position: absolute;
    inset-block-start: var(--spacing-3xs);
    inset-inline-end: var(--spacing-3xs);
    background: var(--color-surface-raised);
}
.karyl-attachments-files {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-3xs);
}
.karyl-attachment-file {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    min-width: 0;
    padding: var(--spacing-3xs) var(--spacing-xs);
    border: 1px solid var(--color-line-divider);
    border-radius: calc(var(--radius-control) * var(--corner-scale, 1));
    corner-shape: var(--corner-shape);
    background: var(--color-surface-raised);
}
.karyl-attachment-file-icon {
    flex: none;
    color: var(--color-text-muted);
}
/* The name shrinks first and ends in an ellipsis: the size, a flag and the remove button keep theirs. */
.karyl-attachment-name {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-strong);
}
.karyl-attachment-download {
    margin-inline-start: var(--spacing-3xs);
    vertical-align: -0.125em;
    color: var(--color-text-muted);
}
.karyl-attachment-size,
.karyl-attachment-file-flag {
    flex: none;
}
.karyl-attachment-size {
    font-size: 0.8125rem;
    color: var(--color-text-muted);
}
.karyl-attachment-lightbox-link {
    color: var(--color-info);
}
</style>
