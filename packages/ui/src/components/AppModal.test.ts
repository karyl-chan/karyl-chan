import { describe, it, expect, afterEach } from 'vitest';
import { h, nextTick } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { vi } from 'vitest';
import { phone } from '../test-phone';
import { take } from '../test-dom';
import { drawer } from '@master/ui/behaviors/drawer.js';

// The drawer behavior needs a real browser (scroll snapping, IntersectionObserver); count its attachments instead.
vi.mock('@master/ui/behaviors/drawer.js', () => ({ drawer: vi.fn(() => vi.fn()) }));
import AppModal from './AppModal.vue';

// jsdom lacks the modal half of <dialog>; vitest.setup.ts stubs showModal / close.

const wrappers: VueWrapper[] = [];
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

function track<T extends VueWrapper>(w: T): T {
    wrappers.push(w);
    return w;
}

/** The dialog a test mounted (there is one), as a one-item tuple. */
function dialogs(): [HTMLDialogElement] {
    return take(document.querySelectorAll<HTMLDialogElement>('dialog.dialog'), 1);
}

function press(target: EventTarget, type: 'pointerdown' | 'click', x: number) {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: x }));
}

describe('AppModal', () => {
    it('opens and closes the native dialog from `visible`', async () => {
        const w = track(mount(AppModal, { attachTo: document.body, props: { visible: false, title: 'T' } }));
        await nextTick();
        const [dialog] = dialogs();
        expect(dialog.open).toBe(false);

        await w.setProps({ visible: true });
        await nextTick();
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('.dialog-title')?.textContent).toContain('T');

        await w.setProps({ visible: false });
        await flushPromises();
        expect(dialog.open).toBe(false);
        // The parts unmount once the dialog has left.
        expect(dialog.querySelector('.dialog-title')).toBeNull();
        // The caller closed it: no `close` event echoed back.
        expect(w.emitted('close')).toBeUndefined();
    });

    it('turns Escape (cancel) into a close event and keeps the dialog up', async () => {
        const w = track(mount(AppModal, { attachTo: document.body, props: { visible: true, title: 'T' } }));
        await nextTick();
        const [dialog] = dialogs();
        const cancel = new Event('cancel', { cancelable: true });
        dialog.dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        expect(w.emitted('close')).toHaveLength(1);
        expect(dialog.open).toBe(true);
    });

    it('closeOnEscape=false swallows Escape', async () => {
        const w = track(mount(AppModal, { attachTo: document.body, props: { visible: true, title: 'T', closeOnEscape: false } }));
        await nextTick();
        const cancel = new Event('cancel', { cancelable: true });
        dialogs()[0].dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        expect(w.emitted('close')).toBeUndefined();
    });

    it('closes on the backdrop only when the press starts and ends there', async () => {
        const w = track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'T' },
            slots: { default: () => h('p', { class: 'inner' }, 'Body') }
        }));
        await nextTick();
        const [dialog] = dialogs();
        // jsdom lays everything out at 0×0, so any positive point is outside the dialog's box.
        dialog.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 }) as DOMRect;
        const inner = dialog.querySelector('.inner')!;

        // A drag that starts inside and is released over the backdrop.
        press(inner, 'pointerdown', 150);
        press(dialog, 'click', 10);
        expect(w.emitted('close')).toBeUndefined();

        press(dialog, 'pointerdown', 10);
        press(dialog, 'click', 10);
        expect(w.emitted('close')).toHaveLength(1);

        await w.setProps({ closeOnBackdrop: false });
        press(dialog, 'pointerdown', 10);
        press(dialog, 'click', 10);
        expect(w.emitted('close')).toHaveLength(1);
    });

    it('re-opens when something else closed it while still visible', async () => {
        const w = track(mount(AppModal, { attachTo: document.body, props: { visible: true, title: 'T' } }));
        await nextTick();
        const [dialog] = dialogs();
        dialog.close();
        expect(w.emitted('close')).toHaveLength(1);
        await nextTick();
        expect(dialog.open).toBe(true);
    });

    it('stays open when it is shown again before the `close` event of its last closing arrives', async () => {
        const w = track(mount(AppModal, { attachTo: document.body, props: { visible: true, title: 'T' } }));
        await nextTick();
        const [dialog] = dialogs();
        // A browser fires `close` in a later task; the stub fires it at once.
        dialog.close = () => {
            dialog.removeAttribute('open');
            setTimeout(() => dialog.dispatchEvent(new Event('close')));
        };
        await w.setProps({ visible: false });
        await nextTick();
        expect(dialog.open).toBe(false);
        await w.setProps({ visible: true });
        await nextTick();
        expect(dialog.open).toBe(true);

        await new Promise((resolve) => setTimeout(resolve));
        expect(w.emitted('close')).toBeUndefined();
        expect(dialog.open).toBe(true);
    });

    it('labels the dialog by title, else by ariaLabel, and localizes the close button', async () => {
        const titled = track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'Settings', closeLabel: '關閉' }
        }));
        await nextTick();
        let [dialog] = dialogs();
        const labelledBy = dialog.getAttribute('aria-labelledby');
        expect(document.getElementById(labelledBy!)?.textContent).toContain('Settings');
        expect(dialog.hasAttribute('aria-label')).toBe(false);
        const closeButton = dialog.querySelector<HTMLButtonElement>('.dialog-close')!;
        expect(closeButton.getAttribute('aria-label')).toBe('關閉');
        closeButton.click();
        expect(titled.emitted('close')).toHaveLength(1);
        titled.unmount();
        wrappers.splice(wrappers.indexOf(titled), 1);

        track(mount(AppModal, { attachTo: document.body, props: { visible: true, ariaLabel: 'Image preview' } }));
        await nextTick();
        [dialog] = dialogs();
        expect(dialog.getAttribute('aria-label')).toBe('Image preview');
        expect(dialog.hasAttribute('aria-labelledby')).toBe(false);
        expect(dialog.querySelector('.dialog-close')).toBeNull();
    });

    it('renders body and footer only when given', async () => {
        track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'T', size: 'lg' },
            slots: { footer: () => h('button', 'OK') }
        }));
        await nextTick();
        const [dialog] = dialogs();
        expect(dialog.classList.contains('dialog-lg')).toBe(true);
        expect(dialog.querySelector('.dialog-body')).toBeNull();
        expect(dialog.querySelector('.dialog-footer')?.textContent).toBe('OK');
    });

    it('is a swipeable sheet with a grab handle on a phone', async () => {
        phone();
        const w = track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'T' },
            slots: { default: () => h('p', 'Body') }
        }));
        await nextTick();
        const [dialog] = dialogs();
        expect([...dialog.classList]).toEqual(['dialog', 'dialog-sheet', 'dialog-swipe']);
        expect(dialog.getAttribute('closedby')).toBe('any');
        const panel = dialog.querySelector('.dialog-panel')!;
        expect(panel.firstElementChild?.classList.contains('dialog-handle')).toBe(true);
        expect(panel.querySelector('.dialog-body')?.textContent).toBe('Body');

        await w.setProps({ closeOnBackdrop: false });
        expect(dialog.getAttribute('closedby')).toBe('closerequest');
    });

    it('puts the sheet back at its open rest after the drawer behavior has moved it, when it opens', async () => {
        phone();
        track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'T' },
            slots: { default: () => h('p', 'Body') }
        }));
        await nextTick();
        const [dialog] = dialogs();
        const scrollTo = vi.fn();
        dialog.scrollTo = scrollTo as unknown as HTMLDialogElement['scrollTo'];
        dialog.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
        expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    });

    it('attaches the drawer behavior afresh each time the sheet closes', async () => {
        phone();
        const attach = vi.mocked(drawer);
        attach.mockClear();
        track(mount(AppModal, {
            attachTo: document.body,
            props: { visible: true, title: 'T' }
        }));
        await nextTick();
        const [dialog] = dialogs();
        expect(attach).toHaveBeenCalledTimes(1);
        const first = attach.mock.results[0]!.value as ReturnType<typeof vi.fn>;

        dialog.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }));
        expect(first).toHaveBeenCalledTimes(1);
        expect(attach).toHaveBeenCalledTimes(2);

        // The handler is attached once again, not twice: one more close attaches it once more.
        dialog.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }));
        expect(attach).toHaveBeenCalledTimes(3);
    });
});
