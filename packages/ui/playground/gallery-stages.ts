/*
 * How the gallery stages each contract's example. The examples are the smallest correct markup: Master UI leaves
 * the width, the surface under a table or a list, the padding in a sheet and the gap between loose chips to the
 * page. The gallery is that page, so it says those things here and in gallery.css, and never restyles a component.
 */

export interface Stage {
    /** Width of the example: `fit` (its own), a column, or the whole stage. `sm` by default. */
    size?: 'fit' | 'xs' | 'sm' | 'md' | 'lg' | 'full';
    /** The stage takes both columns of the page. */
    wide?: boolean;
    /**
     * What it stands on, for the parts Master UI gives no surface of their own: `rows` is a sheet with room beside
     * rows that pad only their top and bottom; `flush` is one for parts that pad themselves on every side; `pad`
     * is one for plain words; `frame` is a window on the page's own colour, for bars that run from side to side.
     */
    on?: 'rows' | 'flush' | 'pad' | 'frame';
    /** Loose parts: set in a `row` that wraps, or in a `stack`. */
    flow?: 'row' | 'stack';
    /** What to do to see it, where the example shows nothing at rest. */
    note?: string;
    /** Classes for the example's bare elements, by selector: the content a caller would bring. */
    dress?: Record<string, string>;
}

const TILE = 'sheet sheet-flat gl-tile';

export const STAGES: Record<string, Stage> = {
    // Materials
    surface: { dress: { '.sheet': 'gl-tile', '.well': 'gl-well' } },
    category: { size: 'fit' },
    // Media
    device: { size: 'fit' },
    carousel: { size: 'md', dress: { '.carousel-slide': 'well gl-slide' } },
    marquee: { size: 'full' },
    player: { size: 'md' },
    transcript: { size: 'md' },
    'pan-zoom': { size: 'md' },
    qr: { size: 'fit', flow: 'stack' },
    barcode: { size: 'fit' },
    // Structure
    'scroll-area': { on: 'pad', note: 'scrolls' },
    reveal: { size: 'fit' },
    accordion: { size: 'md', on: 'rows' },
    expand: { size: 'md' },
    flip: { note: 'press it' },
    sortable: { on: 'rows' },
    kanban: { size: 'lg', wide: true },
    swipe: { on: 'flush', note: 'scroll the row sideways for its actions', dress: { '.swipe-content': 'gl-swipe' } },
    splitter: { size: 'full', on: 'frame', note: 'drag the line', dress: { '.splitter-pane': 'gl-pane' } },
    // Content
    icon: { size: 'fit' },
    'icon-frame': { size: 'fit' },
    presence: { size: 'fit' },
    list: { on: 'rows' },
    message: { size: 'md' },
    thread: { size: 'md' },
    reaction: { size: 'fit' },
    avatar: { size: 'fit', flow: 'row' },
    badge: { size: 'fit', flow: 'row' },
    // Actions
    button: { size: 'fit' },
    toolbar: { size: 'fit' },
    link: { size: 'fit' },
    hold: { size: 'fit', note: 'press and hold' },
    copy: { size: 'fit' },
    // Navigation
    skip: { size: 'full', on: 'frame', note: 'Tab into it: the link shows while it has the focus', dress: { main: 'gl-pane' } },
    tabs: { size: 'md' },
    navbar: { size: 'full', on: 'frame', wide: true },
    tabbar: { size: 'full', on: 'frame' },
    dock: { size: 'fit' },
    toc: { size: 'fit' },
    nav: { size: 'xs' },
    breadcrumb: { size: 'fit' },
    pagination: { size: 'fit' },
    pager: { size: 'md' },
    steps: { size: 'lg', wide: true },
    tree: { size: 'xs' },
    'back-to-top': { note: 'shows once a long page is scrolled' },
    // Forms
    editor: { size: 'md' },
    checkbox: { size: 'fit' },
    radio: { size: 'fit' },
    switch: { size: 'fit' },
    dial: { size: 'fit' },
    segmented: { size: 'fit' },
    chip: { size: 'fit', dress: { '[role="group"]': 'gl-row' } },
    editable: { size: 'fit', flow: 'stack', dress: { '#title-label': 'gl-label' } },
    swatch: { size: 'fit', dress: { '[role="radiogroup"]': 'gl-row' } },
    rating: { size: 'fit' },
    vote: { size: 'fit' },
    checklist: { on: 'rows' },
    otp: { size: 'fit' },
    stepper: { size: 'fit' },
    wheel: { size: 'fit' },
    composer: { size: 'md' },
    'color-picker': { size: 'fit' },
    listbox: { size: 'xs', on: 'flush' },
    calendar: { size: 'fit' },
    seat: { size: 'fit' },
    transfer: { size: 'full', wide: true },
    emoji: { size: 'fit', note: 'press it' },
    // Overlays
    dialog: { size: 'fit' },
    lightbox: { size: 'fit' },
    popover: { size: 'fit' },
    panel: { size: 'fit' },
    menu: { size: 'fit' },
    command: { size: 'fit' },
    tooltip: { size: 'fit', note: 'hover or focus it' },
    coachmark: { size: 'fit', note: 'press the dot' },
    // Feedback
    toast: { size: 'full' },
    alert: { size: 'md' },
    banner: { size: 'full', on: 'frame', wide: true },
    busy: { on: 'pad' },
    shimmer: { size: 'fit' },
    spinner: { size: 'fit' },
    caret: { size: 'fit' },
    flash: { size: 'fit', note: 'flashes when a link leads to it', dress: { '.flash': 'gl-title' } },
    empty: { size: 'md' },
    // Data display
    gauge: { size: 'fit' },
    uptime: { size: 'fit' },
    gantt: { size: 'full', wide: true },
    schedule: { size: 'md' },
    price: { size: 'fit' },
    table: { size: 'md', on: 'flush' },
    'data-list': { on: 'rows' },
    stat: { size: 'fit' },
    odometer: { size: 'fit' },
    countdown: { size: 'fit' },
    chart: { size: 'md' },
    sparkline: { size: 'fit' },
    heatmap: { size: 'fit' },
    trace: { size: 'md' },
    bracket: { size: 'fit' },
    clock: { size: 'fit' },
    'org-chart': { size: 'md' },
    // Typography
    quote: { size: 'fit' },
    heading: { size: 'fit', wide: true, dress: { header: 'gl-stack' } },
    code: { size: 'md', flow: 'stack' },
    kbd: { size: 'fit' },
    mark: { size: 'fit' },
    revision: { size: 'fit' },
    bullets: { size: 'fit' },
    mention: { size: 'fit' },
    sidenote: { size: 'fit', note: 'press the number' },
    citation: { size: 'md', flow: 'stack', dress: { ol: 'gl-sources' } },
    // Layouts: they arrange a region and never draw a surface, so what they hold brings its own.
    page: { size: 'full', on: 'frame', wide: true, dress: { header: 'gl-bar', main: 'gl-pane', footer: 'gl-bar' } },
    shell: {
        size: 'full', on: 'frame', wide: true,
        dress: {
            '.shell-sidebar': 'gl-sidebar', '.shell-main': 'gl-pane', nav: 'nav', 'nav a': 'nav-item'
        }
    },
    'auto-grid': { size: 'full', wide: true, dress: { article: TILE } },
    bento: { size: 'full', wide: true, dress: { article: TILE } },
    masonry: { size: 'full', wide: true, dress: { '.masonry-item': TILE } },
    breakout: { size: 'full', wide: true },
    'sticky-stack': { size: 'md', wide: true, note: 'scroll its stage: the sheets pile up', dress: { article: 'gl-tile' } },
    form: { size: 'md', wide: true },
    'sticky-foot': { size: 'md', note: 'holds to the foot of a long page' }
};

