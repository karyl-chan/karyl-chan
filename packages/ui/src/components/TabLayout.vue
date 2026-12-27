<script setup lang="ts">
import { computed, useId, type Component } from 'vue';
import { useBreakpoint } from '../composables/use-breakpoint';
import AppSelectField, { type SelectOption } from './AppSelectField.vue';
import type { TabDef } from './tab-types';
import { onTablistKeydown, rovingTabKey } from './tab-keyboard';

/**
 * The shared body of AppTabs and AppTabsRouted (internal, not exported): two levels of tabs on Master UI's
 * markup, and one tab panel.
 *
 * - Primary tabs: `tabs` (words on a hairline, the selected one underlined), or `segmented` with
 *   `variant="pill"`.
 * - Sub-tabs: `tabs tabs-sm` under the primary row, or a vertical `tabs` column beside the panel with
 *   `subLayout="sidebar"`.
 * - Phone-sized viewport: each level becomes an AppSelectField.
 *
 * Tabs are buttons, or links when the owner passes `linkComponent` + `linkTo` (AppTabsRouted passes
 * RouterLink, so this file never imports vue-router). Keyboard: one Tab stop per tablist, arrows / Home / End
 * select as they move (tab-keyboard.ts).
 */
const props = withDefaults(defineProps<{
    modelValue: string;
    tabs: TabDef[];
    subModelValue?: string;
    subTabs?: TabDef[];
    subLayout?: 'top' | 'sidebar';
    variant?: 'underline' | 'pill';
    /** Accessible names of the two tablists. */
    label?: string;
    subLabel?: string;
    linkComponent?: Component;
    linkTo?: (level: 'primary' | 'sub', key: string) => unknown;
}>(), {
    subModelValue: undefined,
    subTabs: () => [],
    subLayout: 'top',
    variant: 'underline',
    label: undefined,
    subLabel: undefined,
    linkComponent: undefined,
    linkTo: undefined
});

const emit = defineEmits<{
    /** A tab was chosen by click or select. */
    (e: 'pick', level: 'primary' | 'sub', key: string): void;
    /** A tab was reached with the keyboard. */
    (e: 'key', level: 'primary' | 'sub', key: string): void;
}>();

const { isMobile } = useBreakpoint();
const hasSub = computed(() => props.subTabs.length > 0);

const toOptions = (tabs: TabDef[]): SelectOption<string>[] =>
    tabs.map((t) => ({ value: t.key, label: t.label, disabled: t.disabled }));

const uid = useId();
const panelId = `${uid}-panel`;
const tabId = (level: 'primary' | 'sub', i: number) => `${uid}-${level}-${i}`;
const primaryRoving = computed(() => rovingTabKey(props.tabs, props.modelValue));
const subRoving = computed(() => rovingTabKey(props.subTabs, props.subModelValue));
const panelLabelledBy = computed(() => {
    if (hasSub.value) {
        const si = props.subTabs.findIndex((t) => t.key === props.subModelValue);
        if (si !== -1) return tabId('sub', si);
    }
    const pi = props.tabs.findIndex((t) => t.key === props.modelValue);
    return pi !== -1 ? tabId('primary', pi) : undefined;
});

const primaryClass = computed(() => (props.variant === 'pill' ? 'segmented' : 'tabs'));
const primaryItemClass = computed(() => (props.variant === 'pill' ? 'segmented-item' : 'tabs-item'));

function onKeydown(level: 'primary' | 'sub', vertical: boolean) {
    return (event: KeyboardEvent) => onTablistKeydown(
        event,
        level === 'primary' ? props.tabs : props.subTabs,
        (key) => emit('key', level, key),
        vertical ? 'vertical' : 'horizontal'
    );
}

interface Rendered {
    tab: TabDef;
    index: number;
    selected: boolean;
    roving: boolean;
}
const primaryItems = computed<Rendered[]>(() => props.tabs.map((tab, index) => ({
    tab, index, selected: tab.key === props.modelValue, roving: tab.key === primaryRoving.value
})));
const subItems = computed<Rendered[]>(() => props.subTabs.map((tab, index) => ({
    tab, index, selected: tab.key === props.subModelValue, roving: tab.key === subRoving.value
})));

