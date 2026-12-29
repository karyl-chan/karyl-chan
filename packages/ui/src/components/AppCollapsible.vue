<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import ChevronDownIcon from '@master/icons-vue/native/16/soft/chevron-down';

/**
 * AppCollapsible — a titled block that folds: the lists, settings and status blocks of a sidebar or an info
 * panel. Its title row looks like an `accordion-trigger` (with its `accordion-chevron`, and its badges in an
 * `accordion-end`), but it is a heading
 * holding a real `<button>` rather than a `<summary>`, so the row can carry what an accordion cannot:
 *
 * - `count`: how many things are inside, a badge shown while folded.
 * - `alert`: how many of them wait for someone, a warning badge shown while folded, so folding never hides
 *   something to act on. Both badges have an accessible name (`countLabel` / `alertLabel`).
 * - `#end`: other actions at the end of the title row (an "All" link, a menu), outside the button, so pressing
 *   them never folds the block.
 * - `storageKey`: the open state survives a reload (localStorage, under `karyl:collapsible:<key>`). Where the
 *   storage is blocked, the state only lasts for this page.
 * - `reveal()` (exposed): unfold, remember it, and move focus to the title row, e.g. when a folded sidebar's
 *   icon for this block is pressed.
 *
 * The block is a `<section>` named by its title. The body unmounts nothing: it is hidden while folded. Opening
 * fades the body in and turns the chevron over in 120ms; under `prefers-reduced-motion` neither plays.
 *
 * Use `accordion` / `AppItemCard` instead for a list of rows that open in place (questions, settings items).
 */
