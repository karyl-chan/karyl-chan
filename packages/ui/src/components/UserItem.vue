<script setup lang="ts">
/**
 * UserItem — one user as a Master UI `list-row`: the avatar as `list-media`, the name as `list-title` (with a
 * `badge` for bots), the subtitle as `list-description`, the `#trailing` slot as `list-end`.
 *
 * The row brings its own `list` around it, so rows can be stacked anywhere. `interactive` makes it a button in
 * a `list-interactive` list (a rounded target that answers the pointer); `active` marks the current one
 * (`aria-current`), drawn as a raised sheet.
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
    /** Shows a `BOT` badge beside the name. */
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
    interactive: false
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
const tag = computed(() => (props.interactive ? 'button' : 'div'));

function onClick(event: MouseEvent) {
    if (!props.disabled) emit('click', event);
}
</script>

<template>
    <div :class="['list', 'karyl-user-item', { 'list-interactive': interactive || active }]">
        <component
            :is="tag"
            class="list-row"
            :type="interactive ? 'button' : undefined"
            :disabled="interactive && disabled ? true : undefined"
            :aria-disabled="!interactive && disabled ? 'true' : undefined"
            :aria-current="active ? 'true' : undefined"
            :data-user-id="userId"
            @mouseenter="hover = true"
            @mouseleave="hover = false"
            @click="onClick"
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
                <span class="list-title karyl-user-item-title">
                    <span class="karyl-user-item-name">{{ name }}</span>
                    <span v-if="isBot" class="badge badge-sm badge-ink">{{ botLabel }}</span>
                </span>
                <span v-if="$slots.sub || subtitle" class="list-description">
                    <slot name="sub">{{ subtitle }}</slot>
                </span>
            </span>
            <span v-if="$slots.trailing" class="list-end karyl-user-item-end">
                <slot name="trailing" />
            </span>
        </component>
    </div>
</template>

<style scoped>
.karyl-user-item .list-row {
    width: 100%;
}
.karyl-user-item:not(.list-interactive) .list-row {
    cursor: default;
}

/* The name ends in an ellipsis; the badge beside it stays whole. */
.karyl-user-item-title {
    display: flex;
    align-items: center;
    gap: var(--spacing-2xs);
}
.karyl-user-item-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.karyl-user-item-title .badge {
    flex: none;
}

.karyl-user-item-end {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
}
</style>
