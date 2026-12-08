import { describe, it, expect, beforeEach, vi } from 'vitest';

type Module = typeof import('./use-color-scheme');

/** A fresh copy of the module, as a second copy on the page would be. */
async function load(): Promise<Module> {
    vi.resetModules();
    return import('./use-color-scheme');
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
});

describe('useColorScheme', () => {
    it('applies and stores a choice, and restores it on load', async () => {
        const { useColorScheme } = await load();
        const { colorScheme, setColorScheme } = useColorScheme();
        expect(colorScheme.value).toBe('system');

        setColorScheme('dark');
        expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
        expect(localStorage.getItem('karyl:color-scheme')).toBe('dark');

        colorScheme.value = 'system';
        expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
        expect(localStorage.getItem('karyl:color-scheme')).toBeNull();

        localStorage.setItem('karyl:color-scheme', 'light');
        const again = (await load()).useColorScheme();
        expect(again.colorScheme.value).toBe('light');
        expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    it('keeps two copies of the module in step through the attribute', async () => {
        const a = (await load()).useColorScheme();
        const b = (await load()).useColorScheme();

        a.setColorScheme('dark');
        await tick();
        expect(b.colorScheme.value).toBe('dark');

        b.setColorScheme('system');
        await tick();
        expect(a.colorScheme.value).toBe('system');
    });

    it("follows another tab's choice", async () => {
        const { colorScheme } = (await load()).useColorScheme();
        window.dispatchEvent(new StorageEvent('storage', { key: 'karyl:color-scheme', newValue: 'light' }));
        await tick();
        expect(colorScheme.value).toBe('light');
    });
});
