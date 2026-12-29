import { describe, it, expect, afterEach } from 'vitest';
import { h } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppErrorNotice from './AppErrorNotice.vue';

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});

type Props = { message: string; title?: string; detail?: string; detailsLabel?: string };

function render(props: Props, slots: Record<string, () => unknown> = {}, attrs: Record<string, unknown> = {}) {
    const w = mount(AppErrorNotice, { attachTo: document.body, props, slots, attrs });
    wrappers.push(w);
    return w;
}

describe('AppErrorNotice', () => {
    it('is a Master UI danger alert announced as an alert', () => {
        const w = render({ message: 'Could not load the rules.' });
        expect(w.classes()).toEqual(expect.arrayContaining(['alert', 'alert-danger']));
        expect(w.attributes('role')).toBe('alert');
        expect(w.find('.alert-icon').attributes('aria-hidden')).toBe('true');
        expect(w.find('.alert-body .alert-description').text()).toBe('Could not load the rules.');
        expect(w.find('.alert-title').exists()).toBe(false);
    });

    it('shows a title above the message when given', () => {
        const w = render({ message: 'Try again in a minute.', title: 'The server is busy' });
        const parts = w.findAll('.alert-body > p');
        expect(parts.map((p) => p.classes()[0])).toEqual(['alert-title', 'alert-description']);
        expect(parts[0]?.text()).toBe('The server is busy');
    });

    it('folds the technical detail away, closed, under its label', () => {
        const w = render({ message: 'Could not save.', detail: 'E_CONFLICT: version 3 != 4', detailsLabel: '技術細節' });
        const details = w.find<HTMLDetailsElement>('.alert-body details');
        expect(details.exists()).toBe(true);
        expect(details.element.open).toBe(false);
        expect(details.find('summary').text()).toBe('技術細節');
        expect(details.find('code').text()).toBe('E_CONFLICT: version 3 != 4');
        // The server's words never stand in the message.
        expect(w.find('.alert-description').text()).toBe('Could not save.');
    });

    it('labels the toggle "Details" by default and has none without detail', () => {
        expect(render({ message: 'x', detail: 'y' }).find('summary').text()).toBe('Details');
        expect(render({ message: 'x' }).find('details').exists()).toBe(false);
    });

    it('puts the actions after the body, where the alert lays its action', () => {
        const w = render({ message: 'Your session expired.' }, {
            actions: () => h('button', { type: 'button', class: 'btn btn-xs' }, 'Reload')
        });
        const body = w.find('.alert-body').element;
        const button = w.find('button.btn').element;
        expect(button.parentElement).toBe(w.element);
        expect(body.nextElementSibling).toBe(button);
        expect(body.contains(button)).toBe(false);
    });

    it('takes another role from the caller', () => {
        expect(render({ message: 'x' }, {}, { role: 'status' }).attributes('role')).toBe('status');
    });
});
