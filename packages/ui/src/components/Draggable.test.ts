import { describe, it, expect, afterEach, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import Draggable from './Draggable.vue';

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});

const box = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height);

/** A 20px box in a 100px boundary; the box's rect is where the test says the drag has taken it. */
function render(dropped: DOMRect) {
    const bounds = document.createElement('div');
    bounds.getBoundingClientRect = () => box(0, 0, 100, 100);
    const w = mount(Draggable, { attachTo: document.body, props: { bounds } });
    wrappers.push(w);
    const el = w.element as HTMLElement;
    el.getBoundingClientRect = () => dropped;
    return { w, el };
}

function drag(el: HTMLElement, x: number, y: number) {
    const at = (type: string, clientX: number, clientY: number) =>
        new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX, clientY });
    el.dispatchEvent(at('pointerdown', 0, 0));
    window.dispatchEvent(at('pointermove', x, y));
    window.dispatchEvent(at('pointerup', x, y));
}

function transitionEnd(target: HTMLElement) {
    const event = Object.assign(new Event('transitionend', { bubbles: true }), { propertyName: 'transform' });
    target.dispatchEvent(event);
}

describe('Draggable', () => {
    it('settles at once when let go of inside the boundary', () => {
        const { w, el } = render(box(40, 40, 20, 20));
        drag(el, 40, 40);
        expect(w.emitted('dragStart')).toHaveLength(1);
        expect(w.emitted('dragEnd')).toHaveLength(1);
        expect(w.emitted('positionSettled')).toHaveLength(1);
        expect(el.classList.contains('is-snapping')).toBe(false);
    });

    it('settles when the glide back inside the boundary ends', async () => {
        const { w, el } = render(box(120, 40, 20, 20));
        el.getAnimations = vi.fn(() => [{ transitionProperty: 'transform' } as unknown as Animation]);
        drag(el, 120, 40);
        await nextTick();
        await nextTick();
        expect(el.style.transform).toBe('translate(80px, 40px)');
        expect(el.classList.contains('is-snapping')).toBe(true);
        expect(w.emitted('positionSettled')).toBeUndefined();

        transitionEnd(el);
        await nextTick();
        expect(w.emitted('positionSettled')).toHaveLength(1);
        expect(el.classList.contains('is-snapping')).toBe(false);
    });

    it('still settles, once, when nothing glides (reduced motion)', async () => {
        const { w, el } = render(box(120, 40, 20, 20));
        el.getAnimations = () => [];
        drag(el, 120, 40);
        await nextTick();
        await nextTick();
        expect(el.style.transform).toBe('translate(80px, 40px)');
        expect(w.emitted('positionSettled')).toHaveLength(1);
        expect(el.classList.contains('is-snapping')).toBe(false);
    });
});
