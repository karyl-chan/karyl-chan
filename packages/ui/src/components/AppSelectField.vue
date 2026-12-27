<script setup lang="ts" generic="V extends string | number | null">
import { computed, nextTick, ref, useId, watch, watchEffect } from 'vue';
import ChevronDownIcon from '@master/icons-vue/native/16/soft/chevron-down';
import SearchIcon from '@master/icons-vue/native/16/soft/search';
import { combobox } from '@master/ui/behaviors/combobox.js';
import { listbox } from '@master/ui/behaviors/listbox.js';
import { useBreakpoint } from '../composables/use-breakpoint';
import AppModal from './AppModal.vue';

/**
 * AppSelectField — pick one value from a list, on Master UI's native controls.
 *
 * - Default: a native `<select class="select">`. The browser owns the list, the keys and, on a phone, its own
 *   picker; where `appearance: base-select` is supported Master UI draws the list in its own material.
 *   Grouped options become `<optgroup>`s.
 * - `filter`: a Master UI `combobox` — a text field that filters a `listbox` as you type, driven by Master
 *   UI's combobox behavior. For long lists.
 * - Phone-sized viewport, either way: a select-like button that opens a sheet (AppModal) holding the options
 *   as a `listbox` in the sheet's body, its words lined up with the sheet's title (Master UI's listbox
 *   behavior: arrows, Home / End, typing to jump). With `filter` a search field, a Master UI `input-group` like
 *   any other field, stands over the list and filters it; the arrows and Enter work the list from the field.
 *   Picking an option closes the sheet.
 *
 * What this adds over the bare controls: values of any type (strings, numbers, null) — the controls carry
 * an option's index and this component maps it back — and grouping from a `group` field on each option.
 *
 * With `label` the control is wrapped in a Master UI `field` that names it (`hideLabel` keeps the name without
 * showing it); otherwise name it with `ariaLabel` (or a `<label for>` of your own via the forwarded `id`).
 * `hint` and `error` stand under the control, outside the label, tied to it with `aria-describedby`; an error
 * also makes it `aria-invalid`, and Master UI swaps the hint for it.
 */
export interface SelectOption<V> {
    value: V;
    label: string;
    group?: string | null;
    disabled?: boolean;
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    modelValue: V;
    options: SelectOption<V>[];
    /** Shown while no option is chosen. */
    placeholder?: string;
    disabled?: boolean;
    /** Visible label: wraps the control in a Master UI `field`. */
    label?: string;
    /** Name the control with `label` without showing it. */
    hideLabel?: boolean;
    /** Accessible name when there is no label. */
    ariaLabel?: string;
    /** A quiet line under the control. */
    hint?: string;
    /** An error under the control, in place of the hint. */
    error?: string;
    /** Use a filtering combobox instead of the native select. */
    filter?: boolean;
    /** Accessible name of the combobox's toggle button. */
    toggleLabel?: string;
    /** What the combobox's list says when nothing matches. */
    noMatchesLabel?: string;
    /** Heading of the phone sheet; falls back to `label`, then `placeholder`. */
    drawerTitle?: string;
    /** Placeholder of the phone sheet's search field. */
    filterPlaceholder?: string;
    id?: string;
}>(), {
    placeholder: '',
    disabled: false,
    label: '',
    hideLabel: false,
    ariaLabel: undefined,
    hint: '',
    error: '',
    filter: false,
    toggleLabel: 'Show options',
    noMatchesLabel: 'No matches',
    drawerTitle: '',
    filterPlaceholder: 'Search',
    id: undefined
});

const emit = defineEmits<{
    (e: 'update:modelValue', value: V): void;
}>();

const generated = useId();
const controlId = computed(() => props.id ?? generated);
const listId = `${generated}-list`;
const hintId = `${generated}-hint`;
const errorId = `${generated}-error`;

/** A `field` around the control when there is a label, a hint or an error to hold. */
const asField = computed(() => !!(props.label || props.hint || props.error));
const showLabel = computed(() => !!props.label && !props.hideLabel);
/** `aria-label` of the control: the hidden label, or `ariaLabel` when there is no label at all. */
const controlName = computed(() => (props.label ? (props.hideLabel ? props.label : undefined) : props.ariaLabel));
/** Bound on the control as one bag: its name, what describes it, and whether it is in error. */
const described = computed(() => ({
    'aria-label': controlName.value,
    'aria-describedby': [props.hint && hintId, props.error && errorId].filter(Boolean).join(' ') || undefined,
    'aria-invalid': props.error ? 'true' as const : undefined
}));

