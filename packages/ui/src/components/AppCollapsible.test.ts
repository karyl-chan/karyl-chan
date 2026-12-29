import { describe, it, expect, afterEach, vi } from 'vitest';
import { h, nextTick } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppCollapsible from './AppCollapsible.vue';

const wrappers: VueWrapper[] = [];
const originalAnimate = HTMLElement.prototype.animate;
afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    window.localStorage.clear();
    vi.restoreAllMocks();
});

function render(props: Record<string, unknown> = {}, slots: Record<string, () => unknown> = {}) {
    const w = mount(AppCollapsible, {
        attachTo: document.body,
        props: { title: 'Tickets', ...props },
        slots: { default: () => h('p', { class: 'pg-body' }, 'Body'), ...slots }
    });
    wrappers.push(w);
    return w;
}

function reducedMotion(matches: boolean): void {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: matches && query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false
    }) as unknown as MediaQueryList);
}

describe('AppCollapsible', () => {
    it('is a section named by its title, with a heading holding one accordion-styled button', () => {
        const w = render({ level: 3 });
        const section = w.find('section');
        const title = w.find('.karyl-collapsible-title');
        expect(section.attributes('aria-labelledby')).toBe(title.attributes('id'));
        expect(title.text()).toBe('Tickets');
        const button = w.find('h3 > button.accordion-trigger');
        expect(button.exists()).toBe(true);
        expect(button.attributes('type')).toBe('button');
        expect(button.find('.accordion-chevron').exists()).toBe(true);
    });

    it('toggles with aria-expanded and aria-controls pointing at the body', async () => {
        const w = render();
        const button = w.find('button');
        const body = w.find('.karyl-collapsible-body');
        expect(button.attributes('aria-controls')).toBe(body.attributes('id'));
        expect(button.attributes('aria-expanded')).toBe('true');
        expect(body.isVisible()).toBe(true);
        await button.trigger('click');
        expect(button.attributes('aria-expanded')).toBe('false');
        expect(body.isVisible()).toBe(false);
        expect(w.emitted('toggle')).toEqual([[false]]);
    });

    it('starts folded with defaultOpen false', () => {
        const w = render({ defaultOpen: false });
        expect(w.find('button').attributes('aria-expanded')).toBe('false');
    });

    it('shows the count and alert badges only while folded, each with an accessible name', async () => {
        const w = render({ count: 5, alert: 1, alertLabel: (n: number) => `${n} 件等你處理` });
        expect(w.find('.karyl-collapsible-count').exists()).toBe(false);
        expect(w.find('.karyl-collapsible-alert').exists()).toBe(false);
        await w.find('button').trigger('click');
        const count = w.find('.karyl-collapsible-count');
        const alert = w.find('.karyl-collapsible-alert');
        expect(count.find('[aria-hidden="true"]').text()).toBe('5');
        expect(count.find('.sr-only').text()).toBe('5 items');
        expect(alert.classes()).toContain('badge-warning');
        expect(alert.find('[aria-hidden="true"]').text()).toBe('1');
        expect(alert.find('.sr-only').text()).toBe('1 件等你處理');
    });

    it('shows no badge for a null count or a zero alert', () => {
        const w = render({ defaultOpen: false, count: null, alert: 0 });
        expect(w.find('.badge').exists()).toBe(false);
    });

    it('keeps the end slot outside the button', async () => {
        const w = render({}, { end: () => h('a', { class: 'pg-all', href: '#' }, 'All') });
        expect(w.find('button .pg-all').exists()).toBe(false);
        expect(w.find('.karyl-collapsible-end .pg-all').exists()).toBe(true);
        await w.find('.pg-all').trigger('click');
        expect(w.find('button').attributes('aria-expanded')).toBe('true');
    });

    it('remembers the open state under storageKey', async () => {
        const first = render({ storageKey: 'tickets' });
        await first.find('button').trigger('click');
        expect(window.localStorage.getItem('karyl:collapsible:tickets')).toBe('0');
        first.unmount();
        const second = render({ storageKey: 'tickets' });
        expect(second.find('button').attributes('aria-expanded')).toBe('false');
        const other = render({ storageKey: 'notes' });
        expect(other.find('button').attributes('aria-expanded')).toBe('true');
    });

    it('still toggles for this page when the storage is blocked', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new DOMException('blocked', 'SecurityError');
        });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('blocked', 'SecurityError');
        });
        const w = render({ storageKey: 'tickets', defaultOpen: false });
        const button = w.find('button');
        expect(button.attributes('aria-expanded')).toBe('false');
        await button.trigger('click');
        expect(button.attributes('aria-expanded')).toBe('true');
    });

    it('fades the body in on opening', async () => {
        reducedMotion(false);
        const animate = vi.fn();
        HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
        const w = render({ defaultOpen: false });
        await w.find('button').trigger('click');
        await nextTick();
        expect(animate).toHaveBeenCalledTimes(1);
        expect(animate.mock.instances[0]).toBe(w.find('.karyl-collapsible-body').element);
        expect(animate.mock.calls[0]?.[1]).toMatchObject({ duration: 120 });
    });

    it('plays no animation under prefers-reduced-motion', async () => {
        reducedMotion(true);
        const animate = vi.fn();
        HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
        const w = render({ defaultOpen: false });
        await nextTick();
        expect(w.find('section').classes()).toContain('karyl-collapsible-reduced-motion');
        await w.find('button').trigger('click');
        await nextTick();
        expect(w.find('button').attributes('aria-expanded')).toBe('true');
        expect(animate).not.toHaveBeenCalled();
    });

    it('reveal() unfolds, remembers it and moves focus to the title row', async () => {
        const w = render({ storageKey: 'tickets', defaultOpen: false });
        await (w.vm as unknown as { reveal(): Promise<void> }).reveal();
        const button = w.find('button');
        expect(button.attributes('aria-expanded')).toBe('true');
        expect(document.activeElement).toBe(button.element);
        expect(window.localStorage.getItem('karyl:collapsible:tickets')).toBe('1');
        expect(w.emitted('toggle')).toEqual([[true]]);
    });
});
