/*
 * Every Master UI contract's example markup, on @karyl-chan/ui's built CSS and behaviors alone: no Master CSS in
 * this page. A check that a consumer can write any Master UI component against the package.
 *
 * `window.galleryReport()` lists the examples whose root looks unstyled (computed the same as a bare element).
 */
import '../dist/base.css';
import '../dist/ui.css';
import { attach } from '../src/behaviors';
import { useColorScheme } from '../src/index';
// The contracts are read here only to know what to draw; a consumer does not need them.
import { contracts } from '@master/ui/contracts.json';

interface Contract {
    name: string;
    title: string;
    tier: string;
    script?: string;
    example?: string;
    classes?: { name: string; kind?: string }[];
}

useColorScheme();

/** Script errors while the gallery runs, for the report. */
const errors: string[] = [];
window.addEventListener('error', (event) => errors.push(String(event.message)));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

const root = document.getElementById('gallery')!;
root.innerHTML = `
    <header class="gl-head">
        <h1>Master UI gallery</h1>
        <p>${(contracts as Contract[]).length} contracts, rendered with <code>@karyl-chan/ui/ui.css</code> and
        <code>@karyl-chan/ui/behaviors</code> only.</p>
    </header>
    ${(contracts as Contract[]).map((contract) => `
        <section class="gl-item" data-contract="${contract.name}">
            <h2>${contract.title} <small>${contract.name} · ${contract.tier}${contract.script && contract.script !== 'none' ? ` · script ${contract.script}` : ''}</small></h2>
            <div class="gl-stage">${contract.example ?? ''}</div>
        </section>`).join('')}
`;

attach(root);

const PROPS = [
    'display', 'position', 'padding', 'margin', 'background-color', 'background-image', 'border-top-width',
    'border-top-style', 'border-radius', 'box-shadow', 'color', 'font-size', 'font-weight', 'gap',
    'grid-template-columns', 'width', 'height', 'opacity', 'outline-style', 'appearance', 'text-decoration-line'
];

function looksBare(element: Element): boolean {
    const bare = document.createElement(element.tagName);
    for (const attribute of element.attributes) {
        if (attribute.name !== 'class') bare.setAttribute(attribute.name, attribute.value);
    }
    element.parentElement!.append(bare);
    const a = getComputedStyle(element);
    const b = getComputedStyle(bare);
    const same = PROPS.every((property) => a.getPropertyValue(property) === b.getPropertyValue(property));
    bare.remove();
    return same;
}

(window as unknown as { galleryReport: () => unknown }).galleryReport = () => {
    const bare: string[] = [];
    for (const contract of contracts as Contract[]) {
        const section = document.querySelector(`[data-contract="${contract.name}"]`);
        const roots = (contract.classes ?? []).filter((entry) => entry.kind === 'root').map((entry) => entry.name);
        if (!roots.length && contract.classes?.[0]) roots.push(contract.classes[0].name);
        const rootClass = roots.find((name) => section?.querySelector(`.${CSS.escape(name)}`)) ?? roots[0];
        if (!rootClass) continue;
        const element = section?.querySelector(`.${CSS.escape(rootClass)}`);
        if (!element) bare.push(`${contract.name}: no .${rootClass} in its example`);
        else if (looksBare(element)) bare.push(`${contract.name}: .${rootClass} looks unstyled`);
    }
    return { contracts: (contracts as Contract[]).length, bare, errors };
};

const style = document.createElement('style');
style.textContent = `
    #gallery { max-width: 1100px; margin: 0 auto; padding: var(--spacing-xl) var(--spacing-md); display: grid; gap: var(--spacing-xl); }
    .gl-head h1 { margin: 0; color: var(--color-text-strong); }
    .gl-item { display: grid; gap: var(--spacing-sm); }
    .gl-item h2 { margin: 0; font-size: var(--font-size-title); color: var(--color-text-strong); }
    .gl-item small { color: var(--color-text-muted); font-weight: 400; }
    .gl-stage { padding: var(--spacing-md); border: 1px solid var(--color-line-divider); border-radius: 8px; overflow: auto; }
`;
document.head.append(style);
