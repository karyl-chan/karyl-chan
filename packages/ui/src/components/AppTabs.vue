<script setup lang="ts">
import TabLayout from './TabLayout.vue';
import type { TabDef } from './tab-types';

export type { TabDef };

/**
 * AppTabs — two levels of tabs over one panel, on Master UI's `tabs` / `segmented` markup. No vue-router
 * dependency: choosing a tab emits `update:modelValue` / `update:subModelValue`, and the parent owns the
 * selection.
 *
 * - Primary tabs: `tabs` (default), or `segmented` with `variant="pill"`.
 * - Sub-tabs: a small `tabs` row under the primary one (`subLayout="top"`), or a vertical column beside the
 *   panel (`subLayout="sidebar"`).
 * - Phone-sized viewport: the tabs stay tabs. A row that does not fit scrolls sideways, fades at the edge where
 *   more tabs wait and keeps the selected one in view; the `sidebar` column becomes a small row.
 *
 * Keyboard (WAI-ARIA tabs): each tablist is one Tab stop; ArrowLeft / ArrowRight (ArrowUp / ArrowDown in the
 * vertical column), Home and End move between tabs, skipping disabled ones, and select as they go. The panel
 * is a `role="tabpanel"` labelled by the selected sub-tab (or primary tab).
 *
 * For URL-synced tabs use `AppTabsRouted`.
 */
withDefaults(defineProps<{
    modelValue: string;
    tabs: TabDef[];
    subModelValue?: string;
    subTabs?: TabDef[];
    /** Where sub-tabs sit on desktop; on a phone they are always a row on top. */
    subLayout?: 'top' | 'sidebar';
    /** Primary-tab appearance: `underline` (Master UI `tabs`) or `pill` (`segmented`). */
    variant?: 'underline' | 'pill';
    /** Accessible name of the primary tablist. */
    label?: string;
    /** Accessible name of the sub-tab tablist. */
    subLabel?: string;
}>(), {
    subModelValue: undefined,
    subTabs: () => [],
    subLayout: 'top',
    variant: 'underline',
    label: undefined,
    subLabel: undefined
});

const emit = defineEmits<{
    (e: 'update:modelValue', value: string): void;
    (e: 'update:subModelValue', value: string): void;
}>();

function choose(level: 'primary' | 'sub', key: string) {
    if (level === 'primary') emit('update:modelValue', key);
    else emit('update:subModelValue', key);
}
</script>

<template>
    <TabLayout
        :model-value="modelValue"
        :tabs="tabs"
        :sub-model-value="subModelValue"
        :sub-tabs="subTabs"
        :sub-layout="subLayout"
        :variant="variant"
        :label="label"
        :sub-label="subLabel"
        @pick="choose"
        @key="choose"
    >
        <slot />
    </TabLayout>
</template>
