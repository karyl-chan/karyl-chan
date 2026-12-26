import { computed, ref } from 'vue';

/**
 * Global colour-scheme controller.
 *
 * Tri-state, matching what most apps expose to users:
 *   - `light`  — force light tokens, regardless of system.
 *   - `dark`   — force dark tokens, regardless of system.
 *   - `system` — follow `prefers-color-scheme` (the default).
 *
 * Wired up via a `data-theme` attribute on `<html>`. `ui.css` sets
 * `color-scheme` from that attribute, and every colour token is a
 * `light-dark()` pair, so:
 *   - no attribute → `prefers-color-scheme` decides
 *   - `light` → light colours, even under system dark
 *   - `dark` → dark colours, even under system light
 *
 * Persisted to localStorage so the choice survives reloads. Storage is a
 * best-effort side channel — failures (privacy mode, quota, SSR) are
 * swallowed and the attribute still holds the choice for the session.
 *
 * The attribute is the state, not this module: the ref follows it through a
 * MutationObserver. Every consumer sees the same value even when the page
 * holds two copies of this module (a dev server's dependency prebundling can
 * make one), or something else sets the attribute; and a choice made in
 * another tab follows through the `storage` event.
 */

export type ColorScheme = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'karyl:color-scheme';

function parse(value: string | null | undefined): ColorScheme {
    return value === 'light' || value === 'dark' ? value : 'system';
}

function readStored(): ColorScheme {
    try {
        return parse(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        // localStorage may be unavailable (privacy mode).
        return 'system';
    }
}

function store(scheme: ColorScheme): void {
    try {
        if (scheme === 'system') window.localStorage.removeItem(STORAGE_KEY);
        else window.localStorage.setItem(STORAGE_KEY, scheme);
    } catch {
        // best-effort; the attribute still holds the choice for this session.
    }
}

function applied(): ColorScheme {
    return parse(document.documentElement.getAttribute('data-theme'));
}

function apply(scheme: ColorScheme): void {
    const root = document.documentElement;
    if (scheme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', scheme);
}

const current = ref<ColorScheme>('system');

let initialized = false;
function init(): void {
    if (initialized || typeof document === 'undefined') return;
    initialized = true;
    apply(readStored());
    current.value = applied();
    new MutationObserver(() => {
        current.value = applied();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('storage', (event) => {
        if (event.key === STORAGE_KEY) apply(parse(event.newValue));
    });
}

function setColorScheme(scheme: ColorScheme): void {
    current.value = scheme;
    if (typeof document === 'undefined') return;
    apply(scheme);
    store(scheme);
}

const colorScheme = computed<ColorScheme>({
    get: () => current.value,
    set: setColorScheme,
});

export function useColorScheme() {
    init();
    return { colorScheme, setColorScheme };
}
