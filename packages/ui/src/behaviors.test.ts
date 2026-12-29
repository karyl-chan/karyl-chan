import { afterEach, describe, expect, it } from 'vitest';
import { follow } from './behaviors';

/**
 * A scroll area with a layout jsdom does not have: its content and view heights are set by the test, and its
 * `scrollTop` is clamped to the end the way a browser clamps it.
 */
function scrollArea(content: number, view: number) {
    const root = document.createElement('div');
    root.className = 'scroll-area';
    const button = document.createElement('button');
    button.className = 'scroll-area-latest';
    button.hidden = true;
    root.append(document.createElement('p'), button);
    document.body.append(root);

    const size = { content, view };
    let top = 0;
    const clamp = () => {
        top = Math.max(0, Math.min(top, size.content - size.view));
    };
    Object.defineProperties(root, {
        scrollHeight: { configurable: true, get: () => size.content },
        clientHeight: { configurable: true, get: () => size.view },
        scrollTop: {
            configurable: true,
            get: () => top,
            set: (next: number) => {
                top = next;
                clamp();
            }
        }
    });

    return {
        root,
        button,
        /** The view grows or shrinks; the browser clamps where it stands and tells the region it scrolled. */
        resizeView(next: number) {
            const before = top;
            size.view = next;
            clamp();
            if (top !== before) root.dispatchEvent(new Event('scroll'));
        },
        /** The reader scrolls to `next`. */
        scrollTo(next: number) {
            top = next;
            clamp();
            root.dispatchEvent(new Event('scroll'));
        }
    };
}

describe('follow (Master UI behavior, re-exported from @karyl-chan/ui/behaviors)', () => {
    let detach: (() => void) | null = null;
    afterEach(() => {
        detach?.();
        detach = null;
        document.body.replaceChildren();
    });

    it('keeps following when the region itself grows taller while at the end', () => {
        const area = scrollArea(1000, 297);
        const handle = follow(area.root);
        detach = handle;
        expect(area.root.scrollTop).toBe(703);
        expect(handle.value).toBe(true);

        // A bar beside the region goes away: the view grows by 41px and the browser pulls scrollTop back.
        area.resizeView(338);
        expect(area.root.scrollTop).toBe(662);

        expect(handle.value).toBe(true);
        expect(area.button.hidden).toBe(true);
    });

    it('stops following when the reader scrolls toward the start', () => {
        const area = scrollArea(1000, 297);
        const handle = follow(area.root);
        detach = handle;

        area.scrollTo(400);

        expect(handle.value).toBe(false);
        expect(area.button.hidden).toBe(false);
    });

    it('stops following when the reader scrolls toward the start after the region grew', () => {
        const area = scrollArea(1000, 297);
        const handle = follow(area.root);
        detach = handle;
        area.resizeView(338);

        area.scrollTo(500);

        expect(handle.value).toBe(false);
        expect(area.button.hidden).toBe(false);
    });
});
