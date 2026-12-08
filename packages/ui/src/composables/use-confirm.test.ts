import { describe, it, expect, afterEach } from 'vitest';
import { defineComponent, h, inject, nextTick, useId } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useConfirm } from './use-confirm';

afterEach(() => {
    document.body.innerHTML = '';
});

function dialog(title: string): HTMLDialogElement {
    const found = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog'))
        .find((d) => d.querySelector('.dialog-title')?.textContent?.includes(title));
    if (!found) throw new Error(`no dialog "${title}"`);
    return found;
}

function button(d: HTMLDialogElement, text: string): HTMLButtonElement {
    const found = Array.from(d.querySelectorAll<HTMLButtonElement>('.dialog-footer button'))
        .find((b) => b.textContent?.trim() === text);
    if (!found) throw new Error(`no button "${text}"`);
    return found;
}

describe('useConfirm', () => {
    it('opens its own dialog, resolves true on confirm and removes the dialog', async () => {
        const { confirm } = useConfirm();
        const answer = confirm({ title: 'Delete?', message: 'Gone for good.', confirmLabel: 'Delete', confirmVariant: 'danger' });
        await flushPromises();
        const d = dialog('Delete?');
        expect(d.open).toBe(true);
        expect(d.querySelector('.dialog-description')?.textContent).toBe('Gone for good.');
        expect(button(d, 'Delete').classList.contains('btn-danger')).toBe(true);

        button(d, 'Delete').click();
        await expect(answer).resolves.toBe(true);
        await flushPromises();
        expect(document.querySelector('dialog')).toBeNull();
    });

    it('resolves false on cancel and on Escape', async () => {
        const { confirm } = useConfirm();
        const cancelled = confirm({ title: 'A', message: 'a', cancelLabel: 'No' });
        await flushPromises();
        button(dialog('A'), 'No').click();
        await expect(cancelled).resolves.toBe(false);

        const escaped = confirm({ title: 'B', message: 'b' });
        await flushPromises();
        dialog('B').dispatchEvent(new Event('cancel', { cancelable: true }));
        await expect(escaped).resolves.toBe(false);
    });

    it('stacks two questions, each settling on its own', async () => {
        const { confirm } = useConfirm();
        const first = confirm({ title: 'First', message: '1' });
        const second = confirm({ title: 'Second', message: '2' });
        await flushPromises();
        expect(document.querySelectorAll('dialog[open]')).toHaveLength(2);

        button(dialog('Second'), 'OK').click();
        await expect(second).resolves.toBe(true);
        await flushPromises();
        expect(dialog('First').open).toBe(true);

        button(dialog('First'), 'Cancel').click();
        await expect(first).resolves.toBe(false);
    });

    it("renders in the caller's app, with ids of its own", async () => {
        let ask: ReturnType<typeof useConfirm>['confirm'] = () => Promise.resolve(false);
        let appId = '';
        const Caller = defineComponent({
            setup() {
                appId = useId();
                ask = useConfirm().confirm;
                return () => h('p', inject<string>('greeting'));
            }
        });
        const w = mount(Caller, { attachTo: document.body, global: { provide: { greeting: 'hi' } } });
        const answer = ask({ title: 'Ctx', message: 'm' });
        await nextTick();
        await flushPromises();
        const titleId = dialog('Ctx').getAttribute('aria-labelledby')!;
        expect(titleId).toMatch(/^karyl-confirm-/);
        expect(titleId).not.toBe(appId);
        button(dialog('Ctx'), 'OK').click();
        await expect(answer).resolves.toBe(true);
        w.unmount();
    });
});