const selectedIndex = computed(() => props.options.findIndex((option) => option.value === props.modelValue));

interface Group {
    label: string | null;
    items: { option: SelectOption<V>; index: number }[];
}
const groups = computed<Group[]>(() => {
    const out: Group[] = [];
    const byKey = new Map<string, Group>();
    props.options.forEach((option, index) => {
        const key = option.group ?? '';
        let group = byKey.get(key);
        if (!group) {
            group = { label: option.group ?? null, items: [] };
            byKey.set(key, group);
            out.push(group);
        }
        group.items.push({ option, index });
    });
    return out;
});

function pick(index: number) {
    const option = props.options[index];
    if (option && option.value !== props.modelValue) emit('update:modelValue', option.value);
}

function onSelectChange(event: Event) {
    const raw = (event.target as HTMLSelectElement).value;
    if (raw !== '') pick(Number(raw));
}

// ── Combobox (filter) ────────────────────────────────────────────────
const comboRoot = ref<HTMLElement | null>(null);
let handle: ReturnType<typeof combobox> | null = null;

watchEffect((onCleanup) => {
    const root = comboRoot.value;
    if (!root) return;
    const attached = combobox(root);
    handle = attached;
    attached.value = selectedIndex.value >= 0 ? String(selectedIndex.value) : null;
    onCleanup(() => {
        attached();
        if (handle === attached) handle = null;
    });
}, { flush: 'post' });

watch(selectedIndex, (index) => {
    if (handle) handle.value = index >= 0 ? String(index) : null;
}, { flush: 'post' });

function onComboChange() {
    const value = handle?.value;
    if (typeof value === 'string') pick(Number(value));
}

// ── Phone sheet ──────────────────────────────────────────────────────
const { isMobile } = useBreakpoint();
const sheet = computed(() => isMobile.value);
const sheetOpen = ref(false);
const sheetList = ref<HTMLElement | null>(null);
const selectedLabel = computed(() => props.options[selectedIndex.value]?.label ?? '');
const sheetTitle = computed(() => props.drawerTitle || props.label || props.ariaLabel || props.placeholder || '');

// Without a filter the listbox behavior gives the list its keys; a chosen option is picked and closes the sheet.
watchEffect((onCleanup) => {
    const list = sheetList.value;
    if (!list || props.filter) return;
    const attached = listbox(list);
    const onChange = () => {
        const value = attached.value;
        if (typeof value === 'string') onSheetPick(Number(value));
    };
    list.addEventListener('change', onChange);
    onCleanup(() => {
        list.removeEventListener('change', onChange);
        attached();
    });
}, { flush: 'post' });

/*
 * With a filter the field filters the list as Master UI's listbox expects a script to: options that do not
 * hold the query get `hidden` (the stylesheet then hides an emptied group and shows the empty state), and the
 * active option is `aria-selected`, named by the field's `aria-activedescendant`.
 */
const query = ref('');
const activeIndex = ref(-1);
const matches = (option: SelectOption<V>) => option.label.toLowerCase().includes(query.value.trim().toLowerCase());
const reachable = computed(() => props.options
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => !option.disabled && matches(option))
    .map(({ index }) => index));

watch(sheetOpen, (open) => {
    if (!open) return;
    query.value = '';
    activeIndex.value = reachable.value.includes(selectedIndex.value) ? selectedIndex.value : (reachable.value[0] ?? -1);
});
watch(query, () => {
    activeIndex.value = reachable.value[0] ?? -1;
});
watch(activeIndex, (index) => nextTick(() => reveal(index)));

/** Scroll the list, and only the list, to an option: scrollIntoView would also move the sheet's swipe track. */
function reveal(index: number) {
    const list = sheetList.value;
    const option = list?.querySelector<HTMLElement>(`[data-value="${index}"]`);
    if (!list || !option) return;
    const outer = list.getBoundingClientRect();
    const inner = option.getBoundingClientRect();
    if (inner.top < outer.top) list.scrollTop -= outer.top - inner.top;
    else if (inner.bottom > outer.bottom) list.scrollTop += inner.bottom - outer.bottom;
}

