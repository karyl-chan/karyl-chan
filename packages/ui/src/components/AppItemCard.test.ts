import { describe, it, expect, afterEach } from 'vitest';
import { h, nextTick } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import AppItemCard from './AppItemCard.vue';

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});

function render(props: Record<string, unknown> = {}) {
    const w = mount(AppItemCard, {
        attachTo: document.body,
        props,
        slots: {
            title: () => 'Rule one',
            trailing: () => h('button', { class: 'pg-switch', type: 'button' }, 'on'),
            default: () => h('p', { class: 'pg-body' }, 'Body'),
            footer: () => h('button', { type: 'button' }, 'Save')
        }
    });
    wrappers.push(w);
    return w;
}

/** The browser toggles a `<details>` and then fires `toggle`; jsdom does only the first half on its own. */
async function toggle(details: HTMLDetailsElement) {
    details.open = !details.open;
    details.dispatchEvent(new Event('toggle'));
    await nextTick();
}

describe('AppItemCard', () => {
    it('is a Master UI accordion row in a flat card', () => {
        const w = render();
        expect(w.classes()).toEqual(expect.arrayContaining(['card', 'card-flat']));
        const details = w.find('details.accordion-item');
        expect(details.exists()).toBe(true);
        expect(details.find('summary.accordion-trigger').text()).toContain('Rule one');
        expect(details.find('.accordion-chevron').exists()).toBe(true);
    });

    it('keeps trailing controls out of the summary', () => {
        const w = render();
        expect(w.find('summary').find('.pg-switch').exists()).toBe(false);
        expect(w.find('.karyl-item-card-trailing .pg-switch').exists()).toBe(true);
    });

    it('reports a toggle and holds the row where the owner keeps it', async () => {
        const w = render();
        const details = w.find<HTMLDetailsElement>('details').element;
        await toggle(details);
        expect(w.emitted('update:expanded')?.[0]).toEqual([true]);
        expect(w.emitted('toggle')?.[0]).toEqual([true]);
        await nextTick();
        expect(details.open).toBe(false);
    });

    it('mounts the body and footer only while expanded', async () => {
        const w = render();
        expect(w.find('.pg-body').exists()).toBe(false);
        await w.setProps({ expanded: true });
        expect(w.find<HTMLDetailsElement>('details').element.open).toBe(true);
        expect(w.find('.pg-body').exists()).toBe(true);
        expect(w.find('.card-footer').text()).toBe('Save');

        await w.setProps({ expanded: false });
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
        await flushPromises();
        expect(w.find('.pg-body').exists()).toBe(false);
    });

    it('draws the accent bar from a tone or a colour, and strikes a disabled title', () => {
        const w = render({ accentBar: 'danger', disabled: true });
        expect(w.classes()).toEqual(expect.arrayContaining(['karyl-item-card-bar', 'karyl-item-card-disabled']));
        expect((w.element as HTMLElement).style.getPropertyValue('--karyl-item-card-bar')).toBe('var(--color-danger)');
        const data = render({ accentBar: 'accent', accentBarColor: 'rebeccapurple' });
        expect((data.element as HTMLElement).style.getPropertyValue('--karyl-item-card-bar')).toBe('rebeccapurple');
    });
});
