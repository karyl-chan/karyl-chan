<script setup lang="ts">
/**
 * What an option of AppSelectField says (internal, not exported): its label and, after it, its note in quieter,
 * smaller ink. Drawn as Master UI draws the hint at an option's end (`listbox-end`), but right after the label it
 * belongs to.
 */
defineProps<{
    label: string;
    note?: string;
    /** In a listbox option: `listbox-end` also keeps the note out of the text the combobox writes in its field. */
    listbox?: boolean;
}>();
</script>

<template>{{ label }}<template v-if="note">{{ ' ' }}<span :class="['karyl-option-note', { 'listbox-end': listbox }]">{{ note }}</span></template></template>

<style scoped>
.karyl-option-note {
    color: var(--color-text-muted);
    font-size: var(--font-size-label);
}
.karyl-option-note.listbox-end {
    flex: 0 1 auto;
    margin-inline: 0 auto;
    padding-inline-start: 0;
}
:is(.select, .select-option):disabled .karyl-option-note,
.listbox-option[aria-disabled="true"] .karyl-option-note {
    color: inherit;
}
@media (forced-colors: active) {
    .karyl-option-note {
        color: inherit;
    }
}
</style>