function onSearchKey(event: KeyboardEvent) {
    // While an input method composes, Enter and the arrows belong to it.
    if (event.isComposing || event.keyCode === 229) return;
    const list = reachable.value;
    const at = list.indexOf(activeIndex.value);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!list.length) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        activeIndex.value = list[at < 0 ? 0 : Math.min(list.length - 1, Math.max(0, at + step))] ?? -1;
    } else if (event.key === 'Enter' && at >= 0) {
        event.preventDefault();
        onSheetPick(activeIndex.value);
    }
}

watch(sheet, (on) => {
    if (!on) sheetOpen.value = false;
});

function onSheetPick(index: number) {
    if (props.options[index]?.disabled) return;
    pick(index);
    sheetOpen.value = false;
}
</script>

<template>
    <div :class="asField ? 'field' : 'karyl-select-bare'">
        <label v-if="showLabel" :for="controlId">{{ label }}</label>

        <button
            v-if="sheet"
            :id="controlId"
            type="button"
            :class="['select', 'karyl-select-trigger', { 'karyl-select-empty': selectedIndex < 0 }]"
            aria-haspopup="dialog"
            :aria-expanded="sheetOpen ? 'true' : 'false'"
            :disabled="disabled"
            v-bind="{ ...described, ...$attrs }"
            @click="sheetOpen = true"
        >
            <span class="karyl-select-value">{{ selectedIndex >= 0 ? selectedLabel : placeholder }}</span>
            <ChevronDownIcon class="icon" aria-hidden="true" />
        </button>

        <select
            v-else-if="!filter"
            :id="controlId"
            class="select"
            :value="selectedIndex >= 0 ? String(selectedIndex) : ''"
            :disabled="disabled"
            v-bind="{ ...described, ...$attrs }"
            @change="onSelectChange"
        >
            <option v-if="selectedIndex < 0" class="select-option" value="" disabled>{{ placeholder }}</option>
            <template v-for="(group, gi) in groups" :key="gi">
                <optgroup v-if="group.label !== null" :label="group.label">
                    <option
                        v-for="item in group.items"
                        :key="item.index"
                        class="select-option"
                        :value="String(item.index)"
                        :disabled="item.option.disabled"
                    >{{ item.option.label }}</option>
                </optgroup>
                <template v-else>
                    <option
                        v-for="item in group.items"
                        :key="item.index"
                        class="select-option"
                        :value="String(item.index)"
                        :disabled="item.option.disabled"
                    >{{ item.option.label }}</option>
                </template>
            </template>
        </select>

        <div v-else ref="comboRoot" class="combobox" v-bind="$attrs">
            <div class="input-group">
                <input
                    :id="controlId"
                    class="input-group-field"
                    role="combobox"
                    aria-expanded="false"
                    :aria-controls="listId"
                    aria-autocomplete="list"
                    autocomplete="off"
                    v-bind="described"
                    :placeholder="placeholder"
                    :disabled="disabled"
                    @change="onComboChange"
                >
                <button type="button" class="combobox-toggle" tabindex="-1" :aria-label="toggleLabel" :disabled="disabled">
                    <ChevronDownIcon class="icon" aria-hidden="true" />
                </button>
            </div>
            <div :id="listId" popover="manual" class="listbox" role="listbox" :aria-label="label || ariaLabel">
                <template v-for="(group, gi) in groups" :key="gi">
                    <div
                        v-if="group.label !== null"
                        class="listbox-group"
                        role="group"
                        :aria-labelledby="`${listId}-group-${gi}`"
                    >
                        <div :id="`${listId}-group-${gi}`" class="listbox-label">{{ group.label }}</div>
                        <div
                            v-for="item in group.items"
                            :id="`${listId}-${item.index}`"
                            :key="item.index"
                            class="listbox-option"
                            role="option"
                            :data-value="String(item.index)"
                            :aria-checked="item.index === selectedIndex ? 'true' : 'false'"
                            :aria-disabled="item.option.disabled || undefined"
                        >{{ item.option.label }}</div>
                    </div>
                    <template v-else>
                        <div
                            v-for="item in group.items"
                            :id="`${listId}-${item.index}`"
                            :key="item.index"
                            class="listbox-option"
                            role="option"
                            :data-value="String(item.index)"
                            :aria-checked="item.index === selectedIndex ? 'true' : 'false'"
                            :aria-disabled="item.option.disabled || undefined"
                        >{{ item.option.label }}</div>
                    </template>
                </template>
                <div class="listbox-empty">{{ noMatchesLabel }}</div>
            </div>
        </div>

        <p v-if="hint" :id="hintId" class="field-hint">{{ hint }}</p>
        <p v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</p>

        <AppModal
            v-if="sheet"
            :visible="sheetOpen"
            :title="sheetTitle"
            class="karyl-select-sheet"
            @close="sheetOpen = false"
        >
            <label v-if="filter" class="input-group">
                <SearchIcon class="icon" aria-hidden="true" />
                <input
                    v-model="query"
                    class="input-group-field"
                    type="search"
                    role="combobox"
                    aria-expanded="true"
                    :aria-controls="`${listId}-sheet`"
                    aria-autocomplete="list"
                    :aria-activedescendant="activeIndex >= 0 ? `${listId}-sheet-${activeIndex}` : undefined"
                    autocomplete="off"
                    :aria-label="filterPlaceholder"
                    :placeholder="filterPlaceholder"
                    autofocus
                    @keydown="onSearchKey"
                >
            </label>
            <div
                :id="`${listId}-sheet`"
                ref="sheetList"
                class="listbox karyl-select-sheet-list"
                role="listbox"
                :aria-label="sheetTitle"
                :tabindex="filter ? undefined : 0"
                :autofocus="!filter"
            >
                <template v-for="(group, gi) in groups" :key="gi">
                    <div
                        v-if="group.label !== null"
                        class="listbox-group"
                        role="group"
                        :aria-labelledby="`${listId}-sheet-group-${gi}`"
                    >
                        <div :id="`${listId}-sheet-group-${gi}`" class="listbox-label">{{ group.label }}</div>
                        <div
                            v-for="item in group.items"
                            :id="`${listId}-sheet-${item.index}`"
                            :key="item.index"
                            class="listbox-option"
                            role="option"
                            :data-value="String(item.index)"
                            :hidden="filter && !matches(item.option)"
                            :aria-selected="filter && item.index === activeIndex ? 'true' : undefined"
                            :aria-checked="item.index === selectedIndex ? 'true' : 'false'"
                            :aria-disabled="item.option.disabled || undefined"
                            @click="onSheetPick(item.index)"
                        >{{ item.option.label }}</div>
                    </div>
                    <template v-else>
                        <div
                            v-for="item in group.items"
                            :id="`${listId}-sheet-${item.index}`"
                            :key="item.index"
                            class="listbox-option"
                            role="option"
                            :data-value="String(item.index)"
                            :hidden="filter && !matches(item.option)"
                            :aria-selected="filter && item.index === activeIndex ? 'true' : undefined"
                            :aria-checked="item.index === selectedIndex ? 'true' : 'false'"
                            :aria-disabled="item.option.disabled || undefined"
                            @click="onSheetPick(item.index)"
                        >{{ item.option.label }}</div>
                    </template>
                </template>
                <div class="listbox-empty">{{ noMatchesLabel }}</div>
            </div>
        </AppModal>
    </div>
