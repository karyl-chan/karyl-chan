<script setup lang="ts">
/**
 * AppConfirmDialog — a yes/no question on a small Master UI dialog (`dialog-sm`).
 *
 * The message is the dialog's description, and the actions sit in the footer with the confirming one
 * last: `btn btn-primary`, or `btn btn-primary btn-danger` for a destructive one. While `loading` the
 * confirming button is busy (`aria-busy`, Master UI draws the spinner) and the dialog cannot be dismissed.
 *
 * Labels are props with English defaults; this component does not depend on vue-i18n.
 */
import AppModal from './AppModal.vue';
import Stack from './Stack.vue';

withDefaults(defineProps<{
    visible: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    /** `danger` marks a destructive confirmation. */
    confirmVariant?: 'primary' | 'danger';
    loading?: boolean;
    /** Error shown under the message. */
    error?: string;
    /** Extra status line, e.g. "Progress: 3 / 10" for batch operations. */
    progress?: string;
    cancelLabel?: string;
    /** Label of the confirming button while `loading`. */
    loadingLabel?: string;
    /** Accessible name of the header's close button. */
    closeLabel?: string;
}>(), {
    confirmVariant: 'primary',
    loading: false,
    error: undefined,
    progress: undefined,
    cancelLabel: 'Cancel',
    loadingLabel: 'Loading…',
    closeLabel: 'Close'
});

const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'confirm'): void;
}>();
</script>

<template>
    <AppModal
        :visible="visible"
        :title="title"
        :description="message"
        :close-label="closeLabel"
        :close-on-backdrop="!loading"
        :close-on-escape="!loading"
        size="sm"
        @close="loading || emit('close')"
    >
        <template v-if="progress || error" #default>
            <Stack gap="sm">
                <p v-if="progress" class="confirm-progress">{{ progress }}</p>
                <div v-if="error" class="alert alert-danger" role="alert">
                    <div class="alert-body">
                        <p class="alert-description">{{ error }}</p>
                    </div>
                </div>
            </Stack>
        </template>
        <template #footer>
            <button type="button" class="btn" :disabled="loading" @click="emit('close')">
                {{ cancelLabel }}
            </button>
            <button
                type="button"
                :class="['btn', 'btn-primary', { 'btn-danger': confirmVariant === 'danger' }]"
                :aria-busy="loading || undefined"
                :disabled="loading"
                @click="emit('confirm')"
            >
                {{ loading ? loadingLabel : confirmLabel }}
            </button>
        </template>
    </AppModal>
</template>

<style scoped>
.confirm-progress {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-size-secondary);
    font-variant-numeric: tabular-nums;
}
</style>
