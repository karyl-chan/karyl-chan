/*
 * Every Master UI contract's example markup, on @karyl-chan/ui's built CSS and behaviors alone: no Master CSS in
 * this page. A check that a consumer can write any Master UI component against the package. The examples leave
 * their width, padding and surface to the page: gallery-stages.ts and gallery.css bring them.
 *
 * `window.galleryReport()` lists the examples whose root looks unstyled (computed the same as a bare element).
 */
import '../dist/base.css';
import '../dist/ui.css';
import './gallery.css';
import { attach } from '../src/behaviors';
import { useColorScheme } from '../src/index';
// The contracts are read here only to know what to draw; a consumer does not need them.
import { contracts } from '@master/ui/contracts.json';
import { STAGES, withPictures, type Stage } from './gallery-stages';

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

const all = contracts as Contract[];

function section(contract: Contract): string {
    const stage: Stage = STAGES[contract.name] ?? {};
    const notes = [contract.name, contract.tier];
    if (contract.script && contract.script !== 'none') notes.push(`script ${contract.script}`);
    if (stage.note) notes.push(stage.note);
    const classes = ['gl-example'];
    if (stage.on) classes.push(`gl-${stage.on}`);
    if (stage.on && stage.on !== 'frame') classes.push('sheet', 'sheet-flat');
    if (stage.flow) classes.push(`gl-${stage.flow}`);
    return `
        <section class="gl-item${stage.wide ? ' gl-wide' : ''}" data-contract="${contract.name}">
            <header><h2>${contract.title}</h2><p>${notes.join(' · ')}</p></header>
            <div class="gl-stage"><div class="${classes.join(' ')}" data-size="${stage.size ?? 'sm'}">${withPictures(contract.name, contract.example ?? '')}</div></div>
        </section>`;
}

const root = document.getElementById('gallery')!;
root.innerHTML = `
    <header class="gl-head">
        <h1 class="heading heading-lg">Master UI gallery</h1>
        <p>${all.length} contracts, rendered with <code class="code">@karyl-chan/ui/ui.css</code> and
        <code class="code">@karyl-chan/ui/behaviors</code> only.</p>
    </header>
    ${all.map(section).join('')}
`;
for (const [name, stage] of Object.entries(STAGES)) {
    const example = root.querySelector(`[data-contract="${name}"] .gl-example`);
    if (!example) errors.push(`gallery-stages: no contract named ${name}`);
    for (const [selector, classes] of Object.entries(stage.dress ?? {})) {
        const found = example?.querySelectorAll(selector) ?? [];
        if (!found.length) errors.push(`gallery-stages: ${name} has no ${selector}`);
        for (const element of found) element.classList.add(...classes.split(' '));
    }
}

// The examples' links and forms lead to pages that are not here.
root.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a[href^="/"]')) event.preventDefault();
});
root.addEventListener('submit', (event) => {
    if ((event.target as HTMLFormElement).method !== 'dialog') event.preventDefault();
});

attach(root);

const PROPS = [
    'display', 'position', 'padding', 'margin', 'background-color', 'background-image', 'border-top-width',
    'border-top-style', 'border-radius', 'box-shadow', 'color', 'font-size', 'font-weight', 'gap',
    'grid-template-columns', 'width', 'height', 'opacity', 'outline-style', 'appearance', 'text-decoration-line',
    'white-space'
];

function looksBare(element: Element): boolean {
    const bare = document.createElement(element.tagName);
    for (const attribute of element.attributes) {
        // A second radio of the same name would take the choice from the example.
        if (!['class', 'id', 'name'].includes(attribute.name)) bare.setAttribute(attribute.name, attribute.value);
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
    for (const contract of all) {
        const section = document.querySelector(`[data-contract="${contract.name}"]`);
        const roots = (contract.classes ?? []).filter((entry) => entry.kind === 'root').map((entry) => entry.name);
        if (!roots.length && contract.classes?.[0]) roots.push(contract.classes[0].name);
        const rootClass = roots.find((name) => section?.querySelector(`.${CSS.escape(name)}`)) ?? roots[0];
        if (!rootClass) continue;
        const element = section?.querySelector(`.${CSS.escape(rootClass)}`);
        if (!element) bare.push(`${contract.name}: no .${rootClass} in its example`);
        else if (looksBare(element)) bare.push(`${contract.name}: .${rootClass} looks unstyled`);
    }
    return { contracts: all.length, bare, errors };
};
