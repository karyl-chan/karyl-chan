import { describe, it, expect, afterEach, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, type Component } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppSelectField from './AppSelectField.vue';
import AppTextArea from './AppTextArea.vue';
import AppTextField from './AppTextField.vue';
import { phone } from '../test-phone';

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

const text = { modelValue: '', label: 'Pull request', hint: 'A URL.', error: 'Not found.' };
const select = { ...text, options: [] };
const append = () => h('button', { type: 'button', class: 'btn' }, 'Link');

const cases: [name: string, component: Component, props: Record<string, unknown>, control: string, onPhone?: boolean][] = [
    ['AppTextField', AppTextField, text, 'input'],
    ['AppTextArea', AppTextArea, text, 'textarea'],
    ['AppSelectField', AppSelectField, select, 'select'],
    ['AppSelectField with filter', AppSelectField, { ...select, filter: true }, '.combobox'],
    ['AppSelectField on a phone', AppSelectField, select, '.karyl-select-trigger', true]
];

describe('#append', () => {
    it.each(cases)('%s puts the button on the control\'s line, over the hint and the error', (_name, component, props, control, onPhone) => {
        if (onPhone) phone();
        const w = mount(component, { attachTo: document.body, props, slots: { append } });
        wrappers.push(w);
        const row = w.find('.karyl-field-row').element;
        expect(row.children).toHaveLength(2);
        expect(row.children[0]!.matches(control)).toBe(true);
        expect(row.children[1]!.textContent).toBe('Link');
        expect(row.querySelector('.field-hint, .field-error')).toBeNull();
        expect(w.findAll('.field > .field-hint, .field > .field-error')).toHaveLength(2);
    });

    it('keeps the input, and the caret in it, as the button comes and goes', async () => {
        const busy = ref(false);
        const w = mount(defineComponent({
            render: () => h(AppTextField, text, busy.value ? { append } : {})
        }), { attachTo: document.body });
        wrappers.push(w);
        const input = w.find('input').element;
        input.focus();
        expect(w.find('.karyl-field-row').exists()).toBe(false);

        busy.value = true;
        await nextTick();
        expect(w.find('.karyl-field-row').exists()).toBe(true);
        expect(document.activeElement).toBe(input);
    });
});
