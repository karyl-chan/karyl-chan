<script setup lang="ts">
/**
 * The line of a field that holds its control (internal, not exported): the control alone, or, with `#append`,
 * the control filling the line and the appended buttons after it. Hint and error stay under the whole line, in
 * the field.
 *
 * The control always has this wrapper, so buttons that come and go never remount it under the user's caret.
 */
withDefaults(defineProps<{
    /** Buttons level with the control's middle, or with its last line when it can grow. */
    align?: 'center' | 'end';
}>(), {
    align: 'center'
});

defineSlots<{
    /** The control, one element. */
    default?: () => unknown;
    append?: () => unknown;
}>();
</script>

<template>
    <div :class="$slots.append ? ['karyl-field-row', `karyl-field-row-${align}`] : 'karyl-field-lone'">
        <slot />
        <slot name="append" />
    </div>
</template>

<style scoped>
/* Alone, the control is laid out by the field itself. */
.karyl-field-lone {
    display: contents;
}
.karyl-field-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    min-width: 0;
}
.karyl-field-row-end {
    align-items: end;
}
.karyl-field-row > :slotted(:first-child) {
    flex: 1 1 0;
    min-width: 0;
}
</style>