/** A quiet landscape or a face for the examples' pictures, which name files that are not in the package. */
function picture(width: number, height: number, tone: 'plain' | 'warm' | 'face', sunX = .72): string {
    const at = (x: number, y: number) => `${Math.round(width * x)} ${Math.round(height * y)}`;
    const [sky, sun, far, near] = tone === 'warm'
        ? ['#e9d3b8', '#fff4de', '#b98f6d', '#7d5d4c']
        : ['#cfd2d6', '#eceef0', '#a3a8ae', '#7b8087'];
    const shapes = tone === 'face'
        ? `<circle cx="${width / 2}" cy="${height * .4}" r="${width * .18}" fill="${near}"/>
           <ellipse cx="${width / 2}" cy="${height}" rx="${width * .34}" ry="${height * .34}" fill="${near}"/>`
        : `<circle cx="${width * sunX}" cy="${height * .28}" r="${Math.min(width, height) * .08}" fill="${sun}"/>
           <path fill="${far}" d="M0 ${height}L0 ${Math.round(height * .66)}L${at(.28, .42)}L${at(.5, .64)}L${at(.7, .48)}L${at(1, .7)}L${at(1, 1)}Z"/>
           <path fill="${near}" d="M0 ${height}L0 ${Math.round(height * .84)}L${at(.34, .68)}L${at(.62, .86)}L${at(1, .74)}L${at(1, 1)}Z"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${sky}"/>${shapes}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The example with a drawn picture in place of each image file it names. */
export function withPictures(name: string, example: string): string {
    return example.replace(/<img\b[^>]*>/g, (tag) => {
        const attribute = (key: string) => Number(new RegExp(`\\s${key}="(\\d+)"`).exec(tag)?.[1]);
        const face = tag.includes('avatar-image');
        const [width, height] = face || name === 'dock' ? [96, 96] : name === 'device' ? [360, 780] : name === 'breakout' ? [1200, 480] : [960, 600];
        const drawn = picture(
            attribute('width') || width,
            attribute('height') || height,
            face ? 'face' : tag.includes('compare-after') ? 'warm' : 'plain',
            // Clear of the hotspot's pin.
            name === 'hotspot' ? .24 : undefined
        );
        return tag.replace(/\ssrc="[^"]*"/, () => ` src="${drawn}"`);
    });
}
