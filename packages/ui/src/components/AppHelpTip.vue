<script setup lang="ts">
import { computed } from 'vue';
import HelpCircleIcon from '@master/icons-vue/native/16/soft/help-circle';
import type { Placement } from '../lib/anchor';
import AppPopover from './AppPopover.vue';

/**
 * AppHelpTip — a round `?` button that opens a short explanation ("how does this work") in an AppPopover,
 * so a panel keeps its everyday information dense and the explanation one click away.
 *
 *   <h2>Queue <AppHelpTip label="Queue">Tickets run in rank order; drag to reorder.</AppHelpTip></h2>
 *
 * - `label`: what the explanation is about. It names the button (`buttonLabel`, by default `Help: <label>`),
 *   the popover, and is the heading of the sheet on a phone.
 * - `buttonLabel`: the button's accessible name, for another language (`說明：<label>`).
 * - `placement`: as AppPopover's.
 * - Default slot: the explanation, a sentence or a few short paragraphs; kept to a readable width.
 */
const props = withDefaults(defineProps<{
    label: string;
    buttonLabel?: string;
    placement?: Placement;
}>(), {
    buttonLabel: undefined,
    placement: 'bottom-start'
});

const triggerName = computed(() => props.buttonLabel ?? `Help: ${props.label}`);
</script>

<template>
    <AppPopover :placement="placement" :drawer-title="label" :aria-label="label">
        <template #trigger>
            <button
                type="button"
                class="btn btn-quiet btn-square btn-pill btn-sm karyl-help-tip-trigger"
                :aria-label="triggerName"
            >
                <HelpCircleIcon class="icon" aria-hidden="true" />
            </button>
        </template>
        <div class="karyl-help-tip-body">
            <slot />
        </div>
    </AppPopover>
</template>

<style scoped>
.karyl-help-tip-trigger {
    vertical-align: middle;
}

.karyl-help-tip-body {
    max-width: 22rem;
    line-height: 1.6;
}

.karyl-help-tip-body > :deep(* + *) {
    margin-top: var(--spacing-xs);
}
</style>
