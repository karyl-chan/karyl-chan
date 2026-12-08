import { describe, it, expect, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useBehavior } from './use-behavior';

describe('useBehavior', () => {
    it('attaches to the element once it renders, and detaches on unmount', async () => {
        const detach = Object.assign(vi.fn(), { value: 'x' });
        const behavior = vi.fn((_root: HTMLElement) => detach);
        let handle: ReturnType<typeof useBehavior<HTMLElement, typeof detach>> | null = null;
        const C = defineComponent({
            setup() {
                const el = ref<HTMLElement | null>(null);
                handle = useBehavior(el, behavior);
                return () => h('div', { ref: el, class: 'kanban' });
            }
        });
        const w = mount(C);
        await nextTick();
        expect(behavior).toHaveBeenCalledTimes(1);
        expect(behavior.mock.calls[0]![0].classList.contains('kanban')).toBe(true);
        expect(handle!.value?.value).toBe('x');

        w.unmount();
        expect(detach).toHaveBeenCalledTimes(1);
        expect(handle!.value).toBeNull();
    });

    it('moves to a new element, detaching from the old', async () => {
        const detaches: ReturnType<typeof vi.fn>[] = [];
        const behavior = vi.fn(() => {
            const d = vi.fn();
            detaches.push(d);
            return d;
        });
        const show = ref<'a' | 'b'>('a');
        const C = defineComponent({
            setup() {
                const el = ref<HTMLElement | null>(null);
                useBehavior(el, behavior);
                return () => h(show.value === 'a' ? 'div' : 'section', { ref: el, key: show.value });
            }
        });
        mount(C);
        await nextTick();
        show.value = 'b';
        await nextTick();
        await nextTick();
        expect(behavior).toHaveBeenCalledTimes(2);
        expect(detaches[0]).toHaveBeenCalledTimes(1);
        expect(detaches[1]).not.toHaveBeenCalled();
    });
});
