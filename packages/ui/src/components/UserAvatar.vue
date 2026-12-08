<script setup lang="ts">
/**
 * UserAvatar — a person's picture on Master UI's `avatar`: the photo (`avatar-image`) over the initial
 * (`avatar-fallback`) in one cell, so a photo that fails to load leaves the initial and the box keeps its size.
 *
 * karyl's own part is Discord's animated avatars:
 * - `animate="never"` (default): always the still frame.
 * - `animate="hover"`: still, animated while the pointer is over it (Discord's DM list). Drive it from outside
 *   with `animated` to light up every avatar in a hovered row.
 * - `animate="always"`: always animated (an open profile card).
 * A still-only Discord URL is never asked for its animated variant.
 *
 * `size` is in pixels and sets `--avatar-size`; the initial scales with it.
 */
import { computed, ref, watch } from 'vue';
import { animatedAvatarUrl, isAnimatedAvatar } from '../lib/avatar';

const props = withDefaults(defineProps<{
    /** Avatar URL (Discord CDN, or anything else). Null/undefined → the initial. */
    src?: string | null;
    /** The person's name: the source of the initial, and the accessible name when `alt` is empty. */
    name?: string | null;
    /** Pixel size of the circle. Default 40. */
    size?: number;
    /** When to swap to the animated variant. */
    animate?: 'never' | 'hover' | 'always';
    /** Overrides the hover half of `animate: hover`. */
    animated?: boolean;
    /** Accessible name. Empty (default) makes the avatar decorative, for one shown beside the name. */
    alt?: string;
}>(), {
    src: null,
    name: null,
    size: 40,
    animate: 'never',
    animated: undefined,
    alt: ''
});

const localHover = ref(false);
const failed = ref(false);
const loaded = ref(false);

const effectiveSrc = computed<string | null>(() => {
    if (!props.src) return null;
    if (!isAnimatedAvatar(props.src)) return props.src;
    const shouldAnimate =
        props.animate === 'always' ||
        (props.animate === 'hover' && (props.animated ?? localHover.value));
    return shouldAnimate ? animatedAvatarUrl(props.src) : props.src;
});

// A new person resets the load state; the still / animated swap of one picture keeps it.
watch(() => props.src, () => {
    failed.value = false;
    loaded.value = false;
});

const initial = computed<string>(() => {
    const source = (props.name ?? props.alt ?? '').trim();
    if (!source) return '?';
    // The first grapheme, so a CJK or emoji name does not split a surrogate pair.
    return [...source][0]?.toUpperCase() ?? '?';
});

const showImage = computed(() => !!effectiveSrc.value && !failed.value);
</script>

<template>
    <span
        class="avatar"
        :style="{ '--avatar-size': `${size}px` }"
        :role="alt ? 'img' : undefined"
        :aria-label="alt || undefined"
        :aria-hidden="alt ? undefined : 'true'"
        @mouseenter="localHover = true"
        @mouseleave="localHover = false"
    >
        <img
            v-if="showImage"
            class="avatar-image"
            :src="effectiveSrc!"
            alt=""
            draggable="false"
            @load="loaded = true"
            @error="failed = true"
        />
        <span v-if="!showImage || !loaded" class="avatar-fallback">{{ initial }}</span>
    </span>
</template>
