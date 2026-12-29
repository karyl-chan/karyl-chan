import { describe, it, expect, afterEach } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppPopover from './AppPopover.vue';
import UserItem from './UserItem.vue';
import { createVirtualElement } from '../lib/anchor';
import { isPopoverOpen } from '../lib/top-layer';

// jsdom has no popover API; vitest.setup.ts stubs it with a `data-popover-open` marker and toggle events.

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});

function mountTracked(...args: Parameters<typeof mount>) {
    const w = mount(...args);
    wrappers.push(w);
    return w;
}

function lastOpen(w: VueWrapper): unknown {
    const calls = w.emitted('update:open') ?? [];
    return calls[calls.length - 1];
}

function popover(text: string): HTMLElement {
    const el = Array.from(document.querySelectorAll<HTMLElement>('.popover'))
        .find((c) => c.textContent?.includes(text));
    if (!el) throw new Error(`popover "${text}" not found`);
    return el;
}

describe('AppPopover', () => {
    it('opens on trigger click when v-model:open is not bound (uncontrolled)', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            slots: {
                trigger: () => h('button', { class: 'trig' }, 'Open'),
                default: () => h('p', 'uncontrolled body')
            }
        });
        await nextTick();
        const el = popover('uncontrolled body');
        expect(el.getAttribute('popover')).toBe('auto');
        expect(isPopoverOpen(el)).toBe(false);

        await w.find('.trig').trigger('click');
        await nextTick();
        expect(isPopoverOpen(el)).toBe(true);
        expect(w.emitted('update:open')?.[0]).toEqual([true]);
        // Anchored to the trigger.
        const anchorName = (w.find('.trig').element as HTMLElement).style.getPropertyValue('anchor-name');
        expect(anchorName).toMatch(/^--karyl-anchor-/);
        expect(el.style.getPropertyValue('position-anchor')).toBe(anchorName);
    });

    it('marks the trigger with aria-haspopup and the open state in aria-expanded', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            slots: {
                trigger: () => h('button', { class: 'trig' }, 'Open'),
                default: () => h('p', 'aria body')
            }
        });
        await nextTick();
        const trig = w.find('.trig');
        expect(trig.attributes('aria-haspopup')).toBe('dialog');
        expect(trig.attributes('aria-expanded')).toBe('false');

        await trig.trigger('click');
        await nextTick();
        expect(trig.attributes('aria-expanded')).toBe('true');
    });

    it('takes a UserItem trigger: the button is marked, anchored and keeps the attributes given to it', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            slots: {
                trigger: () => h(UserItem, { as: 'trigger', name: 'Alice', 'aria-label': 'Account' }),
                default: () => h('p', 'profile body')
            }
        });
        await nextTick();
        const button = w.find('button.karyl-user-item-trigger');
        expect(button.attributes('aria-label')).toBe('Account');
        expect(button.attributes('aria-haspopup')).toBe('dialog');
        expect(button.attributes('aria-expanded')).toBe('false');

        await button.trigger('click');
        await nextTick();
        const el = popover('profile body');
        expect(isPopoverOpen(el)).toBe(true);
        expect(button.attributes('aria-expanded')).toBe('true');
        const anchorName = (button.element as HTMLElement).style.getPropertyValue('anchor-name');
        expect(anchorName).toMatch(/^--karyl-anchor-/);
        expect(el.style.getPropertyValue('position-anchor')).toBe(anchorName);
    });

    it('keeps an aria-haspopup the trigger brings', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            slots: {
                trigger: () => h('button', { class: 'trig', 'aria-haspopup': 'listbox' }, 'Open'),
                default: () => h('p', 'own popup')
            }
        });
        await nextTick();
        expect(w.find('.trig').attributes('aria-haspopup')).toBe('listbox');
    });

    it('honours a bound v-model:open (controlled)', async () => {
        const Host = defineComponent({
            setup() {
                const open = ref(false);
                return () => h(AppPopover, {
                    open: open.value,
                    'onUpdate:open': (v: boolean) => { open.value = v; }
                }, {
                    trigger: () => h('button', { class: 'trig' }, 'Open'),
                    default: () => h('p', 'controlled body')
                });
            }
        });
        const w = mountTracked(Host, { attachTo: document.body });
        await nextTick();
        expect(isPopoverOpen(popover('controlled body'))).toBe(false);
        await w.find('.trig').trigger('click');
        await nextTick();
        expect(isPopoverOpen(popover('controlled body'))).toBe(true);
    });

    it('reports a close by the browser (light dismiss) back to the owner', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            props: { open: true },
            slots: {
                trigger: () => h('button', { class: 'trig' }, 'Open'),
                default: () => h('p', 'dismiss body')
            }
        });
        await nextTick();
        await nextTick();
        const el = popover('dismiss body');
        expect(isPopoverOpen(el)).toBe(true);
        el.hidePopover();
        expect(lastOpen(w)).toEqual([false]);
    });

    it('a press on the trigger of an open popover leaves it closed', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            slots: {
                trigger: () => h('button', { class: 'trig' }, 'Open'),
                default: () => h('p', 'press body')
            }
        });
        await nextTick();
        const trig = w.find('.trig');
        await trig.trigger('click');
        await nextTick();
        const el = popover('press body');
        expect(isPopoverOpen(el)).toBe(true);

        // The browser light-dismisses on pointerdown, before the click lands.
        await trig.trigger('pointerdown');
        el.hidePopover();
        await trig.trigger('click');
        await nextTick();
        expect(isPopoverOpen(el)).toBe(false);
    });

    it('closeOnClickOutside=false makes a manual popover that still closes on Escape', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            props: { open: true, closeOnClickOutside: false },
            slots: { default: () => h('p', 'manual body') }
        });
        await nextTick();
        await nextTick();
        const el = popover('manual body');
        expect(el.getAttribute('popover')).toBe('manual');
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(lastOpen(w)).toEqual([false]);
    });

    it('closeOnContentClick closes after a click inside', async () => {
        const w = mountTracked(AppPopover, {
            attachTo: document.body,
            props: { open: true, closeOnContentClick: true },
            slots: { default: () => h('button', { class: 'choice' }, 'choice body') }
        });
        await nextTick();
        (popover('choice body').querySelector('.choice') as HTMLElement).click();
        expect(lastOpen(w)).toEqual([false]);
    });

    it.each([
        ['bottom-start', []],
        ['top-end', ['popover-top', 'popover-end']],
        ['bottom', ['popover-center']],
        ['right-start', ['popover-inline-end']],
        ['right-end', ['popover-inline-end', 'popover-end']],
        ['left', ['popover-inline-start', 'popover-center']]
    ] as const)('places %s with Master UI\'s modifiers alone', async (placement, modifiers) => {
        mountTracked(AppPopover, {
            attachTo: document.body,
            props: { open: true, placement },
            slots: {
                trigger: () => h('button', 'Open'),
                default: () => h('p', 'placed body')
            }
        });
        await nextTick();
        await nextTick();
        const el = popover('placed body');
        expect([...el.classList]).toEqual(['popover', ...modifiers]);
        for (const property of ['--anchored-block', '--anchored-inline', 'margin']) expect(el.style.getPropertyValue(property)).toBe('');
    });

    it('pins the popover at a VirtualElement point, without a trigger wrapper', async () => {
        const Host = defineComponent({
            setup() {
                const open = ref(true);
                const anchor = ref(createVirtualElement(40, 60));
                return { open, anchor };
            },
            render() {
                return h(AppPopover, {
                    referenceEl: this.anchor,
                    open: this.open,
                    'onUpdate:open': (v: boolean) => { this.open = v; }
                }, { default: () => h('p', 'virtual body') });
            }
        });
        const w = mountTracked(Host, { attachTo: document.body });
        await nextTick();
        await nextTick();
        const el = popover('virtual body');
        expect(isPopoverOpen(el)).toBe(true);
        expect(document.querySelector('.karyl-popover-trigger')).toBeNull();
        expect(el.style.getPropertyValue('inset')).toContain('60px');

        // Swapping the anchor while open re-places it.
        (w.vm as unknown as { anchor: unknown }).anchor = createVirtualElement(10, 20);
        await nextTick();
        await nextTick();
        expect(el.style.getPropertyValue('inset')).toContain('20px');
    });
});
