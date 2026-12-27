<script setup lang="ts">
/**
 * UserCard — a profile card on Master UI's `card`: the banner as `card-media`, the avatar over its lower edge,
 * the name as `card-title` (with a `badge` as `card-action` for bots), the nickname and `@username` as `card-description`s.
 *
 * Pure presentation: the caller passes resolved values, no store / router / api.
 *
 * karyl's own parts: Discord's animated avatar and banner (both `always` by default, since the card is opened
 * on purpose; override with `avatarAnimate` / `bannerAnimate`), the accent colour standing in for a missing
 * banner (without either, the banner is `card-media`'s neutral chip tone), and a `loading` state drawn with `skeleton`s.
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
    /** Shows a `BOT` badge at the end of the name's line. */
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

const bannerSrc = computed(() => {
    if (props.loading || !props.bannerUrl) return null;
    const animated = props.bannerAnimate === 'always' && isAnimatedBanner(props.bannerUrl);
    return animated ? animatedAvatarUrl(props.bannerUrl) : props.bannerUrl;
});
const bannerColor = computed(() => (!props.loading && typeof props.accentColor === 'number'
    ? { backgroundColor: `#${props.accentColor.toString(16).padStart(6, '0')}` }
    : undefined));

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
        <img v-if="bannerSrc" class="card-media karyl-user-card-banner" :src="bannerSrc" alt="" draggable="false" />
        <div v-else :class="['card-media', 'karyl-user-card-banner', { skeleton: loading }]" :style="bannerColor"></div>

        <UserAvatar
            class="karyl-user-card-avatar"
            :src="avatarUrl"
            :name="name"
            :size="56"
            :animate="avatarAnimate"
        />

        <template v-if="loading">
            <div class="card-header" aria-hidden="true">
                <span class="card-title skeleton skeleton-text karyl-user-card-sk-name"></span>
                <span class="card-description skeleton skeleton-text karyl-user-card-sk-tag"></span>
            </div>
            <div class="card-body" aria-hidden="true">
                <span class="skeleton skeleton-text karyl-user-card-sk-facts"></span>
            </div>
        </template>

        <template v-else>
            <div v-if="error" class="alert alert-danger" role="alert">
                <div class="alert-body">
                    <p class="alert-description">{{ error }}</p>
                </div>
            </div>

            <header class="card-header">
                <h3 class="card-title">{{ name }}</h3>
                <span v-if="isBot" class="badge card-action">{{ botLabel }}</span>
                <p v-if="showNicknameLine" class="card-description">{{ nickname }}</p>
                <p v-if="username" class="card-description">
                    @{{ username }}<template v-if="discriminator">#{{ discriminator }}</template>
                </p>
            </header>

            <div v-if="$slots.facts || $slots.default" class="card-body karyl-user-card-body">
                <slot name="facts" />
                <template v-if="$slots.default">
                    <hr class="divider" />
                    <div><slot /></div>
                </template>
            </div>

            <footer v-if="$slots.actions" class="card-footer">
                <slot name="actions" />
            </footer>
        </template>
    </article>
</template>

<style scoped>
/* A column as wide as Master UI's panel, which is also what a popover's padding leaves inside it. */
.karyl-user-card {
    width: 20rem;
    max-width: 100%;
}
@media (max-width: 768px) {
    .karyl-user-card {
        width: 100%;
    }
}

/*
 * The banner: card-media in the shape of Discord's banner pictures (600 x 240). While loading it is a skeleton,
 * which sets a corner of its own: here card-media's, the card's less the inset.
 */
.karyl-user-card-banner {
    --skeleton-radius: calc(var(--card-radius) - var(--card-media-inset) / var(--corner-scale));
    aspect-ratio: 5 / 2;
}

/*
 * The avatar sits half over the banner's lower edge (past the card's 1rem gap), cut out by the ring an
 * avatar-group draws. It is backed by the card's surface: the avatar's own chip tone is translucent, and a picture
 * with transparent parts would show the banner through.
 */
.karyl-user-card-avatar {
    margin-block-start: calc(var(--avatar-size) / -2 - 1rem);
    background:
        linear-gradient(var(--color-surface-chip), var(--color-surface-chip)),
        var(--surface-color);
    box-shadow: 0 0 0 2px var(--avatar-ring, var(--surface-color));
}

.karyl-user-card-body {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sm);
}

.karyl-user-card-sk-name { width: 55%; }
.karyl-user-card-sk-tag { width: 35%; }
.karyl-user-card-sk-facts { width: 70%; }
</style>
