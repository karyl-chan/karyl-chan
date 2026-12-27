<script setup lang="ts">
import { computed } from 'vue';

/**
 * UnreadPill — an unread count as a Master UI `badge` (`badge-sm badge-pill badge-ink`): solid ink, since a count
 * is not a status and hue is kept for those. Nothing renders at zero; past 99 it reads `99+`.
 */
const props = defineProps<{ count: number }>();

const display = computed(() => (props.count > 99 ? '99+' : String(props.count)));
</script>

<template>
    <span v-if="count > 0" class="badge badge-sm badge-pill badge-ink">{{ display }}</span>
</template>
