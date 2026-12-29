import { describe, it, expect, afterEach, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppHoverCard from './AppHoverCard.vue';
import { isPopoverOpen } from '../lib/top-layer';

// jsdom has neither interest invokers nor the popover API; vitest.setup.ts stubs the popover API with a
// `data-popover-open` marker and toggle events. Without interest invokers, `fallback` is what shows the card.

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    vi.useRealTimers();
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).interestForElement;
});

function mountTracked(...args: Parameters<typeof mount>) {
    const w = mount(...args);
    wrappers.push(w);
    return w;
}

function card(): HTMLElement {
    const el = document.querySelector<HTMLElement>('[popover="hint"]');
    if (!el) throw new Error('hover card not found');
    return el;
}

function pointer(type: string, target: Element, init: { pointerType?: string; relatedTarget?: Element | null } = {}) {
    const event = new Event(type, { bubbles: type !== 'pointerenter' && type !== 'pointerleave' }) as Event & {
        pointerType: string;
        relatedTarget: Element | null;
    };
    Object.defineProperty(event, 'pointerType', { value: init.pointerType ?? 'mouse' });
    Object.defineProperty(event, 'relatedTarget', { value: init.relatedTarget ?? null });
    target.dispatchEvent(event);
}

function mountWithTrigger(props: Record<string, unknown> = {}) {
    return mountTracked(AppHoverCard, {
        attachTo: document.body,
        props,
        slots: {
            trigger: () => h('a', { class: 'trig', href: '#ticket-12' }, '#12'),
            default: () => h('p', 'preview of #12')
        }
    });
}

