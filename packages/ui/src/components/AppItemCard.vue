<script setup lang="ts">
import { computed } from 'vue';
import ChevronRightIcon from '@master/icons-vue/native/16/soft/chevron-right';

/**
 * AppItemCard — a list-item card that expands, on Master UI's `card` (`card-flat`, for cards in a list).
 *
 * The card's header row holds:
 *   - `#leading`  (a drag handle, a lock icon; no click semantics)
 *   - the expand button: a chevron and the `#title` slot, which toggles `expanded`
 *   - `#trailing` (badges, a switch, a menu), as the header's `card-action`
 * Expanded, the default slot is the `card-body` and `#footer` the `card-footer`.
 *
 * karyl's own parts: an optional accent stripe on the start edge (`accentBar`, by tone or a CSS colour) to
 * mark a source or a kind, and `disabled`, which strikes the title through in muted ink.
 *
 * Domain decisions (which badge, whether there is a switch) stay with the caller.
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

function toggle(): void {
    const next = !props.expanded;
    emit('update:expanded', next);
    emit('toggle', next);
}
</script>

<template>
    <article
        :class="['card', 'card-flat', 'karyl-item-card', { 'karyl-item-card-disabled': disabled, 'karyl-item-card-bar': !!bar }]"
        :style="bar ? { '--karyl-item-card-bar': bar } : undefined"
    >
        <header class="card-header karyl-item-card-head">
            <div v-if="$slots.leading" class="karyl-item-card-leading">
                <slot name="leading" />
            </div>
            <button
                type="button"
                class="karyl-item-card-toggle"
                :aria-expanded="expanded"
                @click="toggle"
            >
                <ChevronRightIcon class="icon karyl-item-card-chevron" aria-hidden="true" />
                <span class="card-title">
                    <slot name="title" />
                </span>
            </button>
            <div v-if="$slots.trailing" class="card-action karyl-item-card-trailing">
                <slot name="trailing" />
            </div>
        </header>
        <div v-if="expanded" class="card-body">
            <slot />
        </div>
        <footer v-if="expanded && $slots.footer" class="card-footer">
            <slot name="footer" />
        </footer>
    </article>
</template>

<style scoped>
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

/* One row: leading, the expand button taking the room, then the trailing controls. */
.karyl-item-card-head {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
}
.karyl-item-card-leading,
.karyl-item-card-trailing {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--spacing-xs);
}
.karyl-item-card-trailing {
    margin-inline-start: auto;
}

/* The expand button is the title row: no chrome of its own, the card's title type. */
.karyl-item-card-toggle {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: var(--spacing-2xs);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
}
.karyl-item-card-toggle:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
    border-radius: var(--radius-chip);
}
.karyl-item-card-toggle .card-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.karyl-item-card-chevron {
    flex-shrink: 0;
    color: var(--color-text-muted);
    transition: rotate var(--duration-quick) var(--easing-glide);
}
.karyl-item-card-toggle[aria-expanded='true'] .karyl-item-card-chevron {
    rotate: 90deg;
}
.karyl-item-card-toggle:dir(rtl) .karyl-item-card-chevron {
    scale: -1 1;
}

.karyl-item-card-disabled .card-title {
    color: var(--color-text-disabled);
    text-decoration: line-through;
}
</style>
