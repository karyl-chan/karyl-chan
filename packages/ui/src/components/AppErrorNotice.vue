<script setup lang="ts">
/**
 * AppErrorNotice — an error that stays where it happened, said the way the reader needs it: one sentence of what went
 * wrong (`message`), the way out beside it (`#actions`), and the server's own words (an error code, an English
 * message) folded away under a "Details" toggle (`detail`). Built on Master UI's `alert alert-danger`.
 *
 * - `message`: the cause, in the reader's words. Never the server's raw text: that goes in `detail`.
 * - `title`: optional strong words above the message, for a notice that heads a whole view.
 * - `detail`: the technical text, in a native `<details>` that starts closed; its toggle reads `detailsLabel`.
 * - `#actions`: the next step, one `btn btn-xs` (or a link styled as one) such as "Reload" or "Open settings". It stands
 *   at the end of the first line and wraps under the words when there is no room, as an alert's action does.
 *
 * The app decides the cause and the action from its error codes; this component only lays them out. A toast goes
 * away by itself and holds no button, so use this for errors that need a next step.
 *
 * The root has `role="alert"`, for an error that appears after the page has loaded. Pass `role="status"` for a
 * less urgent one, or `role="none"` for one that is in the page from the start.
 * Labels are props with English defaults; this component does not depend on vue-i18n.
 */
import AlertCircleIcon from '@master/icons-vue/native/16/soft/alert-circle';
import ChevronRightIcon from '@master/icons-vue/native/16/soft/chevron-right';

withDefaults(defineProps<{
    /** What went wrong, in one sentence of the reader's words. */
    message: string;
    /** Optional strong words above the message. */
    title?: string;
    /** The technical text (error code, server message), folded away. */
    detail?: string;
    /** Wording of the toggle that opens `detail`. */
    detailsLabel?: string;
}>(), {
    title: '',
    detail: '',
    detailsLabel: 'Details'
});
</script>

<template>
    <div class="alert alert-danger karyl-error-notice" role="alert">
        <AlertCircleIcon class="icon alert-icon" aria-hidden="true" />
        <div class="alert-body">
            <p v-if="title" class="alert-title">{{ title }}</p>
            <p class="alert-description">{{ message }}</p>
            <details v-if="detail" class="karyl-error-notice-details">
                <summary class="karyl-error-notice-summary">
                    <ChevronRightIcon class="icon karyl-error-notice-chevron" aria-hidden="true" />
                    {{ detailsLabel }}
                </summary>
                <code class="karyl-error-notice-detail">{{ detail }}</code>
            </details>
        </div>
        <slot name="actions" />
    </div>
</template>

<style scoped>
/* The technical words stay quiet under the message: muted, a step smaller, the toggle a plain line of text. */
.karyl-error-notice-details {
    margin-block-start: var(--spacing-2xs);
    color: var(--color-text-muted);
    font-size: var(--font-size-secondary);
}
.karyl-error-notice-summary {
    display: inline-flex;
    align-items: center;
    gap: var(--spacing-3xs);
    cursor: pointer;
    list-style: none;
    border-radius: var(--radius-control-sm);
}
.karyl-error-notice-summary::-webkit-details-marker {
    display: none;
}
.karyl-error-notice-summary:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
}
.karyl-error-notice-chevron {
    --icon-size: .75rem;
    transition: rotate .15s;
}
[open] > .karyl-error-notice-summary .karyl-error-notice-chevron {
    rotate: 90deg;
}
@media (prefers-reduced-motion: reduce) {
    .karyl-error-notice-chevron {
        transition: none;
    }
}
/* Server text has long codes and paths: keep its own line breaks and wrap anywhere, so it never widens the alert. */
.karyl-error-notice-detail {
    display: block;
    margin-block-start: var(--spacing-2xs);
    font-family: var(--font-family-mono, ui-monospace, monospace);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
</style>
