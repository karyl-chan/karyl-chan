import { describe, it, expect, afterEach, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import AppTabs from './AppTabs.vue';
import AppTabsRouted from './AppTabsRouted.vue';
import { nextTabKey, rovingTabKey } from './tab-keyboard';
import type { TabDef } from './tab-types';
import { take } from '../test-dom';
import { phone } from '../test-phone';

const TABS: TabDef[] = [
    { key: 'a', label: 'Alpha' },
    { key: 'b', label: 'Beta', disabled: true },
    { key: 'c', label: 'Gamma' },
    { key: 'd', label: 'Delta' }
];

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

function press(el: Element, key: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('tab-keyboard', () => {
    it('skips disabled tabs and wraps', () => {
        expect(nextTabKey(TABS, 'a', 'ArrowRight')).toBe('c');
        expect(nextTabKey(TABS, 'c', 'ArrowLeft')).toBe('a');
        expect(nextTabKey(TABS, 'd', 'ArrowRight')).toBe('a');
        expect(nextTabKey(TABS, 'a', 'ArrowLeft')).toBe('d');
        expect(nextTabKey(TABS, 'c', 'Home')).toBe('a');
        expect(nextTabKey(TABS, 'a', 'End')).toBe('d');
        expect(nextTabKey(TABS, 'a', 'ArrowDown')).toBeNull();
        expect(nextTabKey(TABS, 'a', 'ArrowDown', 'vertical')).toBe('c');
        expect(nextTabKey(TABS, 'a', 'Enter')).toBeNull();
    });

    it('puts the selected (or first enabled) tab in the Tab sequence', () => {
        expect(rovingTabKey(TABS, 'c')).toBe('c');
        expect(rovingTabKey(TABS, 'b')).toBe('a');
        expect(rovingTabKey(TABS, undefined)).toBe('a');
    });
});

describe('AppTabs', () => {
    function mountTabs() {
        const Host = defineComponent({
            setup() {
                const tab = ref('a');
                return { tab };
            },
            render() {
                return h(AppTabs, {
                    tabs: TABS,
                    modelValue: this.tab,
                    'onUpdate:modelValue': (v: string) => { this.tab = v; }
                }, { default: () => h('p', `panel ${this.tab}`) });
            }
        });
        const w = mount(Host, { attachTo: document.body });
        wrappers.push(w);
        return w;
    }
    const tabEls = () => take(document.querySelectorAll<HTMLElement>('.karyl-tabs-primary [role="tab"]'), 4);

    it('uses a roving tabindex and wires tabs to the tabpanel', async () => {
        mountTabs();
        await nextTick();
        const [a, b, c, d] = tabEls();
        expect([a, b, c, d].map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);

        const panel = document.querySelector<HTMLElement>('[role="tabpanel"]')!;
        expect(panel.id).toBeTruthy();
        expect(a.getAttribute('aria-controls')).toBe(panel.id);
        expect(a.id).toBeTruthy();
        expect(panel.getAttribute('aria-labelledby')).toBe(a.id);
    });

    it('ArrowRight / ArrowLeft / Home / End move focus and selection, skipping disabled tabs', async () => {
        const w = mountTabs();
        await nextTick();
        const vm = w.vm as unknown as { tab: string };
        let [a] = tabEls();
        a.focus();

        press(a, 'ArrowRight');
        await nextTick();
        expect(vm.tab).toBe('c');
        let [, , c, d] = tabEls();
        expect(document.activeElement).toBe(c);
        expect(c.getAttribute('tabindex')).toBe('0');
        expect(document.querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe(c.id);

        press(c, 'End');
        await nextTick();
        expect(vm.tab).toBe('d');
        [, , , d] = tabEls();
        expect(document.activeElement).toBe(d);

        press(d, 'ArrowRight');
        await nextTick();
        expect(vm.tab).toBe('a');

        [a] = tabEls();
        press(a, 'ArrowLeft');
        await nextTick();
        expect(vm.tab).toBe('d');

        [, , c, d] = tabEls();
        press(d, 'Home');
        await nextTick();
        expect(vm.tab).toBe('a');
    });
});

describe('AppTabs on a phone', () => {
    const SUB: TabDef[] = [{ key: 'x', label: 'Profile' }, { key: 'y', label: 'Security' }];

    function mountPhone(props: Record<string, unknown> = {}) {
        phone();
        const w = mount(AppTabs, {
            attachTo: document.body,
            props: { tabs: TABS, modelValue: 'a', label: 'Settings', ...props },
            slots: { default: () => h('p', 'panel') }
        });
        wrappers.push(w);
        return w;
    }

    it('keeps both levels as tabs, the sidebar column as a row', async () => {
        const w = mountPhone({ subTabs: SUB, subModelValue: 'x', subLayout: 'sidebar', subLabel: 'Account' });
        await nextTick();
        expect(w.find('select, .karyl-select-trigger').exists()).toBe(false);
        const [primary, sub] = take(w.findAll('[role="tablist"]'), 2);
        expect(primary.attributes('aria-label')).toBe('Settings');
        expect(sub.attributes('aria-label')).toBe('Account');
        expect(sub.attributes('aria-orientation')).toBeUndefined();
        expect(sub.classes()).toEqual(['tabs', 'tabs-sm']);
        expect(w.find('[role="tabpanel"]').attributes('aria-labelledby')).toBe(sub.find('[role="tab"]').attributes('id'));

        press(sub.find('[role="tab"]').element, 'ArrowRight');
        expect(w.emitted('update:subModelValue')).toEqual([['y']]);
    });

    it('scrolls the row, and only as far as needed, to the selected tab', async () => {
        const w = mountPhone();
        await nextTick();
        const row = w.find<HTMLElement>('.karyl-tabs-primary').element;
        row.style.scrollPaddingInlineStart = '24px';
        const box = (left: number, right: number) => () => ({ left, right }) as DOMRect;
        row.getBoundingClientRect = box(0, 300);
        const [a, , c, d] = take(row.querySelectorAll<HTMLElement>('[role="tab"]'), 4);
        a.getBoundingClientRect = box(-40, 20);
        c.getBoundingClientRect = box(100, 180);
        d.getBoundingClientRect = box(280, 340);

        await w.setProps({ modelValue: 'c' });
        expect(row.scrollLeft).toBe(0);
        await w.setProps({ modelValue: 'd' });
        // Its end, clear of the faded edge.
        expect(row.scrollLeft).toBe(340 - (300 - 24));
        row.scrollLeft = 100;
        await w.setProps({ modelValue: 'a' });
        expect(row.scrollLeft).toBe(100 - 40 - 24);
    });
});

describe('AppTabsRouted', () => {
    it('shares the keyboard model and syncs the URL with replace', async () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/', component: { render: () => null } }]
        });
        await router.push('/');
        await router.isReady();

        const Host = defineComponent({
            setup() {
                const tab = ref('a');
                return { tab };
            },
            render() {
                return h(AppTabsRouted, {
                    tabs: TABS,
                    modelValue: this.tab,
                    'onUpdate:modelValue': (v: string) => { this.tab = v; }
                }, { default: () => h('p', 'routed panel') });
            }
        });
        const w = mount(Host, { attachTo: document.body, global: { plugins: [router] } });
        wrappers.push(w);
        await flushPromises();

        const tabs = take(document.querySelectorAll<HTMLElement>('.karyl-tabs-primary [role="tab"]'), 4);
        expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
        // Every tab links to the same path: only aria-selected may tell the current one apart.
        expect(tabs.filter((t) => t.hasAttribute('aria-current'))).toEqual([]);
        const panel = document.querySelector<HTMLElement>('[role="tabpanel"]')!;
        expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);

        tabs[0].focus();
        press(tabs[0], 'ArrowRight');
        await flushPromises();
        expect(router.currentRoute.value.query.tab).toBe('c');
        expect((w.vm as unknown as { tab: string }).tab).toBe('c');
        expect(document.activeElement?.getAttribute('data-tab-key')).toBe('c');
    });
});
