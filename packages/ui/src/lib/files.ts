/**
 * Files in the UI: their size as words, and which picked files can be previewed before they are uploaded.
 * Used by AppPendingFiles and AppAttachmentList, and exported for the caller's own captions.
 */

/** A byte count as a short size: `512 B`, `3.4 KB`, `120 KB`, `4.2 MB`, `1.1 GB`. */
export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/** Raster images every browser shows in an `<img>`. SVG is left out: it can carry script. */
export const PREVIEWABLE_IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** A picked file the browser can show as a thumbnail from a local object URL. */
export function isPreviewableImage(file: Pick<File, 'type'>): boolean {
    return PREVIEWABLE_IMAGE_TYPES.includes(file.type);
}
