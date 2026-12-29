import { describe, it, expect, afterEach } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppDisabledReason from './AppDisabledReason.vue';

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
});

function mountWith(reason: { value: string | null | undefined }) {
    const w = mount(defineComponent({
        render: () => h(AppDisabledReason, { reason: reason.value }, {
            default: ({ describedby }: { describedby: string | undefined }) =>
                h('button', { type: 'button', disabled: !!reason.value, 'aria-describedby': describedby }, 'Merge')
        })
    }));
    wrappers.push(w);
    return w;
}

describe('AppDisabledReason', () => {
    it('shows the reason beside the button and names it with aria-describedby', () => {
        const w = mountWith({ value: 'Checks are still running.' });
        const button = w.find('button').element;
        const id = button.getAttribute('aria-describedby');
        expect(id).toBeTruthy();
        const text = w.element.querySelector(`[id="${id}"]`);
        expect(text?.textContent).toBe('Checks are still running.');
        expect(text?.previousElementSibling).toBe(button);
        expect(button.hasAttribute('title')).toBe(false);
    });

    it.each([undefined, null, ''])('shows nothing and describes nothing when the reason is %j', (reason) => {
        const w = mountWith({ value: reason });
        expect(w.find('button').attributes('aria-describedby')).toBeUndefined();
        expect(w.element.children).toHaveLength(1);
        expect(w.text()).toBe('Merge');
    });

    it('follows the reason as it comes and goes, keeping the button', async () => {
        const reason = ref<string>('');
        const w = mountWith(reason);
        const button = w.find('button').element;
        reason.value = 'Nothing to merge.';
        await nextTick();
        expect(w.find('button').element).toBe(button);
        const id = button.getAttribute('aria-describedby')!;
        expect(w.element.querySelector(`[id="${id}"]`)?.textContent).toBe('Nothing to merge.');
        reason.value = '';
        await nextTick();
        expect(button.hasAttribute('aria-describedby')).toBe(false);
        expect(w.text()).toBe('Merge');
    });

    it('gives each instance in an app its own id', () => {
        const slot = ({ describedby }: { describedby: string | undefined }) => h('button', { disabled: true, 'aria-describedby': describedby });
        const w = mount(defineComponent({
            render: () => [h(AppDisabledReason, { reason: 'A' }, { default: slot }), h(AppDisabledReason, { reason: 'B' }, { default: slot })]
        }));
        wrappers.push(w);
        const [a, b] = w.findAll('button').map((button) => button.attributes('aria-describedby'));
        expect(a).toBeTruthy();
        expect(a).not.toBe(b);
    });
});
