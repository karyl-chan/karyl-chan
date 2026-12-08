import { describe, it, expect, afterEach, vi } from 'vitest';
import { nextTick } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import AppSelectField, { type SelectOption } from './AppSelectField.vue';
import { phone } from '../test-phone';

const OPTIONS: SelectOption<number | null>[] = [
    { value: null, label: 'None' },
    { value: 1, label: 'general', group: 'Text' },
    { value: 2, label: 'random', group: 'Text', disabled: true },
    { value: 3, label: 'Lounge', group: 'Voice' }
];

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

function render(props: Record<string, unknown>) {
    const w = mount(AppSelectField, {
        attachTo: document.body,
        props: { options: OPTIONS, modelValue: 1, ...props }
    });
    wrappers.push(w);
    return w;
}

describe('AppSelectField', () => {
    it('maps any value through the native select, grouping options', async () => {
        const w = render({ label: 'Channel' });
        const select = w.find('select');
        expect(select.element.value).toBe('1');
        expect(w.findAll('optgroup').map((g) => g.attributes('label'))).toEqual(['Text', 'Voice']);
        expect(w.find('label').attributes('for')).toBe(select.attributes('id'));

        select.element.value = '0';
        await select.trigger('change');
        expect(w.emitted('update:modelValue')?.[0]).toEqual([null]);
    });

    it('filter on a desktop is a combobox over a listbox', () => {
        const w = render({ filter: true, ariaLabel: 'Channel' });
        expect(w.find('.combobox [role="combobox"]').exists()).toBe(true);
        expect(w.find('.listbox[popover="manual"]').exists()).toBe(true);
        expect(document.querySelector('dialog')).toBeNull();
    });

    it('filter on a phone opens a sheet with a search field and picks from it', async () => {
        phone();
        const w = render({ filter: true, label: 'Channel', drawerTitle: 'Pick a channel' });
        const trigger = w.find('button.karyl-select-trigger');
        expect(trigger.text()).toBe('general');
        expect(trigger.attributes('aria-haspopup')).toBe('dialog');
        expect(w.find('.combobox').exists()).toBe(false);

        await trigger.trigger('click');
        await flushPromises();
        const dialog = document.querySelector<HTMLDialogElement>('dialog.karyl-select-sheet')!;
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('.dialog-title')?.textContent).toContain('Pick a channel');
        expect(dialog.querySelector('.command-input')).not.toBeNull();
        const options = Array.from(dialog.querySelectorAll<HTMLElement>('[role="option"]'));
        expect(options.find((o) => o.getAttribute('aria-checked') === 'true')?.textContent).toBe('general');

        // A disabled option is not picked.
        options[2].click();
        expect(w.emitted('update:modelValue')).toBeUndefined();

        options[3].click();
        await nextTick();
        expect(w.emitted('update:modelValue')?.[0]).toEqual([3]);
        // The command behavior closes the dialog on a pick; AppModal reports it and the sheet closes.
        await flushPromises();
        expect(trigger.attributes('aria-expanded')).toBe('false');
    });

    it('without filter on a phone opens a sheet of options with a chevron trigger', async () => {
        phone();
        const w = render({ ariaLabel: 'Channel', modelValue: 3 });
        expect(w.find('select').exists()).toBe(false);
        const trigger = w.find('button.karyl-select-trigger');
        expect(trigger.find('.karyl-select-chevron').exists()).toBe(true);
        expect(trigger.text()).toBe('Lounge');

        await trigger.trigger('click');
        await flushPromises();
        const dialog = document.querySelector<HTMLDialogElement>('dialog.karyl-select-sheet')!;
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('.command-input')).toBeNull();
        const list = dialog.querySelector<HTMLElement>('[role="listbox"]')!;
        expect(list.getAttribute('tabindex')).toBe('0');

        (list.querySelectorAll<HTMLElement>('[role="option"]')[1]).click();
        await flushPromises();
        expect(w.emitted('update:modelValue')?.[0]).toEqual([1]);
        expect(trigger.attributes('aria-expanded')).toBe('false');
    });
});
