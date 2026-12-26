/**
 * The machine tokens page (ADR 0005): lists tokens by name, prefix, scopes,
 * keys, expiry and last use; issues one through the modal, which shows the
 * plaintext once; revokes one only after a confirm.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import type { MachineTokenView } from '../../../api/machine-tokens';

const api = vi.hoisted(() => ({
    listMachineTokens: vi.fn(),
    createMachineToken: vi.fn(),
    revokeMachineToken: vi.fn(),
}));
vi.mock('../../../api/machine-tokens', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../api/machine-tokens')>()),
    ...api,
}));
const confirmMock = vi.hoisted(() => vi.fn());
vi.mock('@karyl-chan/ui', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@karyl-chan/ui')>()),
    useConfirm: () => ({ confirm: confirmMock }),
}));

import MachineTokensPage from './MachineTokensPage.vue';
import { keyI18n, stubMatchMedia } from '../behaviors/behavior-test-support';

const i18n = keyI18n();
const mounted: VueWrapper[] = [];
afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});
beforeAll(stubMatchMedia);

const PLAINTEXT = 'kcm_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';

function token(overrides: Partial<MachineTokenView> = {}): MachineTokenView {
    return {
        id: 1,
        name: 'agent-local',
        displayPrefix: 'kcm_abcd',
        scopes: ['provision.read', 'provision.write'],
        allowedKeys: ['karyl-radio'],
        createdBy: 'owner',
        createdAt: '2026-12-01T00:00:00.000Z',
        expiresAt: '2027-03-01T00:00:00.000Z',
        lastUsedAt: null,
        lastUsedIp: null,
        revokedAt: null,
        status: 'active',
        ...overrides,
    };
}

beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((fn) => fn.mockReset());
    confirmMock.mockReset();
    api.listMachineTokens.mockResolvedValue([token()]);
});

async function mountPage(): Promise<VueWrapper> {
    const wrapper = mount(MachineTokensPage, {
        global: { plugins: [i18n] },
        attachTo: document.body,
    });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
}

/** The modal teleports to body. */
const q = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel);

async function setInput(sel: string, value: string) {
    const el = q<HTMLInputElement>(sel)!;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await flushPromises();
}

describe('MachineTokensPage', () => {
    it('lists name, prefix, scopes, keys, expiry and last use — never a plaintext', async () => {
        api.listMachineTokens.mockResolvedValue([
            token({ lastUsedAt: '2026-12-10T00:00:00.000Z', lastUsedIp: '10.0.0.5' }),
            token({ id: 2, name: 'ci-radio', displayPrefix: 'kcm_zzzz', status: 'revoked', revokedAt: '2026-12-11T00:00:00.000Z' }),
        ]);
        const wrapper = await mountPage();
        const rows = wrapper.findAll('[data-test="token-row"]');
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain('agent-local');
        expect(rows[0].find('[data-test="prefix"]').text()).toContain('kcm_abcd');
        expect(rows[0].find('[data-test="scopes"]').text()).toContain('provision.write');
        expect(rows[0].find('[data-test="keys"]').text()).toContain('karyl-radio');
        expect(rows[0].find('[data-test="expires"]').text()).not.toBe('');
        expect(rows[0].find('[data-test="last-used"]').text()).toContain('10.0.0.5');
        expect(rows[0].find('[data-test="revoke"]').exists()).toBe(true);
        // a revoked token can't be revoked again
        expect(rows[1].find('[data-test="status"]').text()).toContain('machineTokens.status.revoked');
        expect(rows[1].find('[data-test="revoke"]').exists()).toBe(false);
    });

    it('says when there are none', async () => {
        api.listMachineTokens.mockResolvedValue([]);
        const wrapper = await mountPage();
        expect(wrapper.find('[data-test="empty"]').exists()).toBe(true);
    });

    it('issues a token and shows its plaintext once, in the modal only', async () => {
        api.createMachineToken.mockResolvedValue({
            token: token({ id: 3, name: 'ci-radio', displayPrefix: PLAINTEXT.slice(0, 8) }),
            plaintext: PLAINTEXT,
        });
        const wrapper = await mountPage();
        await wrapper.find('[data-test="create"]').trigger('click');
        await flushPromises();
        await setInput('[data-test="field-name"] input', 'ci-radio');
        await setInput('[data-test="field-keys"] input', 'karyl-radio, karyl-reminder');
        q('[data-test="create-form"]')!.dispatchEvent(new Event('submit'));
        await flushPromises();

        expect(api.createMachineToken).toHaveBeenCalledWith({
            name: 'ci-radio',
            scopes: ['provision.read'],
            allowedKeys: ['karyl-radio', 'karyl-reminder'],
            expiresInDays: 90,
        });
        expect(q<HTMLInputElement>('[data-test="plaintext"]')!.value).toBe(PLAINTEXT);
        // the list shows the prefix, not the plaintext
        expect(wrapper.findAll('[data-test="token-row"]')).toHaveLength(2);
        expect(wrapper.find('.list').text()).not.toContain(PLAINTEXT);

        // closing needs the acknowledgement, and the plaintext is gone afterwards
        const done = q<HTMLButtonElement>('[data-test="done"]')!;
        expect(done.disabled).toBe(true);
        const ack = q<HTMLInputElement>('[data-test="acknowledge"]')!;
        ack.checked = true;
        ack.dispatchEvent(new Event('change'));
        await flushPromises();
        q<HTMLButtonElement>('[data-test="done"]')!.click();
        await flushPromises();
        expect(document.body.innerHTML).not.toContain(PLAINTEXT);
    });

    it('checks the form before sending', async () => {
        const wrapper = await mountPage();
        await wrapper.find('[data-test="create"]').trigger('click');
        await flushPromises();
        await setInput('[data-test="field-name"] input', 'bad name!');
        await setInput('[data-test="field-keys"] input', 'Not_A_Key');
        q('[data-test="create-form"]')!.dispatchEvent(new Event('submit'));
        await flushPromises();
        expect(api.createMachineToken).not.toHaveBeenCalled();
        expect(document.body.textContent).toContain('machineTokens.error.name');
        expect(document.body.textContent).toContain('machineTokens.error.allowedKeys');
    });

    it('warns when * is given write access', async () => {
        const wrapper = await mountPage();
        await wrapper.find('[data-test="create"]').trigger('click');
        await flushPromises();
        await setInput('[data-test="field-keys"] input', '*');
        expect(q('[data-test="wildcard-warning"]')).toBeNull();
        const write = q<HTMLInputElement>('[data-test="scope-provision.write"]')!;
        write.checked = true;
        write.dispatchEvent(new Event('change'));
        await flushPromises();
        expect(q('[data-test="wildcard-warning"]')).not.toBeNull();
    });

    it('revokes a token only after the confirm', async () => {
        api.revokeMachineToken.mockResolvedValue(token({ status: 'revoked', revokedAt: '2026-12-12T00:00:00.000Z' }));
        confirmMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        const wrapper = await mountPage();
        await wrapper.find('[data-test="revoke"]').trigger('click');
        await flushPromises();
        expect(confirmMock).toHaveBeenCalledTimes(1);
        expect(api.revokeMachineToken).not.toHaveBeenCalled();
        await wrapper.find('[data-test="revoke"]').trigger('click');
        await flushPromises();
        expect(api.revokeMachineToken).toHaveBeenCalledWith(1);
        const row = wrapper.find('[data-test="token-row"]');
        expect(row.find('[data-test="status"]').text()).toContain('machineTokens.status.revoked');
        expect(row.find('[data-test="revoke"]').exists()).toBe(false);
    });
});
