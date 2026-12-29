import { describe, it, expect, afterEach, vi } from 'vitest';
import { h, nextTick } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { phone } from '../test-phone';
import { isPopoverOpen } from '../lib/top-layer';
import AppMenu from './AppMenu.vue';
import UserItem from './UserItem.vue';

let wrapper: VueWrapper | null = null;
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

async function render(props: Record<string, unknown> = {}) {
    wrapper = mount(AppMenu, {
        attachTo: document.body,
        props,
        slots: {
            trigger: () => h('button', { class: 'trig' }, 'More'),
            default: () => h('button', { class: 'menu-item', role: 'menuitem' }, 'Rename')
        }
    });
    await nextTick();
    await wrapper.find('.trig').trigger('click');
    await nextTick();
}

describe('AppMenu', () => {
    it('opens a Master UI menu lined up with the trigger\'s end edge, and closes on an item', async () => {
        await render();
        const menu = document.querySelector<HTMLElement>('.menu')!;
        expect([...menu.classList]).toEqual(['menu', 'menu-end']);
        expect(isPopoverOpen(menu)).toBe(true);

        menu.querySelector<HTMLElement>('.menu-item')!.click();
        await nextTick();
        await nextTick();
        expect(isPopoverOpen(menu)).toBe(false);
    });

    it('centres with the anchoring property, since a menu has no modifier for it', async () => {
        await render({ placement: 'top' });
        const menu = document.querySelector<HTMLElement>('.menu')!;
        expect([...menu.classList]).toEqual(['menu', 'menu-top']);
        expect(menu.style.getPropertyValue('--anchored-inline')).toBe('span-all');
    });

    it('marks a button trigger with aria-haspopup="menu" and the open state, and anchors the menu to it', async () => {
        await render();
        const trig = wrapper!.find('.trig');
        expect(trig.attributes('aria-haspopup')).toBe('menu');
        expect(trig.attributes('aria-expanded')).toBe('true');
        const menu = document.querySelector<HTMLElement>('.menu')!;
        const anchorName = (trig.element as HTMLElement).style.getPropertyValue('anchor-name');
        expect(anchorName).toMatch(/^--karyl-anchor-/);
        expect(menu.style.getPropertyValue('position-anchor')).toBe(anchorName);

        await trig.trigger('click');
        await nextTick();
        expect(isPopoverOpen(menu)).toBe(false);
        expect(trig.attributes('aria-expanded')).toBe('false');
    });

    it('takes a UserItem trigger: the button is marked, anchored and keeps the attributes given to it', async () => {
        wrapper = mount(AppMenu, {
            attachTo: document.body,
            slots: {
                trigger: () => h(UserItem, { as: 'trigger', name: 'Alice', 'aria-label': 'Account' }),
                default: () => h('button', { class: 'menu-item', role: 'menuitem' }, 'Sign out')
            }
        });
        await nextTick();
        const button = wrapper.find('button.karyl-user-item-trigger');
        expect(button.attributes('aria-label')).toBe('Account');
        expect(button.attributes('aria-haspopup')).toBe('menu');
        expect(button.attributes('aria-expanded')).toBe('false');

        await button.trigger('click');
        await nextTick();
        const menu = document.querySelector<HTMLElement>('.menu')!;
        expect(isPopoverOpen(menu)).toBe(true);
        expect(button.attributes('aria-expanded')).toBe('true');
        const anchorName = (button.element as HTMLElement).style.getPropertyValue('anchor-name');
        expect(anchorName).toMatch(/^--karyl-anchor-/);
        expect(menu.style.getPropertyValue('position-anchor')).toBe(anchorName);
        // Nothing inside the button is marked in its place.
        expect(wrapper.find('.list-row').attributes('aria-haspopup')).toBeUndefined();
    });

    it('holds the items in a sheet on a phone', async () => {
        phone();
        await render({ drawerTitle: 'Actions' });
        expect(document.querySelector('.menu')).toBeNull();
        const list = document.querySelector('dialog.dialog-sheet .dialog-body [role="menu"]')!;
        expect(list.querySelector('.menu-item')?.textContent).toBe('Rename');
    });
});
