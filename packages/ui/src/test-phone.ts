import { vi } from 'vitest';

/** Makes `useBreakpoint()` report a phone-sized viewport for components mounted after this call. */
export function phone(): void {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false
    }) as unknown as MediaQueryList);
}
