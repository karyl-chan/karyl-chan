<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Icon } from '@iconify/vue';
import { AppButton, useConfirm, useToastStore } from '@karyl-chan/ui';
import {
    listMachineTokens,
    revokeMachineToken,
    type MachineTokenView,
} from '../../../api/machine-tokens';
import CreateMachineTokenModal from './CreateMachineTokenModal.vue';

/**
 * Machine tokens (ADR 0005): the identities an agent or CI uses on the
 * provisioning API (/api/provision/*), never the admin API. Owner only
 * (router meta and the API); shown only while PROVISION_API_ENABLED is on.
 * A new token's plaintext is shown once, in the create modal; the list
 * keeps only its first 8 characters.
 */

const { t, locale } = useI18n();
const { confirm } = useConfirm();
const toast = useToastStore();

const tokens = ref<MachineTokenView[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
const creating = ref(false);

async function load() {
    loading.value = true;
    error.value = null;
    try {
        tokens.value = await listMachineTokens();
    } catch (err) {
        error.value = err instanceof Error ? err.message : String(err);
    } finally {
        loading.value = false;
    }
}
onMounted(load);

function onCreated(token: MachineTokenView) {
    tokens.value = [token, ...tokens.value];
}

async function revoke(token: MachineTokenView) {
    const ok = await confirm({
        title: t('machineTokens.revokeTitle'),
        message: t('machineTokens.revokeMessage', { name: token.name, prefix: token.displayPrefix }),
        confirmLabel: t('machineTokens.revoke'),
        confirmVariant: 'danger',
        cancelLabel: t('common.cancel'),
    });
    if (!ok) return;
    try {
        const saved = await revokeMachineToken(token.id);
        tokens.value = tokens.value.map((x) => (x.id === saved.id ? saved : x));
        toast.show(t('machineTokens.revoked', { name: saved.name }), 'success');
    } catch (err) {
        toast.show(err instanceof Error ? err.message : String(err));
    }
}

function when(iso: string | null): string {
    return iso ? new Date(iso).toLocaleString(locale.value) : t('machineTokens.never');
}
</script>

<template>
    <div class="page">
        <header class="page-head">
            <div class="page-head-text">
                <h1 class="title">{{ t('machineTokens.title') }}</h1>
                <p class="subtitle">{{ t('machineTokens.subtitle') }}</p>
            </div>
            <AppButton size="sm" icon="material-symbols:add-rounded" data-test="create" @click="creating = true">
                {{ t('machineTokens.create.button') }}
            </AppButton>
        </header>

        <div v-if="error" class="error-banner" role="alert">
            <span>{{ error }}</span>
            <AppButton size="sm" variant="ghost" @click="load">{{ t('common.refresh') }}</AppButton>
        </div>
        <p v-else-if="loading && tokens.length === 0" class="muted center">{{ t('common.loading') }}</p>
        <p v-else-if="tokens.length === 0" class="muted center" data-test="empty">{{ t('machineTokens.empty') }}</p>

        <ul class="list">
            <li
                v-for="token in tokens"
                :key="token.id"
                class="panel"
                :class="{ 'panel--inactive': token.status !== 'active' }"
                data-test="token-row"
            >
                <div class="row-head">
                    <Icon icon="material-symbols:smart-toy-outline-rounded" width="18" height="18" class="row-icon" aria-hidden="true" />
                    <span class="name">{{ token.name }}</span>
                    <code class="prefix" data-test="prefix">{{ token.displayPrefix }}…</code>
                    <span class="status" :class="`status--${token.status}`" data-test="status">
                        {{ t(`machineTokens.status.${token.status}`) }}
                    </span>
                    <span class="spacer" />
                    <AppButton
                        v-if="token.status !== 'revoked'"
                        size="sm"
                        variant="ghost"
                        data-test="revoke"
                        @click="revoke(token)"
                    >
                        {{ t('machineTokens.revoke') }}
                    </AppButton>
                </div>
                <dl class="details">
                    <dt>{{ t('machineTokens.field.scopes') }}</dt>
                    <dd data-test="scopes"><code v-for="s in token.scopes" :key="s" class="chip">{{ s }}</code></dd>
                    <dt>{{ t('machineTokens.field.allowedKeys') }}</dt>
                    <dd data-test="keys"><code v-for="k in token.allowedKeys" :key="k" class="chip">{{ k }}</code></dd>
                    <dt>{{ t('machineTokens.field.expiresAt') }}</dt>
                    <dd data-test="expires">{{ when(token.expiresAt) }}</dd>
                    <dt>{{ t('machineTokens.field.lastUsed') }}</dt>
                    <dd data-test="last-used">
                        {{ when(token.lastUsedAt) }}
                        <span v-if="token.lastUsedIp" class="muted mono">({{ token.lastUsedIp }})</span>
                    </dd>
                    <template v-if="token.revokedAt">
                        <dt>{{ t('machineTokens.field.revokedAt') }}</dt>
                        <dd>{{ when(token.revokedAt) }}</dd>
                    </template>
                </dl>
            </li>
        </ul>

        <CreateMachineTokenModal :visible="creating" @close="creating = false" @created="onCreated" />
    </div>
</template>

<style scoped>
.page {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding: 0.75rem;
    height: 100%;
    overflow-y: auto;
}
.page-head { display: flex; align-items: flex-start; gap: 0.5rem; flex-wrap: wrap; }
.page-head-text { flex: 1; min-width: 12rem; }
.title { margin: 0; font-size: 1.1rem; color: var(--text-strong); }
.subtitle { margin: 0.2rem 0 0; color: var(--text-muted); font-size: 0.83rem; line-height: 1.6; }
.panel {
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-surface, var(--bg-page));
    list-style: none;
}
.panel--inactive { opacity: 0.7; }
.list { display: flex; flex-direction: column; gap: 0.5rem; margin: 0; padding: 0; }
.row-head { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.row-icon { color: var(--text-muted); }
.name { font-weight: 600; color: var(--text-strong); }
.prefix { font-size: 0.8rem; color: var(--text-muted); }
.status {
    font-size: 0.72rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--text-muted);
}
.status--active {
    color: var(--success, #16a34a);
    border-color: color-mix(in srgb, var(--success, #16a34a) 35%, transparent);
}
.status--revoked {
    color: var(--danger, #dc2626);
    border-color: color-mix(in srgb, var(--danger, #dc2626) 35%, transparent);
}
.spacer { flex: 1; }
.details {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.35rem 0.75rem;
    margin: 0.5rem 0 0;
    font-size: 0.85rem;
}
dt { color: var(--text-muted); }
dd { margin: 0; min-width: 0; overflow-wrap: anywhere; display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center; }
.chip {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.78rem;
    padding: 0 0.35rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
}
.mono { font-family: var(--font-mono, ui-monospace, monospace); font-size: 0.8rem; }
.error-banner { display: flex; align-items: center; gap: 0.5rem; color: var(--danger); font-size: 0.9rem; }
.muted { color: var(--text-muted); }
.center { padding: 1rem; text-align: center; }
</style>