const props = withDefaults(defineProps<{
    title: string;
    /** Things inside, shown as a badge while folded. `null` shows none. */
    count?: number | null;
    /** Things inside that wait for someone, shown as a warning badge while folded. `0` shows none. */
    alert?: number;
    /** The count badge's accessible name. */
    countLabel?: (count: number) => string;
    /** The alert badge's accessible name. */
    alertLabel?: (alert: number) => string;
    /** Remember the open state in localStorage under this key. */
    storageKey?: string;
    /** Open state when nothing is remembered. */
    defaultOpen?: boolean;
    /** Heading level of the title row. */
    level?: 2 | 3 | 4 | 5 | 6;
}>(), {
    count: null,
    alert: 0,
    countLabel: (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`,
    alertLabel: (alert: number) => `${alert} waiting for you`,
    storageKey: undefined,
    defaultOpen: true,
    level: 2
});

const emit = defineEmits<{
    /** The block opened or folded, by its button or by `reveal()`. */
    (e: 'toggle', open: boolean): void;
}>();

const STORAGE_PREFIX = 'karyl:collapsible:';

function readStored(key: string, fallback: boolean): boolean {
    try {
        const value = window.localStorage.getItem(STORAGE_PREFIX + key);
        return value === null ? fallback : value === '1';
    } catch {
        // localStorage may be blocked (private windows, policies).
        return fallback;
    }
}

function store(key: string, value: boolean): void {
    try {
        window.localStorage.setItem(STORAGE_PREFIX + key, value ? '1' : '0');
    } catch {
        // Not remembered; this page still follows the choice.
    }
}

const id = useId();
const titleId = `${id}-title`;
const bodyId = `${id}-body`;
const open = ref(props.storageKey ? readStored(props.storageKey, props.defaultOpen) : props.defaultOpen);
const trigger = ref<HTMLButtonElement | null>(null);
const body = ref<HTMLElement | null>(null);

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const reducedMotion = ref(false);
let motionQuery: MediaQueryList | null = null;
const onMotionChange = (event: MediaQueryListEvent) => {
    reducedMotion.value = event.matches;
};
onMounted(() => {
    if (typeof window.matchMedia !== 'function') return;
    motionQuery = window.matchMedia(REDUCED_MOTION);
    reducedMotion.value = motionQuery.matches;
    motionQuery.addEventListener?.('change', onMotionChange);
});
onBeforeUnmount(() => motionQuery?.removeEventListener?.('change', onMotionChange));

/** The body fades in as it opens; nothing plays under reduced motion or where the Web Animations API is missing. */
function playOpening(): void {
    const element = body.value;
    if (reducedMotion.value || !element || typeof element.animate !== 'function') return;
    element.animate(
        [{ opacity: 0, transform: 'translateY(-2px)' }, { opacity: 1, transform: 'none' }],
        { duration: 120, easing: 'ease-out' }
    );
}

async function setOpen(next: boolean): Promise<void> {
    if (open.value === next) return;
    open.value = next;
    if (props.storageKey) store(props.storageKey, next);
    emit('toggle', next);
    if (next) {
        await nextTick();
        playOpening();
    }
}

function toggle(): void {
    void setOpen(!open.value);
}

defineExpose({
    /** Unfold (and remember it), then move focus to the title row. */
    async reveal(): Promise<void> {
        await setOpen(true);
        await nextTick();
        trigger.value?.focus();
    }
});
</script>

<template>
    <section
        :class="['karyl-collapsible', { 'karyl-collapsible-reduced-motion': reducedMotion }]"
        :aria-labelledby="titleId"
    >
        <component :is="`h${level}`" class="karyl-collapsible-heading">
            <button
                ref="trigger"
                type="button"
                class="accordion-trigger karyl-collapsible-trigger"
                :aria-expanded="open"
                :aria-controls="bodyId"
                @click="toggle"
            >
                <span :id="titleId" class="karyl-collapsible-title">{{ title }}</span>
                <span v-if="!open && (count !== null || alert > 0)" class="accordion-end karyl-collapsible-badges">
                    <span v-if="count !== null" class="badge badge-sm karyl-collapsible-count">
                        <span aria-hidden="true">{{ count }}</span>
                        <span class="sr-only">{{ countLabel(count) }}</span>
                    </span>
                    <span v-if="alert > 0" class="badge badge-sm badge-warning karyl-collapsible-alert">
                        <span aria-hidden="true">{{ alert }}</span>
                        <span class="sr-only">{{ alertLabel(alert) }}</span>
                    </span>
                </span>
                <ChevronDownIcon class="icon accordion-chevron karyl-collapsible-chevron" aria-hidden="true" />
            </button>
            <span v-if="$slots.end" class="karyl-collapsible-end"><slot name="end" /></span>
        </component>
        <div v-show="open" :id="bodyId" ref="body" class="karyl-collapsible-body">
            <slot />
        </div>
    </section>
</template>

<style scoped>
/* The heading only lays out the row; the trigger carries the accordion title's type and padding. */
.karyl-collapsible-heading {
    display: flex;
    align-items: flex-start;
    gap: var(--spacing-xs);
    margin: 0;
    font: inherit;
}

/* A button, not a summary: clear what a button brings, so it looks like the accordion's title row. */
.karyl-collapsible-trigger {
    flex: 1;
    min-width: 0;
    justify-content: flex-start;
    gap: var(--spacing-xs);
    margin: 0;
    border: 0;
    background: none;
    text-align: start;
    appearance: none;
}

.karyl-collapsible-title {
    flex: 1;
    min-width: 0;
}

/* The badges stand in the accordion's end part, on the title's first line, before the chevron. */
.karyl-collapsible-badges {
    display: inline-flex;
    gap: var(--spacing-3xs);
}

/* The chevron turns over while open, as an open accordion row's does, in 120ms. */
.karyl-collapsible-trigger .karyl-collapsible-chevron {
    transition-duration: 120ms;
}
.karyl-collapsible-trigger[aria-expanded='true'] .karyl-collapsible-chevron {
    rotate: x 180deg;
}

/* The end actions sit on the title's first line, centred on it. */
.karyl-collapsible-end {
    flex: none;
    display: inline-flex;
    align-items: center;
    align-self: center;
}

.karyl-collapsible-reduced-motion .karyl-collapsible-chevron {
    transition: none;
}
@media (prefers-reduced-motion: reduce) {
    .karyl-collapsible-trigger .karyl-collapsible-chevron {
        transition: none;
    }
}
</style>
