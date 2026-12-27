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
    <div :class="['list', { 'list-interactive': interactive || active }]">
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
    </div>
</template>
