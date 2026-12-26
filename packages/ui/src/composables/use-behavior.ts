import { shallowRef, toValue, watchEffect, type MaybeRefOrGetter, type ShallowRef } from 'vue';

/** A Master UI behavior: attaches to a root element and returns what detaches it. */
export type Behavior<E extends Element, H extends () => void> = (root: E) => H;

/**
 * Attach a Master UI behavior (from `@karyl-chan/ui/behaviors`) to an element of a component, and detach it when
 * the element goes or the component unmounts:
 *
 *   const board = ref<HTMLElement | null>(null);
 *   const handle = useBehavior(board, kanban);
 *
 * Returns the attached handle while there is one, null otherwise. A behavior whose pattern holds a value has it on
 * the handle (`handle.value?.value` for a combobox's choice). The behavior attaches after the element renders,
 * and again on a new element.
 */
export function useBehavior<E extends Element, H extends () => void>(
    target: MaybeRefOrGetter<E | null | undefined>,
    behavior: Behavior<E, H>
): ShallowRef<H | null> {
    // Typed by hand: shallowRef's overloads unwrap a function type parameter into a union.
    const handle = shallowRef(null) as ShallowRef<H | null>;
    watchEffect((onCleanup) => {
        const element = toValue(target);
        if (!element) return;
        const attached = behavior(element);
        handle.value = attached;
        onCleanup(() => {
            attached();
            if (handle.value === attached) handle.value = null;
        });
    }, { flush: 'post' });
    return handle;
}
