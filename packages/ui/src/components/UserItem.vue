<script setup lang="ts">
/**
 * UserItem — one user as a Master UI `list-row`: the avatar as `list-media`, the name as `list-title`, the
 * subtitle as `list-description`; the bot `badge` and the `#trailing` slot stand in `list-end`.
 *
 * The row brings its own `list` around it, so it can stand anywhere. Stacked interactive rows go in a
 * `list list-interactive` of the caller's, whose gap parts them. `interactive` makes it a button in
 * a `list-interactive` list (a rounded target that answers the pointer); `active` marks the current one
 * (`aria-current`), drawn as a raised sheet.
 *
 * `as="trigger"` makes the button itself the root, with nothing around it, for the `#trigger` slot of
 * AppMenu or AppPopover (an account menu opened from the current user): they mark and anchor the slot's first
 * element, and attributes given to UserItem land on it as well. The button carries `list list-interactive`, the row
 * inside it, so it reads as an interactive row. `interactive` and `active` do not apply to it.
 *
 *   <AppMenu>
 *     <template #trigger><UserItem as="trigger" :name="me.name" :avatar-url="me.avatar" aria-label="Account" /></template>
 *     …
 *   </AppMenu>
 *
 * karyl's own part: the avatar animates on hover by default (Discord's DM list); `avatarAnimate` overrides it.
 * The pointer anywhere on the row animates the avatar, not only over the picture.
 */
import { computed, ref } from 'vue';
import UserAvatar from './UserAvatar.vue';

const props = withDefaults(defineProps<{
    userId?: string;
    avatarUrl?: string | null;
    name: string;
    /** A second line (username, status, the last message). */
    subtitle?: string | null;
    /** Shows a `BOT` badge at the end of the row, before `#trailing`. */
    isBot?: boolean;
    /** Text of the bot badge. */
    botLabel?: string;
    /** Avatar pixel size. Default 40. */
    avatarSize?: number;
    avatarAnimate?: 'never' | 'hover' | 'always';
    /** The current row (the open conversation). */
    active?: boolean;
    /** Ignores clicks and dims the row. */
    disabled?: boolean;
    /** The row is a button. */
    interactive?: boolean;
    /**
     * `row` (default): a row in its own `list`. `trigger`: the root is the button, nothing around it, for the
     * `#trigger` slot of AppMenu or AppPopover.
     */
    as?: 'row' | 'trigger';
}>(), {
    userId: undefined,
    avatarUrl: null,
    subtitle: null,
    isBot: false,
    botLabel: 'BOT',
    avatarSize: 40,
    avatarAnimate: 'hover',
    active: false,
    disabled: false,
    interactive: false,
    as: 'row'
});

const emit = defineEmits<{
    /** The row's own click, for a modifier key or a middle click. */
    (e: 'click', event: MouseEvent): void;
}>();

defineSlots<{
    sub?: (props: Record<string, never>) => unknown;
    trailing?: (props: Record<string, never>) => unknown;
}>();

const hover = ref(false);
const trigger = computed(() => props.as === 'trigger');
/** The row: the button itself, a plain row, or the row inside the trigger's button (a span, as a button holds no div). */
const tag = computed(() => (trigger.value ? 'span' : props.interactive ? 'button' : 'div'));

function onClick(event: MouseEvent) {
    if (!props.disabled) emit('click', event);
}
</script>

<template>
    <component
        :is="trigger ? 'button' : 'div'"
        :class="['list', { 'list-interactive': trigger || interactive || active, 'karyl-user-item-trigger': trigger }]"
        :type="trigger ? 'button' : undefined"
        :disabled="trigger && disabled ? true : undefined"
        :data-user-id="trigger ? userId : undefined"
        @mouseenter="hover = true"
        @mouseleave="hover = false"
        @click="onClick"
    >
        <component
            :is="tag"
            class="list-row"
            :type="tag === 'button' ? 'button' : undefined"
            :disabled="tag === 'button' && disabled ? true : undefined"
            :aria-disabled="tag !== 'button' && disabled ? 'true' : undefined"
            :aria-current="active && !trigger ? 'true' : undefined"
            :data-user-id="trigger ? undefined : userId"
        >
            <UserAvatar
                class="list-media"
                :src="avatarUrl"
                :name="name"
                :size="avatarSize"
                :animate="avatarAnimate"
                :animated="avatarAnimate === 'hover' ? hover : undefined"
            />
            <span class="list-body">
                <span class="list-title">{{ name }}</span>
                <span v-if="$slots.sub || subtitle" class="list-description">
                    <slot name="sub">{{ subtitle }}</slot>
                </span>
            </span>
            <span v-if="isBot || $slots.trailing" class="list-end">
                <span v-if="isBot" class="badge badge-sm">{{ botLabel }}</span>
                <slot name="trailing" />
            </span>
        </component>
    </component>
</template>

<style scoped>
/*
 * The trigger: the button is the list and the row is inside it, so Master UI's interactive row draws it (its
 * pointer tone, press and corner). The button gives up its own face; the focus ring goes on the row, where the
 * row's corner is.
 */
.karyl-user-item-trigger {
    width: 100%;
    border: 0;
    background: transparent;
    font-family: inherit;
    font-feature-settings: inherit;
    text-align: start;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;

    &:focus-visible {
        outline: none;
    }

    &:focus-visible > .list-row {
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
    }

    &:disabled {
        cursor: not-allowed;
    }
}
</style>
