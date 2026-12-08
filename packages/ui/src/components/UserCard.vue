<script setup lang="ts">
/**
 * UserCard — a profile card on Master UI's `card`: the banner as `card-media`, the avatar over its lower edge,
 * the name as `card-title` (with a `badge` for bots), the nickname and `@username` as `card-description`s.
 *
 * Pure presentation: the caller passes resolved values, no store / router / api.
 *
 * karyl's own parts: Discord's animated avatar and banner (both `always` by default, since the card is opened
 * on purpose; override with `avatarAnimate` / `bannerAnimate`), the accent colour standing in for a missing
 * banner, and a `loading` state drawn with `skeleton`s.
 *
 * Slots:
 * - `#facts`: rows under the name (a `<dl>`, or anything), in the `card-body`.
 * - `#actions`: buttons, in the `card-footer`.
 * - `#default`: anything else, under a divider at the foot of the body.
 */
import { computed } from 'vue';
import { animatedAvatarUrl, isAnimatedBanner } from '../lib/avatar';
import UserAvatar from './UserAvatar.vue';

const props = withDefaults(defineProps<{
    name: string;
    /** A second display line, when the server nickname differs from the global name. */
    nickname?: string | null;
    /** `@username` (without the `@`). */
    username?: string | null;
    /** Discriminator (`#1234`), shown after the username. */
    discriminator?: string | null;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    /** Discord accent colour (24-bit integer), for a card without a banner. */
    accentColor?: number | null;
    /** Shows a `BOT` badge beside the name. */
    isBot?: boolean;
    /** Text of the bot badge. */
    botLabel?: string;
    avatarAnimate?: 'never' | 'hover' | 'always';
    bannerAnimate?: 'never' | 'hover' | 'always';
    /** Skeleton placeholders in place of the name and facts. */
    loading?: boolean;
    /** An inline error message. */
    error?: string | null;
}>(), {
    nickname: null,
    username: null,
    discriminator: null,
    avatarUrl: null,
    bannerUrl: null,
    accentColor: null,
    isBot: false,
    botLabel: 'BOT',
    avatarAnimate: 'always',
    bannerAnimate: 'always',
    loading: false,
    error: null
});

defineSlots<{
    facts?: (props: Record<string, never>) => unknown;
    actions?: (props: Record<string, never>) => unknown;
    default?: (props: Record<string, never>) => unknown;
}>();

const bannerStyle = computed(() => {
    if (props.loading) return undefined;
    if (props.bannerUrl) {
        const animated = props.bannerAnimate === 'always' && isAnimatedBanner(props.bannerUrl);
        const url = animated ? animatedAvatarUrl(props.bannerUrl) : props.bannerUrl;
        return { backgroundImage: `url(${JSON.stringify(url)})` };
    }
    if (typeof props.accentColor === 'number') {
        return { backgroundColor: `#${props.accentColor.toString(16).padStart(6, '0')}` };
    }
    return { backgroundColor: 'var(--color-brand)' };
});

const showNicknameLine = computed(
    () =>
        !!props.nickname &&
        !!props.username &&
        props.nickname !== props.username &&
        props.nickname !== props.name
);
</script>

<template>
    <article class="card karyl-user-card" :aria-busy="loading ? 'true' : undefined">
        <div :class="['card-media', 'karyl-user-card-banner', { skeleton: loading }]" :style="bannerStyle"></div>

        <UserAvatar
            class="karyl-user-card-avatar"
            :src="avatarUrl"
            :name="name"
            :size="72"
            :animate="avatarAnimate"
        />

        <template v-if="loading">
            <div class="card-header">
                <span class="skeleton skeleton-text karyl-user-card-sk-name"></span>
                <span class="skeleton skeleton-text karyl-user-card-sk-tag"></span>
            </div>
            <div class="card-body">
                <span class="skeleton skeleton-text karyl-user-card-sk-facts"></span>
            </div>
        </template>

        <template v-else>
            <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

            <header class="card-header">
                <h3 class="card-title karyl-user-card-title">
                    <span class="karyl-user-card-name">{{ name }}</span>
                    <span v-if="isBot" class="badge badge-sm badge-ink">{{ botLabel }}</span>
                </h3>
                <p v-if="showNicknameLine" class="card-description karyl-user-card-nickname">{{ nickname }}</p>
                <p v-if="username" class="card-description">
                    @{{ username }}<template v-if="discriminator">#{{ discriminator }}</template>
                </p>
            </header>

            <div v-if="$slots.facts || $slots.default" class="card-body karyl-user-card-body">
                <slot name="facts" />
                <div v-if="$slots.default" class="karyl-user-card-extra">
                    <slot />
                </div>
            </div>

            <footer v-if="$slots.actions" class="card-footer">
                <slot name="actions" />
            </footer>
        </template>
    </article>
</template>

<style scoped>
.karyl-user-card {
    width: 300px;
    max-width: 100%;
}
@media (max-width: 768px) {
    .karyl-user-card {
        width: 100%;
    }
}

/*
 * The banner: card-media at a 3 : 1 strip, the picture covering it. While loading it is a skeleton, whose band of
 * light needs its own size and position to travel.
 */
.karyl-user-card-banner {
    aspect-ratio: 3 / 1;
}
.karyl-user-card-banner:not(.skeleton) {
    background-position: center;
    background-size: cover;
}

/*
 * The avatar sits over the banner's lower edge, ringed in the card's surface and backed by it: the avatar's own
 * chip tone is translucent, and a picture with transparent parts would show the banner through.
 */
.karyl-user-card-avatar {
    margin-block-start: calc(-36px - 1rem);
    background:
        linear-gradient(var(--color-surface-chip), var(--color-surface-chip)),
        var(--surface-color, var(--color-surface-raised));
    box-shadow: 0 0 0 4px var(--surface-color, var(--color-surface-raised));
}

.karyl-user-card-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-2xs);
}
.karyl-user-card-name {
    overflow-wrap: anywhere;
}
.karyl-user-card-nickname {
    color: var(--color-text-body);
}

.karyl-user-card-body {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
}
.karyl-user-card-extra {
    padding-block-start: var(--spacing-sm);
    border-block-start: 1px solid var(--color-line-divider);
}

.karyl-user-card-sk-name { width: 55%; }
.karyl-user-card-sk-tag { width: 35%; }
.karyl-user-card-sk-facts { width: 70%; }
</style>
