/**
 * Build the stylesheets @karyl-chan/ui publishes, so a consumer needs no Master CSS:
 *
 *   dist/ui.css    Master UI's own theme and every Master UI component and layout stylesheet, compiled to plain
 *                  CSS, with every theme token registered
 *   dist/base.css  the base layer of the Master CSS preset (box-sizing, form control fonts, …)
 *
 * This is how Master UI builds its own standalone.css (packages/ui/scripts/build.ts upstream). The package adds no
 * theme of its own: colours, corners, type, shadows and motion are Master UI's. The build fails when a class a
 * Master UI contract names is missing from ui.css, so a consumer can write any contract's markup against it. Needs
 * Node 24 (@master/css-compiler).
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
 * Every component and layout stylesheet, in the order master.css imports them: the order the library cascades
 * them in.
 */
const ordered = [...masterUi('master.css').matchAll(/@import\s+['"]\.\/((?:components|layouts)\/[^'"]+)\.css['"]/g)]
  .map((match) => match[1])
if (!ordered.length) throw new Error('Found no stylesheets in @master/ui/master.css')

/*
 * Helpers for markup that Master UI writes with a Master CSS utility, which a consumer without Master CSS does not
 * have. Only the ones with no other way to say them: a name only a screen reader reads.
 */
const helpers = `@layer components{.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}}`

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
const source = [theme, ...ordered.map((path) => masterUi(`${path}.css`))].join('\n\n')
const compiled = compileManifestSync(source, { baseManifest: preset })
const problems = compiled.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning')
if (problems.length) throw new Error(`ui.css does not compile:\n${JSON.stringify(problems, null, 2)}`)

/**
 * The engine emits a theme variable only when a rule reads it. Read every token once, so a consumer can use any
 * of them in its own CSS: Master UI's theme and the preset's spacing and font families.
 */
const tokens = [
  ...themeTokens(theme),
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

/** The page wears Master UI's canvas and body type, which the library leaves to the page. */
const page = '@layer base{body{background:var(--color-surface-base);color:var(--color-text-body);font-size:var(--font-size-body);line-height:1.5}}'

const pkg = JSON.parse(local('package.json'))
const masterPkg = JSON.parse(readFileSync(require.resolve('@master/ui/package.json'), 'utf8'))
const banner = (what) => `/*! ${pkg.name} ${pkg.version} | ${what} | built on @master/ui ${masterPkg.version} (MIT) */\n`
const css = `${banner(`every Master UI component and layout (${ordered.length})`)}@layer theme, base, defaults, components, utilities;\n${scheme}\n${page}\n${themeCss}\n${compiled.css}\n${helpers}\n`

/** Every class a contract names must have a rule, or a consumer's markup for it would fall flat. */
const { contracts } = JSON.parse(readFileSync(require.resolve('@master/ui/contracts.json'), 'utf8'))
const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const unstyled = contracts
  .flatMap((contract) => (contract.classes ?? []).map((entry) => `${contract.name}: .${entry.name}`))
  .filter((label) => !new RegExp(`\\.${escape(label.split(': .')[1])}(?![\\w-])`).test(css))
if (unstyled.length) throw new Error(`ui.css has no rule for:\n${unstyled.join('\n')}`)
const base = banner('the base layer of the Master CSS preset') + readFileSync(require.resolve('@master/css-preset/base.css'), 'utf8')

mkdirSync(new URL('dist/', root), { recursive: true })
writeFileSync(new URL('dist/ui.css', root), css)
writeFileSync(new URL('dist/base.css', root), base)
const size = (text) => `${(text.length / 1024).toFixed(1)} kB (${(gzipSync(text).length / 1024).toFixed(1)} kB gzip)`
console.log(`dist/ui.css   ${size(css)}: ${ordered.length} stylesheets, ${contracts.length} contracts covered`)
console.log(`dist/base.css ${size(base)}`)
