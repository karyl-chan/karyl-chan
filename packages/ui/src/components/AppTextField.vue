<script setup lang="ts" generic="V extends string | number | null | undefined">
import { computed, useAttrs, useId } from 'vue';
import FieldRow from './FieldRow.vue';

/**
 * AppTextField — a single-line text field on Master UI's `field` + `input`.
 *
 * The label sits over the control, guidance under it: `hint` in muted ink, `error` in danger ink (the input
 * is then `aria-invalid`, and Master UI swaps the hint for the error). Both are tied to the input with
 * `aria-describedby` and stand outside the `<label>`, so they describe the control without becoming part of
 * its name. `hideLabel` keeps the label as the input's accessible name without showing it.
 *
 * What this adds over the bare markup: the ID wiring, and `v-model` modifiers (`.number`, `.trim`) applied
 * the way Vue applies them to a native input. Domain transforms (masks, parsing) stay with the caller.
 *
 * `#append` holds buttons that act on the field: they stand on the input's line, with the hint and the error
 * under both.
 *
 * `class` and `style` go on the field; every other attribute goes on the `<input>`.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    modelValue: V;
    /** v-model modifier bag (e.g. `.number`, `.trim`); Vue populates this. */
    modelModifiers?: { number?: boolean; trim?: boolean; lazy?: boolean };
    label?: string;
    /** Name the input with the label without showing it. */
    hideLabel?: boolean;
    hint?: string;
    error?: string;
    placeholder?: string;
    disabled?: boolean;
    readonly?: boolean;
    /** Native input type. */
    type?: string;
    size?: 'sm' | 'md' | 'lg';
    maxlength?: number;
    name?: string;
    autocomplete?: string;
    autofocus?: boolean;
    required?: boolean;
    inputmode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
    pattern?: string;
    min?: number | string;
    max?: number | string;
    step?: number | string;
}>(), {
    label: '',
    hideLabel: false,
    hint: '',
    error: '',
    placeholder: '',
    disabled: false,
    readonly: false,
    type: 'text',
    size: 'md',
    name: '',
    autocomplete: 'off',
    autofocus: false,
    required: false
});

const emit = defineEmits<{
    (e: 'update:modelValue', value: V): void;
    (e: 'blur', ev: FocusEvent): void;
    (e: 'focus', ev: FocusEvent): void;
}>();

defineSlots<{
    /** Buttons beside the input. */
    append?: () => unknown;
}>();

const attrs = useAttrs();
const fieldAttrs = computed(() => ({ class: attrs.class, style: attrs.style }));
const inputAttrs = computed(() => {
    const { class: _class, style: _style, ...rest } = attrs;
    return rest;
});

const id = useId();
const hintId = `${id}-hint`;
const errorId = `${id}-error`;
const describedBy = computed(() => [props.hint && hintId, props.error && errorId].filter(Boolean).join(' ') || undefined);
const showLabel = computed(() => !!props.label && !props.hideLabel);

function onInput(e: Event): void {
    const target = e.target as HTMLInputElement;
    let value: string | number = target.value;
    if (props.modelModifiers?.trim) value = (value as string).trim();
    if (props.modelModifiers?.number) {
        const n = Number(value);
        // Vue's `.number`: coerce only when parseable, so "1." stays editable while typing.
        if (!Number.isNaN(n) && value !== '') value = n;
    }
    emit('update:modelValue', value as V);
}
</script>

<template>
    <div class="field" v-bind="fieldAttrs">
        <label v-if="showLabel" :for="id">{{ label }}</label>
        <FieldRow>
            <input
                :id="id"
                :class="['input', { 'input-sm': size === 'sm', 'input-lg': size === 'lg' }]"
                :type="type"
                :value="modelValue"
                :placeholder="placeholder"
                :disabled="disabled"
                :readonly="readonly"
                :maxlength="maxlength"
                :name="name || undefined"
                :autocomplete="autocomplete"
                :autofocus="autofocus"
                :required="required"
                :inputmode="inputmode"
                :pattern="pattern || undefined"
                :min="min"
                :max="max"
                :step="step"
                :aria-label="label && hideLabel ? label : undefined"
                :aria-describedby="describedBy"
                :aria-invalid="error ? 'true' : undefined"
                v-bind="inputAttrs"
                @input="onInput"
                @blur="emit('blur', $event)"
                @focus="emit('focus', $event)"
            />
            <template v-if="$slots.append" #append>
                <slot name="append" />
            </template>
        </FieldRow>
        <p v-if="hint" :id="hintId" class="field-hint">{{ hint }}</p>
        <p v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</p>
    </div>
</template>
