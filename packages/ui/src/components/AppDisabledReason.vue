<script setup lang="ts">
import { useId } from 'vue';

/**
 * AppDisabledReason — why the control in its slot cannot be used, as visible text beside it.
 *
 * A disabled button is out of the focus order, and `title` is not reliably shown (never on touch), so a
 * tooltip cannot carry the reason. With `reason` set, it is muted, secondary text after the control, and the
 * slot's `describedby` is its id: give it to the control's `aria-describedby`. Without `reason` nothing is
 * shown and `describedby` is `undefined`.
 *
 * ```vue
 * <AppDisabledReason :reason="saving ? '' : blocker" v-slot="{ describedby }">
 *     <button type="button" class="btn" :disabled="!!blocker" :aria-describedby="describedby">Merge</button>
 * </AppDisabledReason>
 * ```
 *
 * The control and the reason stay on one line while there is room, and the reason wraps under it when not.
 */
defineProps<{
    /** Why the control is disabled; empty or left out when it can be used. */
    reason?: string | null;
}>();

defineSlots<{
    /** The control. `describedby`: the reason's id while there is one, for its `aria-describedby`. */
    default?: (props: { describedby: string | undefined }) => unknown;
}>();

const id = useId();
</script>

<template>
    <span class="karyl-disabled-reason">
        <slot :describedby="reason ? id : undefined" />
        <span v-if="reason" :id="id" class="karyl-disabled-reason-text">{{ reason }}</span>
    </span>
</template>

<style scoped>
.karyl-disabled-reason {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-3xs) var(--spacing-xs);
    max-width: 100%;
}
.karyl-disabled-reason-text {
    color: var(--color-text-muted);
    font-size: var(--font-size-secondary);
}
@media (forced-colors: active) {
    .karyl-disabled-reason-text {
        color: inherit;
    }
}
</style>
