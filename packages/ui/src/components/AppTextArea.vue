<script setup lang="ts">
import { computed, useAttrs, useId } from 'vue';
import FieldRow from './FieldRow.vue';

/**
 * AppTextArea — the multi-line twin of AppTextField, on Master UI's `field` + `input`.
 *
 * The textarea grows with its content from `rows` lines up to `maxRows`, then scrolls (`input-auto`; where
 * `field-sizing` is unsupported it keeps `rows` lines and its resize handle). Label, hint, error, `#append`
 * and the attribute split work as in AppTextField; appended buttons stay level with the last line as it grows.
 */
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
    modelValue: string;
    label?: string;
    hideLabel?: boolean;
    hint?: string;
    error?: string;
    placeholder?: string;
    disabled?: boolean;
    readonly?: boolean;
    /** Lines it starts at. */
    rows?: number;
    /** Lines it grows to before it scrolls. */
    maxRows?: number;
    maxlength?: number;
    name?: string;
    autofocus?: boolean;
    required?: boolean;
}>(), {
    label: '',
    hideLabel: false,
    hint: '',
    error: '',
    placeholder: '',
    disabled: false,
    readonly: false,
    rows: 3,
    maxRows: 12,
    name: '',
    autofocus: false,
    required: false
});

const emit = defineEmits<{
    (e: 'update:modelValue', value: string): void;
    (e: 'blur', ev: FocusEvent): void;
    (e: 'focus', ev: FocusEvent): void;
}>();

defineSlots<{
    /** Buttons beside the textarea. */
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
const rowStyle = computed(() => ({ '--input-rows': String(props.rows), '--input-max-rows': String(props.maxRows) }));
</script>

<template>
    <div class="field" v-bind="fieldAttrs">
        <label v-if="showLabel" :for="id">{{ label }}</label>
        <FieldRow align="end">
            <textarea
                :id="id"
                class="input input-auto"
                :style="rowStyle"
                :value="modelValue"
                :placeholder="placeholder"
                :disabled="disabled"
                :readonly="readonly"
                :rows="rows"
                :maxlength="maxlength"
                :name="name || undefined"
                :autofocus="autofocus"
                :required="required"
                :aria-label="label && hideLabel ? label : undefined"
                :aria-describedby="describedBy"
                :aria-invalid="error ? 'true' : undefined"
                v-bind="inputAttrs"
                @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
                @blur="emit('blur', $event)"
                @focus="emit('focus', $event)"
            ></textarea>
            <template v-if="$slots.append" #append>
                <slot name="append" />
            </template>
        </FieldRow>
        <p v-if="hint" :id="hintId" class="field-hint">{{ hint }}</p>
        <p v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</p>
    </div>
</template>
