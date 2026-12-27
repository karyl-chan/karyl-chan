<script setup lang="ts">
/**
 * AppConfirmDialog — a yes/no question on a small Master UI dialog (`dialog-sm`), a `role="alertdialog"` as its
 * contract writes a confirmation.
 *
 * The message is the dialog's description, read when it opens, and the actions sit in the footer with the confirming one
 * last: `btn btn-primary`, or `btn btn-primary btn-danger` for a destructive one. While `loading` the
 * confirming button is busy (`aria-busy`, a spinner beside its label): it keeps its face and the focus but
 * confirms nothing more, and the dialog cannot be dismissed.
 *
 * Labels are props with English defaults; this component does not depend on vue-i18n.
 */
import AlertCircleIcon from '@master/icons-vue/native/16/soft/alert-circle';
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
        role="alertdialog"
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
                <p v-if="progress" class="dialog-description confirm-progress">{{ progress }}</p>
                <div v-if="error" class="alert alert-danger" role="alert">
                    <AlertCircleIcon class="icon alert-icon" aria-hidden="true" />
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
                @click="loading || emit('confirm')"
            >
                <span v-if="loading" class="spinner spinner-inline" aria-hidden="true"></span>
                {{ loading ? loadingLabel : confirmLabel }}
            </button>
        </template>
    </AppModal>
</template>

<style scoped>
/* The count changes in place: figures of one width keep the line still. */
.confirm-progress {
    font-variant-numeric: tabular-nums;
}
</style>
