import { describe, it, expect, afterEach, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { phone } from '../test-phone';
import { isPopoverOpen } from '../lib/top-layer';
import AppHelpTip from './AppHelpTip.vue';

let wrapper: VueWrapper | null = null;
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

async function render(props: Record<string, unknown> = {}) {
    wrapper = mount(AppHelpTip, {
        attachTo: document.body,
        props: { label: 'Queue', ...props },
        slots: { default: () => 'Tickets run in rank order.' }
    });
    await nextTick();
    return wrapper;
}

describe('AppHelpTip', () => {
    it('is a quiet round icon button named after what it explains', async () => {
        const w = await render();
        const button = w.find('button');
        expect(button.attributes('type')).toBe('button');
        expect(button.classes()).toEqual(expect.arrayContaining(['btn', 'btn-quiet', 'btn-square', 'btn-pill', 'btn-sm']));
        expect(button.attributes('aria-label')).toBe('Help: Queue');
        expect(button.attributes('aria-haspopup')).toBe('dialog');
        expect(button.attributes('aria-expanded')).toBe('false');
        expect(button.find('svg').attributes('aria-hidden')).toBe('true');
    });

    it('takes the button name in another language', async () => {
        const w = await render({ buttonLabel: '說明：佇列' });
        expect(w.find('button').attributes('aria-label')).toBe('說明：佇列');
    });

    it('opens the explanation in a named popover', async () => {
        const w = await render({ placement: 'top' });
        const pop = document.querySelector<HTMLElement>('.popover')!;
        expect(pop.getAttribute('aria-label')).toBe('Queue');
        expect(pop.classList).toContain('popover-top');
        expect(isPopoverOpen(pop)).toBe(false);

        await w.find('button').trigger('click');
        await nextTick();
        expect(isPopoverOpen(pop)).toBe(true);
        expect(pop.querySelector('.karyl-help-tip-body')?.textContent).toBe('Tickets run in rank order.');
        expect(w.find('button').attributes('aria-expanded')).toBe('true');
    });

    it('shows the explanation in a sheet headed by the label on a phone', async () => {
        phone();
        const w = await render();
        await w.find('button').trigger('click');
        await nextTick();
        expect(document.querySelector('.popover')).toBeNull();
        const sheet = document.querySelector('dialog.dialog-sheet')!;
        expect(sheet.querySelector('.dialog-title')?.textContent).toBe('Queue');
        expect(sheet.querySelector('.karyl-help-tip-body')?.textContent).toBe('Tickets run in rank order.');
    });
});