describe('AppHoverCard', () => {
    it('is a hint popover, and the first element of #trigger names it with interestfor', async () => {
        const w = mountWithTrigger();
        await nextTick();
        const el = card();
        expect(el.classList.contains('popover')).toBe(true);
        expect(el.textContent).toContain('preview of #12');
        expect(el.id).toMatch(/^karyl-hover-card-/);
        expect(w.find('.trig').attributes('interestfor')).toBe(el.id);
    });

    it('names the referenceEl with interestfor and records it as the trigger', async () => {
        const link = document.createElement('a');
        link.href = '#x';
        document.body.append(link);
        mountTracked(AppHoverCard, {
            attachTo: document.body,
            props: { referenceEl: link },
            slots: { default: ({ trigger }: { trigger: HTMLElement | null }) => h('p', trigger ? 'has trigger' : 'none') }
        });
        await nextTick();
        expect(link.getAttribute('interestfor')).toBe(card().id);

        link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        await nextTick();
        expect(card().textContent).toBe('has trigger');
    });

    it('delegates: every matching element under the root, also added later, names the shared card', async () => {
        const root = document.createElement('div');
        root.innerHTML = '<p><a class="chip" href="#1" data-n="1">#1</a> text <a class="chip" href="#2" data-n="2">#2</a></p>';
        document.body.append(root);
        const w = mountTracked(AppHoverCard, {
            attachTo: document.body,
            props: { delegateRoot: root, delegateSelector: '.chip' },
            slots: {
                default: ({ trigger }: { trigger: HTMLElement | null }) => h('p', `preview ${trigger?.dataset.n ?? '-'}`)
            }
        });
        await nextTick();
        const id = card().id;
        const [chip1, chip2] = [...root.querySelectorAll<HTMLElement>('.chip')] as [HTMLElement, HTMLElement];
        expect([chip1, chip2].map((c) => c.getAttribute('interestfor'))).toEqual([id, id]);
        // No trigger slot is rendered in delegate mode.
        expect(w.find('.karyl-hover-card-trigger').exists()).toBe(false);

        // The content follows whichever chip the pointer or focus is on.
        pointer('pointerover', chip2);
        await nextTick();
        expect(card().textContent).toBe('preview 2');
        chip1.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        await nextTick();
        expect(card().textContent).toBe('preview 1');

        // v-html content replaced: new chips are named too.
        root.innerHTML = '<a class="chip" href="#3" data-n="3">#3</a>';
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(root.querySelector('.chip')!.getAttribute('interestfor')).toBe(id);
    });

    it('takes the trigger from the interest event and anchors the card to it', async () => {
        const root = document.createElement('div');
        root.innerHTML = '<a class="chip" href="#1" data-n="1">#1</a>';
        document.body.append(root);
        mountTracked(AppHoverCard, {
            attachTo: document.body,
            props: { delegateRoot: root, delegateSelector: '.chip' },
            slots: { default: ({ trigger }: { trigger: HTMLElement | null }) => h('p', `preview ${trigger?.dataset.n ?? '-'}`) }
        });
        await nextTick();
        const chip = root.querySelector<HTMLElement>('.chip')!;
        const interest = Object.assign(new Event('interest'), { source: chip });
        card().dispatchEvent(interest);
        await nextTick();
        expect(card().textContent).toBe('preview 1');
        const anchorName = chip.style.getPropertyValue('anchor-name');
        expect(anchorName).toMatch(/^--karyl-anchor-/);
        expect(card().style.getPropertyValue('position-anchor')).toBe(anchorName);
    });

    it('removes the interestfor it added on unmount', async () => {
        const root = document.createElement('div');
        root.innerHTML = '<a class="chip" href="#1">#1</a>';
        document.body.append(root);
        const w = mountTracked(AppHoverCard, {
            attachTo: document.body,
            props: { delegateRoot: root, delegateSelector: '.chip' }
        });
        await nextTick();
        expect(root.querySelector('.chip')!.hasAttribute('interestfor')).toBe(true);
        w.unmount();
        wrappers.splice(0);
        expect(root.querySelector('.chip')!.hasAttribute('interestfor')).toBe(false);
    });

    describe('fallback (no interest invokers)', () => {
        it('without fallback, hover shows nothing: the browser alone decides', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger();
            await nextTick();
            pointer('pointerover', w.find('.trig').element);
            vi.advanceTimersByTime(2000);
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('shows after openDelay on mouse hover and hides after closeDelay once the pointer leaves', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger({ fallback: true, openDelay: 300, closeDelay: 200 });
            await nextTick();
            const trig = w.find('.trig').element;

            pointer('pointerover', trig);
            vi.advanceTimersByTime(299);
            expect(isPopoverOpen(card())).toBe(false);
            vi.advanceTimersByTime(1);
            expect(isPopoverOpen(card())).toBe(true);
            expect(w.emitted('show')?.[0]).toEqual([trig]);
            // Anchored to its trigger.
            expect(card().style.getPropertyValue('position-anchor'))
                .toBe((trig as HTMLElement).style.getPropertyValue('anchor-name'));

            pointer('pointerout', trig, { relatedTarget: document.body });
            vi.advanceTimersByTime(199);
            expect(isPopoverOpen(card())).toBe(true);
            vi.advanceTimersByTime(1);
            expect(isPopoverOpen(card())).toBe(false);
            expect(w.emitted('hide')).toHaveLength(1);
        });

        it('stays open while the pointer moves from the trigger onto the card', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger({ fallback: true });
            await nextTick();
            const trig = w.find('.trig').element;
            pointer('pointerover', trig);
            vi.advanceTimersByTime(500);
            expect(isPopoverOpen(card())).toBe(true);

            pointer('pointerout', trig, { relatedTarget: card() });
            pointer('pointerenter', card());
            vi.advanceTimersByTime(1000);
            expect(isPopoverOpen(card())).toBe(true);

            pointer('pointerleave', card(), { relatedTarget: document.body });
            vi.advanceTimersByTime(250);
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('a hover that leaves before openDelay shows nothing', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger({ fallback: true });
            await nextTick();
            const trig = w.find('.trig').element;
            pointer('pointerover', trig);
            vi.advanceTimersByTime(200);
            pointer('pointerout', trig, { relatedTarget: document.body });
            vi.advanceTimersByTime(2000);
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('ignores touch, so a tap only follows the link', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger({ fallback: true });
            await nextTick();
            pointer('pointerover', w.find('.trig').element, { pointerType: 'touch' });
            vi.advanceTimersByTime(2000);
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('shows on focus, hides on blur and on Escape', async () => {
            vi.useFakeTimers();
            const w = mountWithTrigger({ fallback: true });
            await nextTick();
            const trig = w.find('.trig').element;

            trig.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
            vi.advanceTimersByTime(500);
            expect(isPopoverOpen(card())).toBe(true);
            trig.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
            vi.advanceTimersByTime(250);
            expect(isPopoverOpen(card())).toBe(false);

            trig.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
            vi.advanceTimersByTime(500);
            expect(isPopoverOpen(card())).toBe(true);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('moves the shared card between delegated triggers', async () => {
            vi.useFakeTimers();
            const root = document.createElement('div');
            root.innerHTML = '<a class="chip" href="#1" data-n="1">#1</a><a class="chip" href="#2" data-n="2">#2</a>';
            document.body.append(root);
            mountTracked(AppHoverCard, {
                attachTo: document.body,
                props: { delegateRoot: root, delegateSelector: '.chip', fallback: true },
                slots: { default: ({ trigger }: { trigger: HTMLElement | null }) => h('p', `preview ${trigger?.dataset.n ?? '-'}`) }
            });
            await nextTick();
            const [first, second] = [...root.querySelectorAll<HTMLElement>('.chip')] as [HTMLElement, HTMLElement];

            pointer('pointerover', first);
            vi.advanceTimersByTime(500);
            await nextTick();
            expect(isPopoverOpen(card())).toBe(true);
            expect(card().textContent).toBe('preview 1');

            pointer('pointerout', first, { relatedTarget: second });
            pointer('pointerover', second);
            vi.advanceTimersByTime(500);
            await nextTick();
            expect(isPopoverOpen(card())).toBe(true);
            expect(card().textContent).toBe('preview 2');
            expect(card().style.getPropertyValue('position-anchor')).toBe(second.style.getPropertyValue('anchor-name'));

            // Plain text between chips is not a trigger.
            pointer('pointerover', root);
            vi.advanceTimersByTime(2000);
            expect(card().textContent).toBe('preview 2');
        });

        it('stays out of the way where the browser has interest invokers', async () => {
            vi.useFakeTimers();
            (HTMLElement.prototype as unknown as Record<string, unknown>).interestForElement = null;
            const w = mountWithTrigger({ fallback: true });
            await nextTick();
            pointer('pointerover', w.find('.trig').element);
            vi.advanceTimersByTime(2000);
            expect(isPopoverOpen(card())).toBe(false);
        });

        it('never takes over the trigger: a click on it is not prevented', async () => {
            vi.useFakeTimers();
            const clicked = ref(0);
            const Host = defineComponent({
                setup: () => () => h(AppHoverCard, { fallback: true }, {
                    trigger: () => h('button', { class: 'trig', type: 'button', onClick: () => { clicked.value++; } }, 'Go'),
                    default: () => h('p', 'preview')
                })
            });
            const w = mountTracked(Host, { attachTo: document.body });
            await nextTick();
            const trig = w.find('.trig').element;
            pointer('pointerover', trig);
            vi.advanceTimersByTime(500);
            const event = new MouseEvent('click', { bubbles: true, cancelable: true });
            trig.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);
            expect(clicked.value).toBe(1);
        });
    });
});
