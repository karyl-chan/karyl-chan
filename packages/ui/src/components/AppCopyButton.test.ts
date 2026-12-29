import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import AppCopyButton from './AppCopyButton.vue';
import { copyRefusal } from '../lib/copy';

let wrapper: VueWrapper | null = null;
const writeText = vi.fn<(text: string) => Promise<void>>();

function stubClipboard(): void {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
}

afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    document.body.innerHTML = '';
    writeText.mockReset();
    Reflect.deleteProperty(navigator, 'clipboard');
    vi.useRealTimers();
});

function render(props: Record<string, unknown> = {}) {
    wrapper = mount(AppCopyButton, { attachTo: document.body, props: { value: 'adp/12-schema', label: 'branch', ...props } });
    return wrapper;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function click(w: VueWrapper): Promise<void> {
    await w.find('button').trigger('click');
    await flushPromises();
    await nextFrame();
    await flushPromises();
}

const status = (w: VueWrapper) => w.find('[role="status"]');
const icon = (w: VueWrapper) => w.find('button svg');

describe('copyRefusal', () => {
    it('copies ordinary paths, branches and commits', () => {
        expect(copyRefusal('D:\\adp\\worktrees\\a b\\中文')).toBeNull();
        expect(copyRefusal('adp/12-schema')).toBeNull();
        expect(copyRefusal('a'.repeat(40))).toBeNull();
    });

    it('refuses nothing and control characters', () => {
        expect(copyRefusal('')).toBe('empty');
        expect(copyRefusal('/w/a\nrm -rf /')).toBe('control-characters');
        expect(copyRefusal('/w/\u001b[31ma')).toBe('control-characters');
        expect(copyRefusal('a\tb')).toBe('control-characters');
        expect(copyRefusal('a\u009bb')).toBe('control-characters');
        expect(copyRefusal('a\u007fb')).toBe('control-characters');
    });
});

describe('AppCopyButton', () => {
    it('is a quiet square icon button named after what it copies, with an empty status beside it', () => {
        const w = render();
        const button = w.find('button');
        expect(button.attributes('type')).toBe('button');
        expect(button.classes()).toEqual(expect.arrayContaining(['btn', 'btn-sm', 'btn-square', 'btn-quiet']));
        expect(button.attributes('aria-label')).toBe('Copy branch');
        expect(button.attributes('title')).toBe('Copy branch');
        expect(button.text()).toBe('');
        expect(icon(w).attributes('aria-hidden')).toBe('true');
        expect(status(w).exists()).toBe(true);
        expect(status(w).text()).toBe('');
    });

    it('takes the button name in another language', () => {
        const w = render({ buttonLabel: '複製分支' });
        expect(w.find('button').attributes('aria-label')).toBe('複製分支');
        expect(w.find('button').attributes('title')).toBe('複製分支');
    });

    it('copies the value, turns the icon into a check and says so', async () => {
        stubClipboard();
        writeText.mockResolvedValue(undefined);
        const w = render();
        const before = icon(w).html();
        await click(w);
        expect(writeText).toHaveBeenCalledWith('adp/12-schema');
        expect(status(w).text()).toBe('Copied');
        expect(icon(w).html()).not.toBe(before);
        expect(w.emitted('copied')).toEqual([['adp/12-schema']]);
    });

    it('clears the words and the check after 3 seconds', async () => {
        stubClipboard();
        writeText.mockResolvedValue(undefined);
        const w = render();
        const before = icon(w).html();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        await click(w);
        expect(status(w).text()).toBe('Copied');
        vi.advanceTimersByTime(2999);
        await flushPromises();
        expect(status(w).text()).toBe('Copied');
        vi.advanceTimersByTime(1);
        await flushPromises();
        expect(status(w).text()).toBe('');
        expect(icon(w).html()).toBe(before);
    });

    it('empties the status before saying the same words again, so they are announced again', async () => {
        stubClipboard();
        writeText.mockResolvedValue(undefined);
        const w = render();
        await click(w);
        expect(status(w).text()).toBe('Copied');
        await w.find('button').trigger('click');
        expect(status(w).text()).toBe('');
        await flushPromises();
        await nextFrame();
        await flushPromises();
        expect(status(w).text()).toBe('Copied');
    });

    it('does not copy a value with control characters and says why', async () => {
        stubClipboard();
        const w = render({ value: '/w/a\nrm -rf /' });
        const before = icon(w).html();
        await click(w);
        expect(writeText).not.toHaveBeenCalled();
        expect(status(w).text()).toBe('Not copied: it has control characters');
        expect(icon(w).html()).toBe(before);
        expect(w.emitted('copied')).toBeUndefined();
    });

    it('says there is nothing to copy for an empty value', async () => {
        stubClipboard();
        const w = render({ value: '' });
        await click(w);
        expect(writeText).not.toHaveBeenCalled();
        expect(status(w).text()).toBe('Nothing to copy');
    });

    it('says the copy failed when the clipboard refuses, or there is none', async () => {
        stubClipboard();
        writeText.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
        const w = render();
        await click(w);
        expect(status(w).text()).toBe('Could not copy. Select the text instead.');
        expect(w.emitted('copied')).toBeUndefined();

        Reflect.deleteProperty(navigator, 'clipboard');
        await click(w);
        expect(status(w).text()).toBe('Could not copy. Select the text instead.');
    });

    it('takes every message in another language', async () => {
        stubClipboard();
        writeText.mockResolvedValue(undefined);
        const w = render({
            copiedMessage: '已複製',
            failedMessage: '複製失敗，請手動選取文字',
            emptyMessage: '沒有可複製的內容',
            controlCharactersMessage: '內容含控制字元，沒有複製',
        });
        await click(w);
        expect(status(w).text()).toBe('已複製');
        await w.setProps({ value: 'a\u001bb' });
        await click(w);
        expect(status(w).text()).toBe('內容含控制字元，沒有複製');
        await w.setProps({ value: '' });
        await click(w);
        expect(status(w).text()).toBe('沒有可複製的內容');
        writeText.mockRejectedValue(new Error('no'));
        await w.setProps({ value: 'x' });
        await click(w);
        expect(status(w).text()).toBe('複製失敗，請手動選取文字');
    });
});
