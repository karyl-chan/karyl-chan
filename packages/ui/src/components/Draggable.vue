<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'

/**
 * Draggable — lets a finger or a mouse move its content inside a boundary. Let go of past the boundary, it glides
 * back in with Master UI's motion, the one a sortable item moves with, or at once under reduced motion.
 */

interface Props {
    /** The boundary element; the parent by default. */
    bounds?: HTMLElement | null
    /** Room to keep from the boundary, in px. */
    boundaryPadding?: number
    /** How far the pointer travels, in px, before a press becomes a drag instead of a click. */
    dragThreshold?: number
    /** Turn dragging off. */
    disabled?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    bounds: null,
    boundaryPadding: 0,
    dragThreshold: 5,
    disabled: false,
})

const emit = defineEmits<{
    (e: 'dragStart'): void
    /** The drag was let go of; the glide back inside the boundary has not run yet. */
    (e: 'dragEnd'): void
    /** The position is final, after the glide back when there is one. */
    (e: 'positionSettled'): void
}>()

const rootRef = ref<HTMLElement | null>(null)
const dragX = ref(0)
const dragY = ref(0)
const isDragging = ref(false)
const isSnapping = ref(false)

let startPointerX = 0
let startPointerY = 0
let startDragX = 0
let startDragY = 0
let pointerId = -1
let hasStartedDrag = false

function resolveBoundsRect(): DOMRect | null {
    const boundsEl = props.bounds ?? rootRef.value?.parentElement
    return boundsEl ? boundsEl.getBoundingClientRect() : null
}

function onPointerDown(e: PointerEvent) {
    if (props.disabled || e.button !== 0 || !rootRef.value)
        return
    startPointerX = e.clientX
    startPointerY = e.clientY
    startDragX = dragX.value
    startDragY = dragY.value
    hasStartedDrag = false
    pointerId = e.pointerId
    isSnapping.value = false
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
    if (e.pointerId !== pointerId)
        return
    const dx = e.clientX - startPointerX
    const dy = e.clientY - startPointerY
    if (!hasStartedDrag) {
        if (Math.hypot(dx, dy) < props.dragThreshold)
            return
        hasStartedDrag = true
        isDragging.value = true
        emit('dragStart')
    }
    dragX.value = startDragX + dx
    dragY.value = startDragY + dy
}

function onPointerUp(e: PointerEvent) {
    if (e.pointerId !== pointerId)
        return
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    pointerId = -1

    if (!hasStartedDrag) {
        isDragging.value = false
        return
    }
    isDragging.value = false
    hasStartedDrag = false
    emit('dragEnd')

    // Swallow the click the release makes, so a dragged button does not act.
    const suppressClick = (clickE: Event) => {
        clickE.stopPropagation()
        clickE.preventDefault()
        window.removeEventListener('click', suppressClick, true)
    }
    window.addEventListener('click', suppressClick, true)
    // No click came: stop listening on the next tick.
    setTimeout(() => window.removeEventListener('click', suppressClick, true), 0)

    // Past the boundary: glide back in.
    const el = rootRef.value
    const boundsRect = resolveBoundsRect()
    if (!el || !boundsRect)
        return
    const elRect = el.getBoundingClientRect()
    const pad = props.boundaryPadding
    let adjustX = 0
    let adjustY = 0
    if (elRect.left < boundsRect.left + pad)
        adjustX = (boundsRect.left + pad) - elRect.left
    else if (elRect.right > boundsRect.right - pad)
        adjustX = (boundsRect.right - pad) - elRect.right
    if (elRect.top < boundsRect.top + pad)
        adjustY = (boundsRect.top + pad) - elRect.top
    else if (elRect.bottom > boundsRect.bottom - pad)
        adjustY = (boundsRect.bottom - pad) - elRect.bottom

    if (adjustX || adjustY) {
        isSnapping.value = true
        dragX.value += adjustX
        dragY.value += adjustY
        void nextTick(settleWithoutGlide)
    }
    else {
        emit('positionSettled')
    }
}

function settle() {
    isSnapping.value = false
    emit('positionSettled')
}

/** With no transition running (reduced motion, a hidden element) no `transitionend` will come: settle now. */
function settleWithoutGlide() {
    if (!isSnapping.value)
        return
    const gliding = rootRef.value?.getAnimations?.()
        .some((animation) => (animation as CSSTransition).transitionProperty === 'transform')
    if (!gliding)
        settle()
}

function onTransitionEnd(e: TransitionEvent) {
    // Only the root's own transform: a transition inside the content bubbles here too.
    if (e.target === rootRef.value && e.propertyName === 'transform')
        settle()
}

onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
})
</script>

<template>
    <div
         ref="rootRef"
         class="draggable"
         :class="{ 'is-dragging': isDragging, 'is-snapping': isSnapping }"
         :style="{ transform: `translate(${dragX}px, ${dragY}px)` }"
         @pointerdown="onPointerDown"
         @transitionend="onTransitionEnd">
        <slot />
    </div>
</template>

<style scoped>
.draggable {
    touch-action: none;
    cursor: grab;
}

.draggable.is-dragging {
    cursor: grabbing;
    user-select: none;
}

.draggable.is-snapping {
    transition: transform var(--duration-base) var(--easing-glide);
}

@media (prefers-reduced-motion: reduce) {
    .draggable.is-snapping {
        transition: none;
    }
}
</style>