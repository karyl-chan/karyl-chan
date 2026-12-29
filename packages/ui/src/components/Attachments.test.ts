import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import AppPendingFiles from './AppPendingFiles.vue';
import AppAttachmentList, { type AttachmentItem } from './AppAttachmentList.vue';
import { formatFileSize, isPreviewableImage } from '../lib/files';
import * as entry from '../index';

const wrappers: VueWrapper[] = [];
let created: string[];
let revoked: string[];

beforeEach(() => {
    created = [];
    revoked = [];
    let n = 0;
    URL.createObjectURL = vi.fn(() => {
        const url = `blob:test/${++n}`;
        created.push(url);
        return url;
    });
    URL.revokeObjectURL = vi.fn((url: string) => {
        revoked.push(url);
    });
});
afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    document.body.innerHTML = '';
});

function file(name: string, type: string, bytes = 10): File {
    return new File([new Uint8Array(bytes)], name, { type });
}

function lightbox(): HTMLDialogElement | null {
    return document.body.querySelector('dialog.karyl-image-lightbox');
}

describe('entry point', () => {
    it('exports the attachment components and helpers', () => {
        expect(entry.AppPendingFiles).toBe(AppPendingFiles);
        expect(entry.AppAttachmentList).toBe(AppAttachmentList);
        expect(entry.AppImageLightbox).toBeDefined();
        expect(entry.formatFileSize).toBe(formatFileSize);
        expect(entry.isPreviewableImage).toBe(isPreviewableImage);
    });
});

describe('formatFileSize', () => {
    it('says bytes, KB, MB and GB', () => {
        expect(formatFileSize(512)).toBe('512 B');
        expect(formatFileSize(3482)).toBe('3.4 KB');
        expect(formatFileSize(120 * 1024)).toBe('120 KB');
        expect(formatFileSize(4.2 * 1024 * 1024)).toBe('4.2 MB');
        expect(formatFileSize(1.1 * 1024 ** 3)).toBe('1.1 GB');
    });
});

describe('AppPendingFiles', () => {
    function render(props: { files: File[] } & Record<string, unknown>) {
        const w = mount(AppPendingFiles, { attachTo: document.body, props });
        wrappers.push(w);
        return w;
    }

    it('renders nothing without files', () => {
        const w = render({ files: [] });
        expect(w.find('ul').exists()).toBe(false);
    });

    it('shows an image as a thumbnail and another file by name and size, each with a named remove button', async () => {
        const w = render({ files: [file('shot.png', 'image/png'), file('notes.txt', 'text/plain', 2048)], class: 'composer-attachments' });
        const list = w.get('ul');
        expect(list.classes()).toContain('composer-attachments');
        expect(list.attributes('aria-label')).toBe('Files to attach');
        const items = list.findAll('li');
        expect(items).toHaveLength(2);

        const thumb = items[0]!.get('button[aria-label="View image shot.png"] img');
        expect(thumb.attributes('src')).toBe('blob:test/1');
        expect(thumb.attributes('alt')).toBe('shot.png');

        expect(items[1]!.find('img').exists()).toBe(false);
        expect(items[1]!.text()).toContain('notes.txt');
        expect(items[1]!.text()).toContain('2.0 KB');

        const remove = items[1]!.get('button[aria-label="Remove notes.txt"]');
        expect(remove.element.tagName).toBe('BUTTON');
        expect(remove.attributes('type')).toBe('button');
        await remove.trigger('click');
        expect(w.emitted('remove')).toEqual([[1]]);
        // Only the image got an object URL.
        expect(created).toEqual(['blob:test/1']);
    });

    it('takes its own labels', () => {
        const w = render({
            files: [file('a.png', 'image/png')],
            label: '要附上的檔案',
            viewLabel: (n: string) => `查看圖片 ${n}`,
            removeLabel: (n: string) => `移除 ${n}`
        });
        expect(w.get('ul').attributes('aria-label')).toBe('要附上的檔案');
        expect(w.find('button[aria-label="查看圖片 a.png"]').exists()).toBe(true);
        expect(w.find('button[aria-label="移除 a.png"]').exists()).toBe(true);
    });

    it('disables the remove buttons while disabled', () => {
        const w = render({ files: [file('a.txt', 'text/plain')], disabled: true });
        expect(w.get('button[aria-label="Remove a.txt"]').attributes('disabled')).toBeDefined();
    });

    it('revokes the object URL of a file that leaves, replaced or spliced, and the rest on unmount', async () => {
        const a = file('a.png', 'image/png');
        const b = file('b.png', 'image/png');
        const c = file('c.png', 'image/png');
        const state = reactive({ files: [a, b, c] });
        const w = mount({
            components: { AppPendingFiles },
            setup: () => ({ state }),
            template: '<AppPendingFiles :files="state.files" />'
        }, { attachTo: document.body });
        wrappers.push(w);
        expect(created).toEqual(['blob:test/1', 'blob:test/2', 'blob:test/3']);

        state.files = [a, c];
        await nextTick();
        expect(revoked).toEqual(['blob:test/2']);

        state.files.splice(0, 1);
        await nextTick();
        expect(revoked).toEqual(['blob:test/2', 'blob:test/1']);

        w.unmount();
        wrappers.splice(wrappers.indexOf(w), 1);
        expect(revoked).toEqual(['blob:test/2', 'blob:test/1', 'blob:test/3']);
    });

    it('opens a thumbnail in the lightbox from its local URL', async () => {
        const w = render({ files: [file('shot.png', 'image/png', 3000)] });
        await w.get('button[aria-label="View image shot.png"]').trigger('click');
        await flushPromises();
        const dialog = lightbox()!;
        expect(dialog.hasAttribute('open')).toBe(true);
        expect(dialog.querySelector('.dialog-title')!.textContent).toBe('shot.png');
        expect(dialog.querySelector('img')!.getAttribute('src')).toBe('blob:test/1');
        expect(dialog.textContent).toContain('2.9 KB');
    });
});

