<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { AppButton, AppModal } from '@karyl-chan/ui';
import {
    ALLOWED_KEY_PATTERN,
    DEFAULT_EXPIRES_IN_DAYS,
    MACHINE_TOKEN_NAME_PATTERN,
    MACHINE_TOKEN_SCOPES,
    MAX_EXPIRES_IN_DAYS,
    createMachineToken,
    type MachineTokenScope,
    type MachineTokenView,
} from '../../../api/machine-tokens';

/**
 * Issue a machine token (ADR 0005). Step 1 is the form; step 2 shows the
 * plaintext once, with a copy button, and closes only after the owner
 * confirms they saved it — as AddPluginModal does for a setup secret.
 */

const { t } = useI18n();

const props = defineProps<{ visible: boolean }>();
const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'created', token: MachineTokenView): void;
}>();

// ── step 1 ──────────────────────────────────────────────────────────────────
const name = ref('');
const scopes = ref<MachineTokenScope[]>(['provision.read']);
const keysText = ref('');
const expiresInDays = ref<number>(DEFAULT_EXPIRES_IN_DAYS);
const touched = ref(false);
const submitting = ref(false);
const submitError = ref<string | null>(null);

const allowedKeys = computed(() =>
    keysText.value
        .split(/[\s,]+/)
        .map((k) => k.trim())
        .filter((k) => k.length > 0),
);

const errors = computed(() => {
    const e: Partial<Record<'name' | 'scopes' | 'allowedKeys' | 'expiresInDays', string>> = {};
    if (!MACHINE_TOKEN_NAME_PATTERN.test(name.value.trim())) e.name = t('machineTokens.error.name');
    if (scopes.value.length === 0) e.scopes = t('machineTokens.error.scopes');
    const keys = allowedKeys.value;
    if (keys.length === 0 || keys.some((k) => k !== '*' && !ALLOWED_KEY_PATTERN.test(k))) {
        e.allowedKeys = t('machineTokens.error.allowedKeys');
    }
    const d = expiresInDays.value;
    if (!Number.isInteger(d) || d < 1 || d > MAX_EXPIRES_IN_DAYS) {
        e.expiresInDays = t('machineTokens.error.expiresInDays', { max: MAX_EXPIRES_IN_DAYS });
    }
    return e;
});
const shown = (field: keyof typeof errors.value) => (touched.value ? errors.value[field] : undefined);

/** `*` with write: any new plugin's RPC scopes are approved by PLUGIN_AUTO_APPROVE. */
const wildcardWrite = computed(() => allowedKeys.value.includes('*') && scopes.value.includes('provision.write'));

// ── step 2 ──────────────────────────────────────────────────────────────────
const step = ref<1 | 2>(1);
const plaintext = ref('');
const copied = ref(false);
const acknowledged = ref(false);

watch(
    () => props.visible,
    (open) => {
        if (!open) return;
        name.value = '';
        scopes.value = ['provision.read'];
        keysText.value = '';
        expiresInDays.value = DEFAULT_EXPIRES_IN_DAYS;
        touched.value = false;
        submitError.value = null;
        step.value = 1;
        plaintext.value = '';
        copied.value = false;
        acknowledged.value = false;
    },
);

async function onSubmit() {
    touched.value = true;
    if (Object.keys(errors.value).length > 0 || submitting.value) return;
    submitting.value = true;
    submitError.value = null;
    try {
        const result = await createMachineToken({
            name: name.value.trim(),
            scopes: MACHINE_TOKEN_SCOPES.filter((s) => scopes.value.includes(s)),
            allowedKeys: allowedKeys.value,
            expiresInDays: expiresInDays.value,
        });
        plaintext.value = result.plaintext;
        step.value = 2;
        emit('created', result.token);
    } catch (err) {
        submitError.value = err instanceof Error ? err.message : String(err);
    } finally {
        submitting.value = false;
    }
}

async function copyToken() {
    try {
        await navigator.clipboard.writeText(plaintext.value);
        copied.value = true;
        setTimeout(() => {
            copied.value = false;
        }, 2000);
    } catch {
        const el = document.getElementById('machine-token-plaintext') as HTMLInputElement | null;
        el?.select();
    }
}

function onClose() {
    // don't keep the one-time plaintext in memory
    plaintext.value = '';
    copied.value = false;
    acknowledged.value = false;
    emit('close');
}
</script>

