import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { mount, type VueWrapper } from '@vue/test-utils';
import AppToast from './AppToast.vue';
import { useToastStore, DEFAULT_TOAST_DURATION } from '../stores/toastStore';
import { take } from '../test-dom';

let wrapper: VueWrapper | null = null;

beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
});
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.useRealTimers();
    document.body.innerHTML = '';
});

describe('useToastStore', () => {
    it('keeps the legacy show(message, type?) signature and defaults', () => {
        const store = useToastStore();
        store.show('boom');
        expect(store.items[0]).toMatchObject({ message: 'boom', type: 'error', duration: DEFAULT_TOAST_DURATION });

        vi.advanceTimersByTime(DEFAULT_TOAST_DURATION - 1);
        expect(store.items).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(store.items).toHaveLength(0);
    });

    it('accepts success/warn types and a custom duration', () => {
        const store = useToastStore();
        store.show('saved', 'success', { duration: 1000 });
        store.show('careful', 'warn');
        expect(store.items.map((t) => t.type)).toEqual(['success', 'warn']);

        vi.advanceTimersByTime(1000);
        expect(store.items.map((t) => t.message)).toEqual(['careful']);
    });

    it('duration 0 is sticky until dismissed; show() returns the id', () => {
        const store = useToastStore();
        const id = store.show('stays', 'info', { duration: 0 });
        vi.advanceTimersByTime(60_000);
        expect(store.items).toHaveLength(1);
        store.dismiss(id);
        expect(store.items).toHaveLength(0);
    });
});

describe('AppToast', () => {
    async function render() {
        wrapper = mount(AppToast, { attachTo: document.body });
        await nextTick();
    }
    const items = <N extends number>(count: N) => take(document.querySelectorAll<HTMLDialogElement>('.toast-region .toast'), count);

    it('shows the region as a manual popover live region', async () => {
        await render();
        const region = document.querySelector<HTMLElement>('.toast-region')!;
        expect(region.getAttribute('popover')).toBe('manual');
        expect(region.getAttribute('aria-live')).toBe('polite');
        expect(region.getAttribute('aria-label')).toBe('Notifications');
        expect(region.hasAttribute('data-popover-open')).toBe(true);
    });

    it('makes error/warn assertive alerts and tones each toast', async () => {
        await render();
        const store = useToastStore();
        store.show('e', 'error');
        store.show('w', 'warn');
        store.show('i', 'info');
        store.show('s', 'success');
        await nextTick();

        const [e, w, i, s] = items(4);
        expect(e.getAttribute('role')).toBe('alert');
        expect(w.getAttribute('role')).toBe('alert');
        expect(i.hasAttribute('role')).toBe(false);
        expect(i.open).toBe(true);
        expect(e.classList.contains('toast-danger')).toBe(true);
        expect(w.classList.contains('toast-warning')).toBe(true);
        expect(i.classList.contains('toast-info')).toBe(true);
        expect(s.classList.contains('toast-success')).toBe(true);
        expect(s.querySelector('.toast-description')?.textContent).toBe('s');
    });

    it('a click dismisses a timed toast', async () => {
        await render();
        const store = useToastStore();
        store.show('timed', 'info');
        await nextTick();
        items(1)[0].click();
        await nextTick();
        expect(store.items).toHaveLength(0);
    });

    it('takes a toast that was flicked away out of the store, a sticky one too, once it has left', async () => {
        await render();
        const store = useToastStore();
        store.show('stays', 'info', { duration: 0 });
        store.show('flicked', 'info', { duration: 0 });
        await nextTick();
        const [, flicked] = items(2);
        let left = () => {};
        const finished = new Promise<void>((resolve) => { left = resolve; });
        flicked.getAnimations = () => [{ finished } as unknown as Animation];

        // Master UI's toast behavior closes the toast it carried away.
        flicked.close();
        await nextTick();
        expect(store.items).toHaveLength(2);
        left();
        await vi.waitFor(() => expect(store.items.map((t) => t.message)).toEqual(['stays']));
    });

    it('renders a close button only for sticky toasts and ignores body clicks on them', async () => {
        await render();
        const store = useToastStore();
        store.show('timed', 'info');
        store.show('sticky', 'warn', { duration: 0 });
        await nextTick();

        const [timed, sticky] = items(2);
        expect(timed.querySelector('.toast-close')).toBeNull();
        const close = sticky.querySelector<HTMLButtonElement>('.toast-close');
        expect(close?.getAttribute('aria-label')).toBe('Dismiss');

        sticky.click();
        await nextTick();
        expect(store.items.map((t) => t.message)).toContain('sticky');

        close!.click();
        await nextTick();
        expect(store.items.map((t) => t.message)).not.toContain('sticky');
    });
});
