<script setup lang="ts">
/**
 * AppTabsRouted — AppTabs with URL query-param sync via `vue-router`.
 *
 * Tab + sub-tab keys two-way sync with URL query params, so a deep-link
 * like `?tab=settings&sub=invites` lands on the right card and
 * middle-clicking a tab opens it in a new browser tab.
 *
 * The first tab/sub key is treated as the default and omitted from the
 * URL to keep shared links short. When two routed AppTabs share the
 * same page, give each one a unique `name` prop so their query keys
 * don't collide (`name="foo"` → `foo-tab` / `foo-sub`).
 *
 * For non-routed callers, use `AppTabs` (this file's plain sibling) —
 * which does NOT import vue-router and so doesn't pull it into your
 * plugin SPA's bundle.
 *
 * Keyboard / ARIA behaviour matches AppTabs (roving tabindex, Arrow /
 * Home / End navigation skipping disabled tabs, tabpanel wiring); a
 * keyboard move updates the URL with `router.replace` so arrowing across
 * tabs does not flood the history stack.
 *
 * NB: separate component (vs an `routed` prop on AppTabs) so that
 * plugin SPAs that never use routed tabs don't transitively depend on
 * `vue-router`.
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter, RouterLink, type LocationQueryRaw } from 'vue-router';
import TabLayout from './TabLayout.vue';
import type { TabDef } from './tab-types';

const props = withDefaults(defineProps<{
    modelValue: string;
    tabs: TabDef[];
    subModelValue?: string;
    subTabs?: TabDef[];
    subLayout?: 'top' | 'sidebar';
    /** Namespace prefix for the URL query keys; required when multiple
     *  routed AppTabs share a page. Empty (default) = plain `tab` /
     *  `sub`; non-empty = `${name}-tab` / `${name}-sub`. */
    name?: string;
    /** Primary-tab appearance on desktop: `underline` (Master UI `tabs`) or `pill` (`segmented`). Matches AppTabs. */
    variant?: 'underline' | 'pill';
    /** Accessible names of the two tablists. */
    label?: string;
    subLabel?: string;
}>(), {
    subModelValue: undefined,
    subTabs: () => [],
    subLayout: 'top',
    name: '',
    variant: 'underline',
    label: undefined,
    subLabel: undefined
});

const emit = defineEmits<{
    (e: 'update:modelValue', value: string): void;
    (e: 'update:subModelValue', value: string): void;
}>();

const route = useRoute();
const router = useRouter();

const tabKey = computed(() => props.name ? `${props.name}-tab` : 'tab');
const subKey = computed(() => props.name ? `${props.name}-sub` : 'sub');
const defaultTab = computed(() => props.tabs[0]?.key ?? '');
const defaultSub = computed(() => props.subTabs[0]?.key ?? '');

function pickPrimary(key: string) { emit('update:modelValue', key); }
function pickSub(key: string) { emit('update:subModelValue', key); }

function readQuery(key: string): string {
    const v = route.query[key];
    return typeof v === 'string' ? v : '';
}

function readFromRoute() {
    const wantTab = readQuery(tabKey.value) || defaultTab.value;
    if (wantTab && wantTab !== props.modelValue) emit('update:modelValue', wantTab);

    if (props.subModelValue === undefined) return;
    const wantSub = readQuery(subKey.value) || defaultSub.value;
    if (wantSub && wantSub !== props.subModelValue) emit('update:subModelValue', wantSub);
}

function syncToRoute() {
    const next: LocationQueryRaw = { ...route.query };
    next[tabKey.value] = props.modelValue && props.modelValue !== defaultTab.value
        ? props.modelValue : undefined;
    next[subKey.value] = props.subModelValue && props.subModelValue !== defaultSub.value
        ? props.subModelValue : undefined;

    if ((route.query[tabKey.value] ?? null) === (next[tabKey.value] ?? null)
        && (route.query[subKey.value] ?? null) === (next[subKey.value] ?? null)) {
        return;
    }
    router.replace({ query: next });
}

// Seed from the URL on mount before any state→URL watcher fires —
// otherwise the initial sync would clobber the deep-link.
readFromRoute();

watch(() => [props.modelValue, props.subModelValue], () => syncToRoute());
watch(() => route.query, () => readFromRoute());

// Per-primary-tab memory of the last non-default sub the user picked.
const subMemory = ref<Record<string, string>>({});
watch(
    () => [props.modelValue, props.subModelValue, defaultSub.value] as const,
    ([tab, sub, def]) => {
        if (tab && typeof sub === 'string' && sub && sub !== def) {
            subMemory.value[tab] = sub;
        }
    },
    { immediate: true }
);

function tabLinkTo(key: string) {
    const q: LocationQueryRaw = { ...route.query };
    q[tabKey.value] = key === defaultTab.value ? undefined : key;
    const remembered = subMemory.value[key];
    q[subKey.value] = remembered ?? undefined;
    return { path: route.path, query: q };
}
function subLinkTo(key: string) {
    const q: LocationQueryRaw = { ...route.query };
    q[subKey.value] = key === defaultSub.value ? undefined : key;
    return { path: route.path, query: q };
}

function linkTo(level: 'primary' | 'sub', key: string) {
    return level === 'primary' ? tabLinkTo(key) : subLinkTo(key);
}
function pick(level: 'primary' | 'sub', key: string) {
    if (level === 'primary') pickPrimary(key);
    else pickSub(key);
}
/** A keyboard move replaces the URL instead of pushing, so arrowing across tabs does not flood history. */
function key(level: 'primary' | 'sub', key: string) {
    router.replace(linkTo(level, key));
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
        :link-component="RouterLink"
        :link-to="linkTo"
        @pick="pick"
        @key="key"
    >
        <slot />
    </TabLayout>
</template>