</template>

<style scoped>
/* Without a label the wrapper stays out of the caller's layout. */
.karyl-select-bare {
    display: contents;
}

/*
 * The phone trigger: a button drawn as Master UI's select. A button has no ::picker-icon, so it carries the
 * chevron as an icon, at the size, weight, ink and place select.css gives a select's; the one select.css draws in
 * the background where ::picker-icon is unsupported is left out.
 */
.karyl-select-trigger {
    --select-indicator: none;
    --icon-size: .875rem;
    --icon-stroke: 1.5;
    --icon-color: var(--color-text-muted);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-xs);
    width: 100%;
    padding-inline-end: calc(var(--select-padding-x) - .125rem);
    text-align: start;
}
.karyl-select-trigger[hidden] {
    display: none;
}
.karyl-select-trigger:disabled {
    --icon-color: var(--color-text-disabled);
}
@media (forced-colors: active) {
    .karyl-select-trigger {
        --icon-color: FieldText;
    }
    .karyl-select-trigger:disabled {
        --icon-color: GrayText;
    }
}
.karyl-select-value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
/* A placeholder, in the ink of a field's. */
.karyl-select-empty:not(:disabled) .karyl-select-value {
    color: var(--color-text-muted);
}
</style>

<style>
/*
 * The sheet: the field stays put over the list, which scrolls. The list stands in the body's padding, pulled out
 * by its inset and an option's .5rem padding (listbox.css), so the options' words line up with the title and the
 * field's edge.
 */
.karyl-select-sheet .dialog-body {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
}
.karyl-select-sheet-list {
    flex: 1 1 auto;
    min-height: 0;
    margin-inline: calc(-1 * (var(--listbox-inset) + .5rem));
}
</style>
