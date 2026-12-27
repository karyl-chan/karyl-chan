import { describe, it, expect, afterEach } from 'vitest';
import { nextTick } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { take } from '../test-dom';
import AppConfirmDialog from './AppConfirmDialog.vue';

let wrapper: VueWrapper | null = null;
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
});

async function render(props: Record<string, unknown> = {}) {
    const mounted = mount(AppConfirmDialog, {
        attachTo: document.body,
        props: { visible: true, title: 'Delete?', message: 'Gone for good.', confirmLabel: 'Delete', ...props }
    });
    wrapper = mounted;
    await nextTick();
    const [cancel, confirm] = take(document.querySelectorAll<HTMLButtonElement>('.dialog-footer .btn'), 2);
    return { mounted, cancel, confirm };
}

describe('AppConfirmDialog', () => {
    it('is an alert dialog, named by its title and described by its message', async () => {
        await render();
        const dialog = document.querySelector('dialog')!;
        expect(dialog.getAttribute('role')).toBe('alertdialog');
        const text = (attribute: string) => document.getElementById(dialog.getAttribute(attribute)!)?.textContent?.trim();
        expect(text('aria-labelledby')).toBe('Delete?');
        expect(text('aria-describedby')).toBe('Gone for good.');
    });

    it('fills the confirming button with the danger hue for a destructive act', async () => {
        const { mounted, confirm } = await render({ confirmVariant: 'danger' });
        expect([...confirm.classList]).toEqual(['btn', 'btn-primary', 'btn-danger']);
        expect(confirm.querySelector('.spinner')).toBeNull();
        confirm.click();
        expect(mounted.emitted('confirm')).toHaveLength(1);
    });

    it('is busy, not disabled, while loading: a spinner beside the label, and nothing confirms or closes', async () => {
        const { mounted, cancel, confirm } = await render({ loading: true, loadingLabel: 'Deleting…' });
        expect(confirm.getAttribute('aria-busy')).toBe('true');
        expect(confirm.disabled).toBe(false);
        expect(confirm.querySelector('.spinner')?.getAttribute('aria-hidden')).toBe('true');
        expect(confirm.textContent).toContain('Deleting…');
        expect(cancel.disabled).toBe(true);

        confirm.click();
        document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
        expect(mounted.emitted('confirm')).toBeUndefined();
        expect(mounted.emitted('close')).toBeUndefined();
    });

    it('shows progress and an error between the message and the actions', async () => {
        await render({ progress: '3 / 10', error: 'Failed' });
        const body = document.querySelector('.dialog-body')!;
        expect(body.textContent).toContain('3 / 10');
        expect(body.querySelector('[role="alert"] .alert-description')?.textContent).toBe('Failed');
    });
});
