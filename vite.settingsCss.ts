import { transform as transformCss, type Selector } from 'lightningcss'
import { resolve } from 'node:path'
import { runnerImport, type Plugin, type Rolldown } from 'vite'

/** The browsers the extension ships to, as vite.content.config.ts minifies shadow.css for. */
const CSS_TARGETS = { chrome: 109 << 16, firefox: 115 << 16 }

/**
 * A stylesheet the settings page injects from a template literal. The source
 * stays readable; the build ships it minified, and without the rules no page
 * of this build can ever match.
 */
interface InlineStylesheet {
  /** The module, as the end of its path. */
  file: string
  /** The source text that opens the template literal. */
  opens: string
  /** The stylesheet as the module builds it at run time, from the files as they are now. */
  css: (root: string) => Promise<string>
  /** Stands in for the stylesheet from transform until the bundle is final. */
  placeholder: string
}

const STYLESHEETS: InlineStylesheet[] = [
  // The shared control styles. It also carries the Twitch panel's own rules,
  // which the overlay gets from content/shadow.css (vite.content.config.ts);
  // on the settings page they match nothing.
  {
    file: '/src/ui/theme.ts',
    opens: 'export const shadowStyles = `',
    css: async root => (await importFresh<{ shadowStyles: string }>(root, 'src/ui/theme.ts')).shadowStyles,
    placeholder: '__PULSE_SETTINGS_CSS_THEME__',
  },
  // The settings page shell.
  {
    file: '/src/options/hostStyles.ts',
    opens: 'const hostStyles = `',
    css: async root => readInjectedCss((await importFresh<{ injectHostStyles: () => void }>(root, 'src/options/hostStyles.ts')).injectHostStyles),
    placeholder: '__PULSE_SETTINGS_CSS_HOST__',
  },
]

/**
 * Runs a module, and everything it imports, as the files are now. Each build
 * reads again, so `npm run dev`, one long process, ships what was just saved
 * rather than what the stylesheets said when the watcher started.
 */
export async function importFresh<T>(root: string, file: string): Promise<T> {
  return (await runnerImport<T>(resolve(root, file), { root, logLevel: 'silent' })).module
}

/**
 * hostStyles.ts keeps its stylesheet to itself and injects it into the page.
 * Read it the way the page gets it, through its injector, with a stand-in
 * document that keeps what is appended.
 */
function readInjectedCss(inject: () => void): string {
  const scope = globalThis as { document?: unknown }
  const had = 'document' in scope
  const previous = scope.document
  let css = ''
  scope.document = {
    getElementById: () => null,
    createElement: () => ({}),
    head: { appendChild: (node: { textContent?: string }) => { css = node.textContent ?? '' } },
  }
  try {
    inject()
  } finally {
    if (had) scope.document = previous
    else delete scope.document
  }
  if (!css) throw new Error('settings CSS: injectHostStyles() appended no stylesheet; update vite.settingsCss.ts to read it')
  return css
}

