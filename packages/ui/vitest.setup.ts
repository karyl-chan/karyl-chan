// Browser APIs jsdom doesn't implement but the components touch at
// mount time. Kept minimal; individual specs override when they need
// different behaviour (e.g. a mobile viewport).

if (typeof window.matchMedia !== 'function') {
    // Desktop by default — `useBreakpoint()` reads `(max-width: 768px)`.
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia;
}

if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    } as unknown as typeof ResizeObserver;
}

// jsdom has `<dialog>` but not its modal methods, and no popover API. These stubs keep the `open` attribute,
// the `close` / `toggle` events and a `data-popover-open` marker (read by lib/top-layer.ts) in step, which is
// all the components observe.
const dialogProto = window.HTMLDialogElement?.prototype as HTMLDialogElement | undefined;
if (dialogProto && typeof dialogProto.showModal !== 'function') {
    dialogProto.showModal = function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
        this.setAttribute('data-modal', '');
    };
    dialogProto.show = function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
    };
    dialogProto.close = function (this: HTMLDialogElement, returnValue?: string) {
        if (!this.hasAttribute('open')) return;
        this.removeAttribute('open');
        this.removeAttribute('data-modal');
        if (returnValue !== undefined) this.returnValue = returnValue;
        this.dispatchEvent(new Event('close'));
    };
}

const elementProto = window.HTMLElement.prototype as HTMLElement;
if (typeof elementProto.showPopover !== 'function') {
    const toggle = (el: HTMLElement, open: boolean) => {
        if (el.hasAttribute('data-popover-open') === open) return;
        el.toggleAttribute('data-popover-open', open);
        const event = new Event('toggle') as Event & { oldState: string; newState: string };
        Object.assign(event, { oldState: open ? 'closed' : 'open', newState: open ? 'open' : 'closed' });
        el.dispatchEvent(event);
    };
    elementProto.showPopover = function (this: HTMLElement) {
        toggle(this, true);
    };
    elementProto.hidePopover = function (this: HTMLElement) {
        toggle(this, false);
    };
    elementProto.togglePopover = function (this: HTMLElement, force?: boolean | { force?: boolean }) {
        const next = typeof force === 'boolean' ? force : (force?.force ?? !this.hasAttribute('data-popover-open'));
        toggle(this, next);
        return next;
    };
}

// Master UI's listbox behaviors scroll the active option into view.
if (typeof window.HTMLElement.prototype.scrollIntoView !== 'function') {
    window.HTMLElement.prototype.scrollIntoView = function () {};
}