describe('AppAttachmentList', () => {
    const items: AttachmentItem[] = [
        { id: 'i1', name: 'screen.png', size: 1200, url: '/a/i1', downloadUrl: '/a/i1?download=1', image: true, flag: 'Too large', flagTitle: 'Too large to read' },
        { id: 'f1', name: 'bundle-with-a-rather-long-name-2026-12-10.zip', size: 8, url: '/a/f1', downloadUrl: '/a/f1?download=1', flag: 'Unreadable' },
        { id: 'f2', name: 'error.log', url: '/a/f2' }
    ];

    function render(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
        const w = mount(AppAttachmentList, { attachTo: document.body, props: { items, ...props }, slots: slots as never });
        wrappers.push(w);
        return w;
    }

    it('renders nothing without items', () => {
        const w = render({ items: [] });
        expect(w.find('div').exists()).toBe(false);
    });

    it('shows images as thumbnails and files as download links named by the file', () => {
        const w = render();
        const images = w.get('ul[aria-label="Images"]');
        const thumb = images.get('button[aria-label="View image screen.png"] img');
        expect(thumb.attributes('src')).toBe('/a/i1');

        const files = w.get('ul[aria-label="Files"]');
        const links = files.findAll('a');
        expect(links).toHaveLength(2);
        expect(links[0]!.text()).toBe('bundle-with-a-rather-long-name-2026-12-10.zip');
        expect(links[0]!.attributes('href')).toBe('/a/f1?download=1');
        expect(links[0]!.attributes('download')).toBeDefined();
        // Without a downloadUrl the link is the url.
        expect(links[1]!.attributes('href')).toBe('/a/f2');
        expect(files.text()).toContain('8 B');
    });

    it('draws a flag as a badge, or the #flag slot in its place', () => {
        const w = render();
        const badges = w.findAll('.badge');
        expect(badges.map((b) => b.text())).toEqual(['Too large', 'Unreadable']);
        expect(badges[0]!.attributes('title')).toBe('Too large to read');

        const slotted = render({}, { flag: ({ item }: { item: AttachmentItem }) => `[${item.id}]` });
        expect(slotted.text()).toContain('[i1]');
        expect(slotted.text()).toContain('[f1]');
        expect(slotted.findAll('.badge')).toHaveLength(0);
    });

    it('has remove buttons only when removable; the busy one waits', async () => {
        expect(render().find('button[aria-label^="Remove"]').exists()).toBe(false);
        const w = render({ removable: true, busyId: 'f1' });
        const busy = w.get('button[aria-label="Remove bundle-with-a-rather-long-name-2026-12-10.zip"]');
        expect(busy.attributes('aria-busy')).toBe('true');
        expect(busy.attributes('disabled')).toBeDefined();
        await w.get('button[aria-label="Remove screen.png"]').trigger('click');
        expect(w.emitted('remove')).toEqual([['i1']]);
    });

    it('opens an image in the lightbox with its size and a download link; close returns focus', async () => {
        const w = render({ closeLabel: '關閉', downloadLabel: '下載原檔' });
        const thumb = w.get('button[aria-label="View image screen.png"]');
        (thumb.element as HTMLButtonElement).focus();
        await thumb.trigger('click');
        await flushPromises();
        const dialog = lightbox()!;
        expect(dialog.hasAttribute('open')).toBe(true);
        expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
        expect(dialog.querySelector('img')!.getAttribute('alt')).toBe('screen.png');
        expect(dialog.textContent).toContain('1.2 KB');
        const link = dialog.querySelector('figcaption a')!;
        expect(link.textContent).toBe('下載原檔');
        expect(link.getAttribute('href')).toBe('/a/i1?download=1');

        (dialog.querySelector('button[aria-label="關閉"]') as HTMLButtonElement).click();
        await flushPromises();
        expect(dialog.hasAttribute('open')).toBe(false);
        expect(document.activeElement).toBe(thumb.element);
    });
});