function itemAttrs(level: 'primary' | 'sub', item: Rendered) {
    return {
        id: tabId(level, item.index),
        role: 'tab',
        'aria-selected': item.selected,
        // RouterLink marks every link to the current path as the page, whatever its query, and Master UI draws that
        // as selected.
        'aria-current': undefined,
        'aria-controls': panelId,
        tabindex: item.roving ? 0 : -1,
        'data-tab-key': item.tab.key
    };
}
</script>

<template>
    <!-- Phone: each level is a select field. -->
    <div v-if="isMobile" class="karyl-tabs karyl-tabs-mobile">
        <AppSelectField
            :model-value="modelValue"
            :options="toOptions(tabs)"
            :aria-label="label"
            @update:model-value="(key: string) => emit('pick', 'primary', key)"
        />
        <AppSelectField
            v-if="hasSub && subModelValue !== undefined"
            :model-value="subModelValue"
            :options="toOptions(subTabs)"
            :aria-label="subLabel"
            @update:model-value="(key: string) => emit('pick', 'sub', key)"
        />
        <div class="karyl-tabs-panel">
            <slot />
        </div>
    </div>

    <div
        v-else
        :class="['karyl-tabs', hasSub && subLayout === 'sidebar' ? 'karyl-tabs-sidebar' : 'karyl-tabs-top']"
    >
        <div
            :class="['karyl-tabs-primary', primaryClass]"
            role="tablist"
            :aria-label="label"
            @keydown="onKeydown('primary', false)($event)"
        >
            <template v-for="item in primaryItems" :key="item.tab.key">
                <component
                    :is="linkComponent"
                    v-if="linkComponent && linkTo && !item.tab.disabled"
                    :to="linkTo('primary', item.tab.key)"
                    :class="primaryItemClass"
                    v-bind="itemAttrs('primary', item)"
                >
                    <component :is="item.tab.icon" v-if="item.tab.icon" class="icon" aria-hidden="true" />
                    {{ item.tab.label }}
                </component>
                <button
                    v-else
                    type="button"
                    :class="primaryItemClass"
                    v-bind="itemAttrs('primary', item)"
                    :disabled="item.tab.disabled"
                    @click="emit('pick', 'primary', item.tab.key)"
                >
                    <component :is="item.tab.icon" v-if="item.tab.icon" class="icon" aria-hidden="true" />
                    {{ item.tab.label }}
                </button>
            </template>
        </div>

        <div :class="hasSub && subLayout === 'sidebar' ? 'karyl-tabs-split' : 'karyl-tabs-stack'">
            <div
                v-if="hasSub"
                :class="['tabs', { 'tabs-sm': subLayout !== 'sidebar' }]"
                role="tablist"
                :aria-label="subLabel"
                :aria-orientation="subLayout === 'sidebar' ? 'vertical' : undefined"
                @keydown="onKeydown('sub', subLayout === 'sidebar')($event)"
            >
                <template v-for="item in subItems" :key="item.tab.key">
                    <component
                        :is="linkComponent"
                        v-if="linkComponent && linkTo && !item.tab.disabled"
                        :to="linkTo('sub', item.tab.key)"
                        class="tabs-item"
                        v-bind="itemAttrs('sub', item)"
                    >
                        <component :is="item.tab.icon" v-if="item.tab.icon" class="icon" aria-hidden="true" />
                        {{ item.tab.label }}
                    </component>
                    <button
                        v-else
                        type="button"
                        class="tabs-item"
                        v-bind="itemAttrs('sub', item)"
                        :disabled="item.tab.disabled"
                        @click="emit('pick', 'sub', item.tab.key)"
                    >
                        <component :is="item.tab.icon" v-if="item.tab.icon" class="icon" aria-hidden="true" />
                        {{ item.tab.label }}
                    </button>
                </template>
            </div>

            <div :id="panelId" class="karyl-tabs-panel" role="tabpanel" :aria-labelledby="panelLabelledBy">
                <slot />
            </div>
        </div>
    </div>
</template>

<style scoped>
/* Only the arrangement of the rows and the panel; every part is drawn by Master UI. */
.karyl-tabs,
.karyl-tabs-stack {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
    min-width: 0;
}

.karyl-tabs-mobile {
    gap: var(--spacing-sm);
}

.karyl-tabs-split {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--spacing-lg);
    align-items: start;
}

.karyl-tabs-panel {
    min-width: 0;
}

/* A segmented control is as wide as its items, not the row. */
.karyl-tabs-primary.segmented {
    align-self: flex-start;
}
</style>
