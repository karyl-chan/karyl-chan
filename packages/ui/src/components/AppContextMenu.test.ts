import { describe, it, expect, afterEach, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { phone } from '../test-phone';
import { isPopoverOpen } from '../lib/top-layer';
import AppContextMenu from './AppContextMenu.vue';

let wrapper: VueWrapper | null = null;
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

type Menu = InstanceType<typeof AppContextMenu>;

/** One menu for the rows of a list: two focusable rows, opened by the caller's own handlers. */
async function render(props: Record<string, unknown> = {}, onItem = vi.fn()) {
    const menu = ref<Menu | null>(null);
    const Host = defineComponent({
        setup: () => () => h('div', [
            h('ul', [
                h('li', { class: 'row', 'data-id': 'a', tabindex: 0, onContextmenu: (e: MouseEvent) => menu.value!.openAt(e) }, 'A'),
                h('li', { class: 'row', 'data-id': 'b', tabindex: 0, onContextmenu: (e: MouseEvent) => menu.value!.openAt(e) }, 'B')
            ]),
            h(AppContextMenu, { ref: menu, 'aria-label': 'Row actions', drawerTitle: 'Row', ...props }, {
                default: ({ item }: { item: HTMLElement | null }) => [
                    h('button', { class: 'menu-item', role: 'menuitem', onClick: () => onItem(item?.dataset.id) }, 'Rename'),
                    h('button', { class: 'menu-item', role: 'menuitem', disabled: true }, 'Archive')
                ]
            })
        ])
    });
    wrapper = mount(Host, { attachTo: document.body });
    await nextTick();
    await nextTick();
    return { menu, onItem };
}

function rightClick(element: Element, x: number, y: number) {
    element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
}

const menuEl = () => document.querySelector<HTMLElement>('.menu')!;

describe('AppContextMenu', () => {
    it('opens a Master UI context menu at the pointer, in place of the browser\'s', async () => {
        await render();
        const row = document.querySelector('.row')!;
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 48 });
        row.dispatchEvent(event);
        await nextTick();

        expect(event.defaultPrevented).toBe(true);
        const menu = menuEl();
        expect([...menu.classList]).toEqual(['menu', 'menu-context']);
        expect(menu.getAttribute('role')).toBe('menu');
        expect(menu.getAttribute('aria-label')).toBe('Row actions');
        expect(isPopoverOpen(menu)).toBe(true);
        expect(menu.style.getPropertyValue('--menu-x')).toBe('120px');
        expect(menu.style.getPropertyValue('--menu-y')).toBe('48px');
    });

    it('opens at the middle of the element for a keyboard event, or a contextmenu the keyboard raised', async () => {
        const { menu } = await render();
        const row = document.querySelector<HTMLElement>('.row')!;
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, width: 100, height: 30, right: 110, bottom: 50, x: 10, y: 20, toJSON: () => ({}) });

        menu.value!.openAt(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, cancelable: true }), row);
        await nextTick();
        expect(menuEl().style.getPropertyValue('--menu-x')).toBe('60px');
        expect(menuEl().style.getPropertyValue('--menu-y')).toBe('35px');

        menu.value!.close();
        rightClick(row, 0, 0);
        await nextTick();
        expect(isPopoverOpen(menuEl())).toBe(true);
        expect(menuEl().style.getPropertyValue('--menu-x')).toBe('60px');
    });

    it('moves an open menu to the new point', async () => {
        await render();
        const [a, b] = document.querySelectorAll('.row');
        rightClick(a!, 10, 10);
        rightClick(b!, 200, 90);
        await nextTick();
        expect(isPopoverOpen(menuEl())).toBe(true);
        expect(menuEl().style.getPropertyValue('--menu-x')).toBe('200px');
        expect(menuEl().style.getPropertyValue('--menu-y')).toBe('90px');
    });

    it('tells the items which element it opened for, and closes on one before its handler runs, focus back on the element', async () => {
        const { onItem } = await render();
        const b = document.querySelectorAll<HTMLElement>('.row')[1]!;
        rightClick(b, 30, 30);
        await nextTick();

        const item = menuEl().querySelector<HTMLElement>('.menu-item')!;
        item.focus();
        let openWhenRun: boolean | null = null;
        let focusWhenRun: Element | null = null;
        onItem.mockImplementation(() => {
            openWhenRun = isPopoverOpen(menuEl());
            focusWhenRun = document.activeElement;
        });
        item.click();
        await nextTick();

        expect(onItem).toHaveBeenCalledWith('b');
        expect(openWhenRun).toBe(false);
        expect(focusWhenRun).toBe(b);
        expect(document.activeElement).toBe(b);
    });

    it('emits open with the element and close', async () => {
        const opened: HTMLElement[] = [];
        const closed = vi.fn();
        await render({ onOpen: (el: HTMLElement) => opened.push(el), onClose: closed });
        const a = document.querySelector<HTMLElement>('.row')!;
        rightClick(a, 5, 5);
        await nextTick();
        expect(opened).toEqual([a]);

        menuEl().hidePopover();
        await nextTick();
        expect(closed).toHaveBeenCalledTimes(1);
    });

    it('closes on Escape and on Tab, and gives focus back to the element', async () => {
        await render();
        const a = document.querySelector<HTMLElement>('.row')!;
        for (const key of ['Escape', 'Tab']) {
            rightClick(a, 5, 5);
            await nextTick();
            const item = menuEl().querySelector<HTMLElement>('.menu-item')!;
            item.focus();
            const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
            item.dispatchEvent(event);
            await nextTick();
            expect(event.defaultPrevented).toBe(true);
            expect(isPopoverOpen(menuEl())).toBe(false);
            expect(document.activeElement).toBe(a);
        }
    });

    it('stays open for a disabled item, and with closeOnItemClick false', async () => {
        await render({ closeOnItemClick: false });
        rightClick(document.querySelector('.row')!, 5, 5);
        await nextTick();
        menuEl().querySelector<HTMLElement>('.menu-item')!.click();
        await nextTick();
        expect(isPopoverOpen(menuEl())).toBe(true);
    });

    it('waits for the secondary button\'s release when contextmenu comes while it is down', async () => {
        await render();
        const a = document.querySelector('.row')!;
        a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, pointerType: 'mouse' }));
        rightClick(a, 40, 40);
        await nextTick();
        expect(isPopoverOpen(menuEl())).toBe(false);

        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 2, pointerType: 'mouse' }));
        await nextTick();
        expect(isPopoverOpen(menuEl())).toBe(true);
        expect(menuEl().style.getPropertyValue('--menu-x')).toBe('40px');
    });

    it('with a target, opens on its context menu for the item that matches `on`, and leaves the rest to the browser', async () => {
        const list = document.createElement('ul');
        list.innerHTML = '<li class="row" data-id="a" tabindex="0">A</li><li class="note">—</li>';
        document.body.append(list);
        const opened: HTMLElement[] = [];
        wrapper = mount(AppContextMenu, {
            attachTo: document.body,
            props: { target: list, on: '.row', onOpen: (el: HTMLElement) => opened.push(el) },
            slots: { default: () => h('button', { class: 'menu-item', role: 'menuitem' }, 'Rename') }
        });
        await nextTick();
        await nextTick();

        const outside = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 3, clientY: 3 });
        list.querySelector('.note')!.dispatchEvent(outside);
        expect(outside.defaultPrevented).toBe(false);

        const row = list.querySelector<HTMLElement>('.row')!;
        const inside = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 70, clientY: 12 });
        row.dispatchEvent(inside);
        await nextTick();
        expect(inside.defaultPrevented).toBe(true);
        expect(isPopoverOpen(menuEl())).toBe(true);
        expect(menuEl().style.getPropertyValue('--menu-x')).toBe('70px');
        expect(opened).toEqual([row]);

        menuEl().hidePopover();
        await nextTick();
        row.focus();
        const key = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true });
        row.dispatchEvent(key);
        await nextTick();
        expect(key.defaultPrevented).toBe(true);
        expect(isPopoverOpen(menuEl())).toBe(true);
    });

    it('on a phone, opens the sheet after a long press\'s click, so the click does not land on its backdrop', async () => {
        phone();
        await render();
        const row = document.querySelector('.row')!;
        row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', isPrimary: true }));
        rightClick(row, 5, 5);
        await nextTick();
        await nextTick();
        const dialog = document.querySelector('dialog')!;
        expect(dialog.hasAttribute('open')).toBe(false);

        row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', isPrimary: true }));
        await nextTick();
        expect(dialog.hasAttribute('open')).toBe(false);

        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        row.dispatchEvent(click);
        await nextTick();
        await nextTick();
        expect(click.defaultPrevented).toBe(true);
        expect(dialog.hasAttribute('open')).toBe(true);
    });

    it('on a phone, opens the items in a sheet', async () => {
        phone();
        const { onItem } = await render();
        rightClick(document.querySelector('.row')!, 5, 5);
        await nextTick();
        await nextTick();

        const dialog = document.querySelector('dialog')!;
        expect(dialog.hasAttribute('open')).toBe(true);
        expect(dialog.textContent).toContain('Row');
        const sheet = dialog.querySelector('[role="menu"]')!;
        expect(sheet.querySelector('.menu-item')).not.toBeNull();
        // The popover is left empty: the items are in the sheet alone.
        expect(menuEl().querySelector('.menu-item')).toBeNull();

        sheet.querySelector<HTMLElement>('.menu-item')!.click();
        await nextTick();
        await nextTick();
        expect(onItem).toHaveBeenCalledWith('a');
        expect(dialog.hasAttribute('open')).toBe(false);
    });
});
