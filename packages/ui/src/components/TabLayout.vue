<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch, type Component } from 'vue';
import { useBreakpoint } from '../composables/use-breakpoint';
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
 * - Phone-sized viewport: the same rows. One longer than the screen scrolls sideways and fades at the edge where
 *   more tabs wait (Master UI's `tabs` and `segmented`), and the selected tab is kept in view. There is no room for a column
 *   beside the panel, so the `sidebar` sub-tabs become the small row.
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
    /** A tab was chosen by click. */
    (e: 'pick', level: 'primary' | 'sub', key: string): void;
    /** A tab was reached with the keyboard. */
    (e: 'key', level: 'primary' | 'sub', key: string): void;
}>();

const { isMobile } = useBreakpoint();
const hasSub = computed(() => props.subTabs.length > 0);

const sidebar = computed(() => hasSub.value && props.subLayout === 'sidebar' && !isMobile.value);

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

/*
 * Keep the selected tab of a row that scrolls in view: when the selection changes, and when the row gets another
 * width (its first one included, which a row in a closed dialog only has once that opens).
 */
const primaryRow = ref<HTMLElement | null>(null);
const subRow = ref<HTMLElement | null>(null);

/** Scroll the row, and only the row: scrollIntoView would also move the page. */
function reveal(row: HTMLElement | null) {
    const tab = row?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!row || !tab) return;
    // Master UI keeps what is scrolled to clear of the faded edges with scroll-padding.
    const clear = parseFloat(getComputedStyle(row).scrollPaddingInlineStart) || 0;
    const outer = row.getBoundingClientRect();
    const inner = tab.getBoundingClientRect();
    const before = inner.left - (outer.left + clear);
    const after = inner.right - (outer.right - clear);
    if (before < 0) row.scrollLeft += before;
    else if (after > 0) row.scrollLeft += Math.min(after, before);
}

watch(() => props.modelValue, () => reveal(primaryRow.value), { flush: 'post' });
watch(() => props.subModelValue, () => reveal(subRow.value), { flush: 'post' });

let widths: ResizeObserver | null = null;
onMounted(() => {
    widths = new ResizeObserver((entries) => entries.forEach((entry) => reveal(entry.target as HTMLElement)));
    watch([primaryRow, subRow], (rows, before) => {
        before?.forEach((row) => row && widths?.unobserve(row));
        rows.forEach((row) => row && widths?.observe(row));
    }, { immediate: true, flush: 'post' });
});
onBeforeUnmount(() => widths?.disconnect());
</script>

<template>
    <div class="karyl-tabs">
        <div
            ref="primaryRow"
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

        <div :class="sidebar ? 'karyl-tabs-split' : 'karyl-tabs-stack'">
            <div
                v-if="hasSub"
                ref="subRow"
                :class="['tabs', { 'tabs-sm': !sidebar }]"
                role="tablist"
                :aria-label="subLabel"
                :aria-orientation="sidebar ? 'vertical' : undefined"
                @keydown="onKeydown('sub', sidebar)($event)"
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