<template>
    <AppModal
        :visible="visible"
        :title="step === 1 ? t('machineTokens.create.title') : t('machineTokens.create.resultTitle')"
        :close-on-backdrop="step === 1"
        :close-on-escape="step === 1"
        width="min(560px, 94vw)"
        @close="onClose"
    >
        <form v-if="step === 1" class="modal-body" data-test="create-form" novalidate @submit.prevent="onSubmit">
            <p class="body-text">{{ t('machineTokens.create.body') }}</p>

            <label class="field" data-test="field-name">
                <span class="label">{{ t('machineTokens.field.name') }}</span>
                <input
                    v-model="name"
                    type="text"
                    class="input mono"
                    :class="{ 'input--error': shown('name') }"
                    :placeholder="t('machineTokens.field.namePlaceholder')"
                    spellcheck="false"
                    autocomplete="off"
                />
                <span v-if="shown('name')" class="field-error" role="alert">{{ shown('name') }}</span>
            </label>

            <fieldset class="field" data-test="field-scopes">
                <legend class="label">{{ t('machineTokens.field.scopes') }}</legend>
                <label v-for="scope in MACHINE_TOKEN_SCOPES" :key="scope" class="check">
                    <input v-model="scopes" type="checkbox" :value="scope" :data-test="`scope-${scope}`" />
                    <code>{{ scope }}</code>
                    <span class="muted">{{ t(`machineTokens.scope.${scope.split('.')[1]}`) }}</span>
                </label>
                <span v-if="shown('scopes')" class="field-error" role="alert">{{ shown('scopes') }}</span>
            </fieldset>

            <label class="field" data-test="field-keys">
                <span class="label">{{ t('machineTokens.field.allowedKeys') }}</span>
                <input
                    v-model="keysText"
                    type="text"
                    class="input mono"
                    :class="{ 'input--error': shown('allowedKeys') }"
                    :placeholder="t('machineTokens.field.allowedKeysPlaceholder')"
                    spellcheck="false"
                    autocomplete="off"
                />
                <span class="hint">{{ t('machineTokens.field.allowedKeysHint') }}</span>
                <span v-if="shown('allowedKeys')" class="field-error" role="alert">{{ shown('allowedKeys') }}</span>
            </label>

            <div v-if="wildcardWrite" class="warning" role="note" data-test="wildcard-warning">
                <Icon icon="material-symbols:warning-outline-rounded" width="15" height="15" class="warning-icon" />
                <span>{{ t('machineTokens.create.wildcardWarning') }}</span>
            </div>

            <label class="field" data-test="field-expires">
                <span class="label">{{ t('machineTokens.field.expiresInDays') }}</span>
                <input
                    v-model.number="expiresInDays"
                    type="number"
                    min="1"
                    :max="MAX_EXPIRES_IN_DAYS"
                    class="input input--short"
                    :class="{ 'input--error': shown('expiresInDays') }"
                />
                <span v-if="shown('expiresInDays')" class="field-error" role="alert">{{ shown('expiresInDays') }}</span>
            </label>

            <p v-if="submitError" class="field-error" role="alert">{{ submitError }}</p>

            <footer class="actions">
                <AppButton variant="ghost" :disabled="submitting" @click="onClose">{{ t('common.cancel') }}</AppButton>
                <AppButton type="submit" variant="primary" data-test="create-submit" :loading="submitting">
                    {{ t('machineTokens.create.submit') }}
                </AppButton>
            </footer>
        </form>

        <div v-else class="modal-body" data-test="result">
            <p class="label">{{ t('machineTokens.create.tokenLabel') }}</p>
            <div class="secret-row">
                <input
                    id="machine-token-plaintext"
                    type="text"
                    class="input mono"
                    :value="plaintext"
                    readonly
                    spellcheck="false"
                    autocomplete="off"
                    data-test="plaintext"
                    @click="($event.target as HTMLInputElement).select()"
                />
                <AppButton
                    variant="ghost"
                    size="sm"
                    data-test="copy"
                    :icon="copied ? 'material-symbols:check-rounded' : 'material-symbols:content-copy-outline-rounded'"
                    @click="copyToken"
                >
                    {{ copied ? t('machineTokens.create.copied') : t('machineTokens.create.copy') }}
                </AppButton>
            </div>
            <div class="warning" role="alert">
                <Icon icon="material-symbols:warning-outline-rounded" width="15" height="15" class="warning-icon" />
                <span>{{ t('machineTokens.create.onceWarning') }}</span>
            </div>
            <label class="check">
                <input v-model="acknowledged" type="checkbox" data-test="acknowledge" />
                <span>{{ t('machineTokens.create.acknowledge') }}</span>
            </label>
            <footer class="actions">
                <AppButton variant="primary" data-test="done" :disabled="!acknowledged" @click="onClose">
                    {{ t('machineTokens.create.done') }}
                </AppButton>
            </footer>
        </div>
    </AppModal>
</template>

<style scoped>
.modal-body {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
}
.body-text {
    margin: 0;
    font-size: 0.88rem;
    color: var(--text-muted);
    line-height: 1.55;
}
.field {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
}
.label {
    margin: 0;
    padding: 0;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-muted);
}
.input {
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-surface);
    color: var(--text);
    font: inherit;
    font-size: 0.88rem;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
}
.input:focus {
    outline: none;
    border-color: var(--accent);
}
.input--short {
    max-width: 8rem;
}
.input--error {
    border-color: var(--danger, #dc2626);
}
.mono {
    font-family: var(--font-mono, monospace);
}
.check {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.85rem;
    color: var(--text);
    cursor: pointer;
}
.check input {
    accent-color: var(--accent);
}
.muted,
.hint {
    font-size: 0.78rem;
    color: var(--text-muted);
}
.field-error {
    margin: 0;
    font-size: 0.78rem;
    color: var(--danger, #dc2626);
}
.warning {
    display: flex;
    align-items: flex-start;
    gap: 0.35rem;
    padding: 0.5rem 0.65rem;
    background: color-mix(in srgb, var(--warning, #d97706) 11%, var(--bg-surface));
    border: 1px solid color-mix(in srgb, var(--warning, #d97706) 35%, transparent);
    border-radius: var(--radius-sm);
    font-size: 0.82rem;
    color: var(--warning, #d97706);
    line-height: 1.45;
}
.warning-icon {
    flex-shrink: 0;
    margin-top: 0.1rem;
}
.secret-row {
    display: flex;
    gap: 0.4rem;
    align-items: stretch;
}
.actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-top: 0.25rem;
}
</style>