/** Swaps the template literal that opens with `opens` for a string literal. */
export function replaceTemplate(code: string, opens: string, replacement: string, file: string): string {
  const start = code.indexOf(opens)
  if (start < 0 || code.indexOf(opens, start + 1) >= 0) {
    throw new Error(`settings CSS: expected one \`${opens}\` in ${file}`)
  }
  const contentStart = start + opens.length
  const end = code.indexOf('`', contentStart)
  const body = code.slice(contentStart, end)
  // Every ${…} must close inside the literal; a nested template would end it early.
  if (end < 0 || (body.match(/\$\{/g) ?? []).length !== (body.match(/\$\{[^`{}]*\}/g) ?? []).length) {
    throw new Error(`settings CSS: the stylesheet in ${file} must be one template literal without nested templates or braces in its \${…} parts`)
  }
  return `${code.slice(0, contentStart - 1)}${replacement}${code.slice(end + 1)}`
}

/** A class name the code builds at run time, by its literal start and end. */
interface BuiltName { before: string; after: string }

/**
 * Which class names this build's code can put on an element: every word in
 * it, and every name it builds around a run-time part: `pulse-${kind}-picker`,
 * "pl-chip-" + tone, or a constant that ends in "-" or "_".
 */
function classNamesIn(chunks: Rolldown.OutputChunk[]): (name: string) => boolean {
  const words = new Set<string>()
  const built: BuiltName[] = []
  const add = (before: string, after: string) => { if (before || after) built.push({ before, after }) }
  for (const { code } of chunks) {
    for (const match of code.matchAll(/[A-Za-z_][\w-]*/g)) {
      const word = match[0]
      words.add(word)
      // A word that ends in "-" and is not the start of a ${…} (read below) may be joined to a name later.
      if (/[-_]$/.test(word) && code[match.index + word.length] !== '$') add(word, '')
    }
    for (let open = code.indexOf('${'); open >= 0; open = code.indexOf('${', open + 2)) {
      let depth = 1
      let close = open + 2
      while (close < code.length && depth) {
        const char = code[close++]
        if (char === '{') depth++
        else if (char === '}') depth--
      }
      add(/[\w-]*$/.exec(code.slice(Math.max(0, open - 120), open))![0], /^[\w-]*/.exec(code.slice(close, close + 120))![0])
    }
    for (const [, part] of code.matchAll(/["'`]([\w-]+)["'`]\s*\+/g)) add(part, '')
    for (const [, part] of code.matchAll(/\+\s*["'`]([\w-]+)["'`]/g)) add('', part)
  }
  return name => words.has(name) || built.some(({ before, after }) =>
    name.length >= before.length + after.length && name.startsWith(before) && name.endsWith(after))
}

/**
 * Whether a selector could match an element on a page this build renders. Only
 * the classes an element must carry count: a class under :not() or :has()
 * never rules a selector out, and :is() / :where() need one of their options.
 * :host never matches outside a shadow root.
 */
function canMatch(selector: Selector, hasClass: (name: string) => boolean): boolean {
  return selector.every(component => {
    if (component.type === 'class') return hasClass(component.name)
    if (component.type !== 'pseudo-class') return true
    if (component.kind === 'host') return false
    if ((component.kind === 'is' || component.kind === 'where') && component.selectors) {
      return component.selectors.some(option => canMatch(option, hasClass))
    }
    return true
  })
}

function minifyCss(css: string, hasClass: (name: string) => boolean): string {
  return transformCss({
    filename: 'pulse-settings.css',
    code: Buffer.from(css),
    minify: true,
    targets: CSS_TARGETS,
    // Called for each selector of a rule's list; a rule left with none is dropped,
    // and so is an @media left empty. (A Rule visitor would round-trip the
    // declarations, which lightningcss 1.33 cannot do for var().)
    visitor: { Selector: selector => canMatch(selector, hasClass) ? selector : [] },
  }).code.toString()
}

/**
 * Ships the settings page's injected stylesheets minified, keeping only the
 * rules whose classes appear in this build's code. Nothing a page renders
 * changes: a rule only goes when no element of this build can ever carry one
 * of the classes it needs.
 */
export function settingsPageCss(): Plugin {
  let root = process.cwd()
  return {
    name: 'streampulse-settings-page-css',
    configResolved(config) {
      root = config.root
    },
    transform(code, id) {
      const path = id.split('?')[0].replaceAll('\\', '/')
      const sheet = STYLESHEETS.find(entry => path.endsWith(entry.file))
      if (!sheet) return null
      return { code: replaceTemplate(code, sheet.opens, JSON.stringify(sheet.placeholder), sheet.file), map: null }
    },
    async generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((output): output is Rolldown.OutputChunk => output.type === 'chunk')
      const holders = STYLESHEETS.map(sheet => ({ sheet, chunks: chunks.filter(chunk => chunk.code.includes(sheet.placeholder)) }))
      if (!holders.some(holder => holder.chunks.length)) return
      const hasClass = classNamesIn(chunks)
      const sources = await Promise.all(holders.map(({ sheet, chunks: holding }) => holding.length ? sheet.css(root) : ''))
      for (const [index, { sheet, chunks: holding }] of holders.entries()) {
        if (!holding.length) continue
        const css = JSON.stringify(minifyCss(sources[index], hasClass))
        for (const chunk of holding) {
          chunk.code = chunk.code.replace(new RegExp(`(["'\`])${sheet.placeholder}\\1`, 'g'), () => css)
          if (chunk.code.includes(sheet.placeholder)) throw new Error(`settings CSS: could not place ${sheet.file}'s stylesheet in ${chunk.fileName}`)
        }
      }
    },
  }
}
