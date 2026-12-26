<script setup lang="ts">
import { computed } from 'vue';

/**
 * UnreadPill — an unread count as a Master UI `badge` (`badge-sm badge-pill`, in the danger tone).
 * Nothing renders at zero; past 99 it reads `99+`.
 */
const props = defineProps<{ count: number }>();

const display = computed(() => (props.count > 99 ? '99+' : String(props.count)));
</script>

<template>
    <span v-if="count > 0" class="badge badge-sm badge-pill badge-ink karyl-unread-pill">{{ display }}</span>
</template>

<style scoped>
/* A count that must be seen: the danger hue as the fill, not only as a tint. */
.karyl-unread-pill {
    --badge-fill: var(--color-danger);
    --badge-fill-ink: var(--color-text-inverse);
    flex: none;
    font-variant-numeric: tabular-nums;
}
</style>
