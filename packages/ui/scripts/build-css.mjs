/**
 * Build the stylesheets @karyl-chan/ui publishes, so a consumer needs no Master CSS:
 *
 *   dist/ui.css    Master UI's theme, karyl's tighter corners (src/theme/karyl.css) and the component stylesheets listed
 *                  in COMPONENTS, compiled to plain CSS, with every theme token registered
 *   dist/base.css  the base layer of the Master CSS preset (box-sizing, form control fonts, …)
 *
 * This is how Master UI builds its own standalone.css (packages/ui/scripts/build.ts upstream), with a subset of
 * components and karyl's theme after the library's. Needs Node 24 (@master/css-compiler).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { compileManifestSync } from '@master/css-compiler/node'
import { createRenderSessionSync } from '@master/css/node'

const require = createRequire(import.meta.url)
const root = new URL('../', import.meta.url)
const preset = JSON.parse(readFileSync(require.resolve('@master/css-preset/default-manifest.json'), 'utf8'))
const masterUi = (file) => readFileSync(require.resolve(`@master/ui/${file}`), 'utf8')
const local = (file) => readFileSync(new URL(file, root), 'utf8')

/**
 * The Master UI component stylesheets ui.css carries: the ones this package's components render, the ones that
 * replace the wrappers it no longer has (button, badge, switch, progress), and the everyday parts a page around
 * them reaches for. Add a name here to make its classes available to consumers.
 */
const COMPONENTS = new Set([
  'surface', 'card', 'divider', 'scroll-area', 'icon',
  'button', 'link', 'input', 'select', 'checkbox', 'radio', 'switch', 'segmented',
  'tabs', 'nav',
  'dialog', 'popover', 'menu', 'listbox', 'combobox', 'command', 'tooltip', 'toast',
  'alert', 'progress', 'spinner', 'skeleton', 'empty',
  'accordion', 'expand', 'table', 'list',
  'avatar', 'badge', 'kbd',
])

/** master.css imports every stylesheet in the order the library cascades them; keep that order. */
const ordered = [...masterUi('master.css').matchAll(/@import\s+['"]\.\/components\/([^'"]+)\.css['"]/g)]
  .map((match) => match[1])
  .filter((name) => COMPONENTS.has(name))
const missing = [...COMPONENTS].filter((name) => !ordered.includes(name))
if (missing.length) throw new Error(`Not Master UI components: ${missing.join(', ')}`)

const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
/** Every custom property declared in an @theme block, in source order. */
function themeTokens(source) {
  const tokens = []
  for (const block of strip(source).matchAll(/@theme\s*\{([\s\S]*?)\n\}/g)) {
    for (const match of block[1].matchAll(/(?:^|[;{\s])(--[a-z][a-z0-9-]*)\s*:/g)) {
      if (!tokens.includes(match[1])) tokens.push(match[1])
    }
  }
  return tokens
}

const theme = masterUi('theme.css')
const karyl = local('src/theme/karyl.css')
const source = [theme, ...ordered.map((name) => masterUi(`components/${name}.css`)), karyl].join('\n\n')
const compiled = compileManifestSync(source, { baseManifest: preset })
const problems = compiled.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning')
if (problems.length) throw new Error(`ui.css does not compile:\n${JSON.stringify(problems, null, 2)}`)

/**
 * The engine emits a theme variable only when a rule reads it. Read every token once, so a consumer can use any
 * of them in its own CSS: Master UI's theme and the preset's spacing and font families.
 */
const tokens = [
  ...themeTokens(theme),
  ...themeTokens(karyl),
  ...['4xs', '3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'].map((step) => `--spacing-${step}`),
  '--font-family-sans', '--font-family-mono', '--font-family-serif',
].filter((token, at, all) => all.indexOf(token) === at)
const every = `.karyl-ui-tokens{${tokens.map((token, at) => `--t${at}:var(${token})`).join(';')}}`
const session = createRenderSessionSync({ manifest: compiled.manifest })
let themeCss
try {
  themeCss = session.ensureStylesheetResources(`${compiled.css}\n${every}`).snapshot().cssText
} finally {
  session.dispose()
}

/** Which scheme light-dark() resolves for: the reader's, unless the page pins one with data-theme. */
const scheme = '@layer base{:root{color-scheme:light dark}[data-theme="light"],:host([data-theme="light"]){color-scheme:light}[data-theme="dark"],:host([data-theme="dark"]){color-scheme:dark}}'

const pkg = JSON.parse(local('package.json'))
const masterPkg = JSON.parse(readFileSync(require.resolve('@master/ui/package.json'), 'utf8'))
const banner = (what) => `/*! ${pkg.name} ${pkg.version} | ${what} | built on @master/ui ${masterPkg.version} (MIT) */\n`
const css = `${banner(`${ordered.length} Master UI components with karyl's corners`)}@layer theme, base, defaults, components, utilities;\n${scheme}\n${themeCss}\n${compiled.css}\n`
const base = banner('the base layer of the Master CSS preset') + readFileSync(require.resolve('@master/css-preset/base.css'), 'utf8')

mkdirSync(new URL('dist/', root), { recursive: true })
writeFileSync(new URL('dist/ui.css', root), css)
writeFileSync(new URL('dist/base.css', root), base)
const size = (text) => `${(text.length / 1024).toFixed(1)} kB (${(gzipSync(text).length / 1024).toFixed(1)} kB gzip)`
console.log(`dist/ui.css   ${size(css)}: ${ordered.join(', ')}`)
console.log(`dist/base.css ${size(base)}`)
