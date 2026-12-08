<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ChevronDownIcon from '@master/icons-vue/native/16/soft/chevron-down';

/**
 * AppItemCard — a list item that opens in place, built as Master UI prescribes for "headed rows that open in
 * place": an `accordion` row (a native `<details>` with an `accordion-trigger` summary and its
 * `accordion-chevron`), put in a `card` (`card-flat`, for cards in a list) because an accordion has no surface
 * of its own. The browser owns the toggle, its keys and find-in-page; the panel opens to its own height.
 *
 * - `#title`: the row's title, in the summary. Only words go there: a summary holds no controls.
 * - `#leading` (a drag handle, an icon) and `#trailing` (badges, a switch, a menu) stand in the same row but
 *   outside the summary, so pressing them never toggles the row and they keep their own roles. The summary
 *   leaves room for them.
 * - The default slot is the `accordion-content`; `#footer` is a `card-footer` of actions under it. Both mount
 *   when the row opens and unmount once it has closed.
 *
 * karyl's own parts: the controlled `expanded` state, an accent stripe on the start edge (`accentBar`, by tone or
 * a CSS colour) to mark a source or a kind, and `disabled`, which strikes the title through in muted ink.
 */
export type AccentBarTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';

const props = withDefaults(defineProps<{
    /** Controlled expansion. Pair with `@update:expanded`. */
    expanded?: boolean;
    /** Strike-through, muted title. */
    disabled?: boolean;
    /** Accent stripe on the start edge, by tone. */
    accentBar?: AccentBarTone | null;
    /** A CSS colour for the stripe; overrides the tone. */
    accentBarColor?: string;
}>(), {
    expanded: false,
    disabled: false,
    accentBar: null,
    accentBarColor: ''
});

const emit = defineEmits<{
    (e: 'update:expanded', value: boolean): void;
    /** Fired whoever owns the expanded state. */
    (e: 'toggle', next: boolean): void;
}>();

const BAR: Record<AccentBarTone, string> = {
    neutral: 'var(--color-line-mark)',
    accent: 'var(--color-brand)',
    success: 'var(--color-success)',
    warn: 'var(--color-warning)',
    danger: 'var(--color-danger)'
};
const bar = computed(() => props.accentBarColor || (props.accentBar ? BAR[props.accentBar] : ''));

const details = ref<HTMLDetailsElement | null>(null);

/** The browser toggled the row: report it, then hold the row where the owner keeps it. */
function onToggle() {
    const element = details.value;
    if (!element || element.open === props.expanded) return;
    const next = element.open;
    emit('update:expanded', next);
    emit('toggle', next);
    nextTick(() => {
        if (details.value && details.value.open !== props.expanded) details.value.open = props.expanded;
    });
}

// The panel's parts mount when the row opens and stay until it has finished closing.
const mounted = ref(props.expanded);
watch(() => props.expanded, async (open) => {
    if (open) {
        mounted.value = true;
        return;
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const running = details.value?.getAnimations?.({ subtree: true }) ?? [];
    await Promise.allSettled(running.map((animation) => animation.finished));
    if (!props.expanded) mounted.value = false;
});

// The summary leaves room for the leading and trailing controls that stand over its row.
const leading = ref<HTMLElement | null>(null);
const trailing = ref<HTMLElement | null>(null);
const leadingSize = ref(0);
const trailingSize = ref(0);
let observer: ResizeObserver | null = null;
function measure() {
    leadingSize.value = leading.value?.offsetWidth ?? 0;
    trailingSize.value = trailing.value?.offsetWidth ?? 0;
}
onMounted(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(measure);
    for (const element of [leading.value, trailing.value]) if (element) observer.observe(element);
});
onBeforeUnmount(() => observer?.disconnect());

const style = computed(() => ({
    '--karyl-item-card-bar': bar.value || undefined,
    '--karyl-item-card-leading': `${leadingSize.value}px`,
    '--karyl-item-card-trailing': `${trailingSize.value}px`
}));
</script>

<template>
    <article
        :class="['card', 'card-flat', 'karyl-item-card', {
            'karyl-item-card-disabled': disabled,
            'karyl-item-card-bar': !!bar,
            'karyl-item-card-has-leading': !!$slots.leading,
            'karyl-item-card-has-trailing': !!$slots.trailing
        }]"
        :style="style"
    >
        <div class="accordion">
            <details ref="details" class="accordion-item" :open="expanded" @toggle="onToggle">
                <summary class="accordion-trigger karyl-item-card-trigger">
                    <span class="karyl-item-card-title"><slot name="title" /></span>
                    <span v-if="$slots.trailing" class="karyl-item-card-room" aria-hidden="true"></span>
                    <ChevronDownIcon class="icon accordion-chevron" aria-hidden="true" />
                </summary>
                <div class="accordion-content karyl-item-card-content">
                    <template v-if="mounted">
                        <slot />
                        <footer v-if="$slots.footer" class="card-footer">
                            <slot name="footer" />
                        </footer>
                    </template>
                </div>
            </details>
        </div>
        <div v-if="$slots.leading" ref="leading" class="karyl-item-card-leading">
            <slot name="leading" />
        </div>
        <div v-if="$slots.trailing" ref="trailing" class="karyl-item-card-trailing">
            <slot name="trailing" />
        </div>
    </article>
</template>

<style scoped>
/*
 * The card holds one accordion row: the row's own padding gives it its height, so the card keeps only its
 * inline padding.
 */
.karyl-item-card {
    --karyl-item-card-row: 3rem;
    padding-block: 0;
}

/* The stripe: a bar inside the start edge, clipped by the card's corners. */
.karyl-item-card-bar {
    overflow: clip;
}
.karyl-item-card-bar::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    width: 3px;
    background: var(--karyl-item-card-bar);
}

/* The summary starts after the leading controls; a gap of its own width stands in for the trailing ones. */
.karyl-item-card-has-leading .karyl-item-card-trigger {
    padding-inline-start: calc(var(--karyl-item-card-leading) + var(--spacing-sm));
}
.karyl-item-card-title {
    flex: 1 1 auto;
    min-width: 0;
}
.karyl-item-card-room {
    flex: none;
    width: var(--karyl-item-card-trailing);
}

/* The controls stand over the first line of the row, outside the summary. */
.karyl-item-card-leading,
.karyl-item-card-trailing {
    position: absolute;
    inset-block-start: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    height: var(--karyl-item-card-row);
}
.karyl-item-card-leading {
    inset-inline-start: var(--card-padding);
    color: var(--color-text-muted);
}
/* Before the chevron: the summary's gap and the chevron's 1rem. */
.karyl-item-card-trailing {
    inset-inline-end: calc(var(--card-padding) + 2rem);
}

/* The panel's parts stand apart; the actions reach the card's end, past the panel's text measure. */
.karyl-item-card-content {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
}
.karyl-item-card-content > .card-footer {
    margin-inline-end: -2rem;
}

.karyl-item-card-disabled .karyl-item-card-title {
    color: var(--color-text-disabled);
    text-decoration: line-through;
}
</style>
