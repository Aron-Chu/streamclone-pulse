/**
 * The styles a prerendered page needs for its first screen, inside the page.
 *
 * A stylesheet in the head holds the first paint until it is in: on a slow phone that is another round
 * trip plus the whole sheet, and a page uses a tenth to a fifth of it. So each document carries the rules
 * its own markup can match, and its full stylesheets download beside the scripts. src/lib/fullStyles.ts
 * turns them on, in place and in order, before the app draws anything.
 *
 * Every rule here is also in a full sheet, which comes later in the document, so once those are on the
 * cascade is what it was with plain links. Nothing the served markup could match is left out, at any
 * width: leaving something out is what makes a page jump when the full sheets land.
 */
import postcss from 'postcss'

/** Attributes the browser itself sets on served markup before the app starts. */
const LIVE_ATTRIBUTES = ['open', 'value', 'checked']

/** One pass over the escapes, so an escaped escape stays text. */
const ESCAPES = { '&amp;': '&', '&quot;': '"', '&gt;': '>', '&lt;': '<' }
const decoded = (value) => value.replace(/&(?:amp|quot|gt|lt);/g, (escape) => ESCAPES[escape])

/** The tag names, classes, ids and attribute names a document uses. */
export function markupTokens(html) {
  const tokens = { tags: new Set(['html', 'head', 'body']), classes: new Set(), ids: new Set(), attributes: new Set(LIVE_ATTRIBUTES) }
  // a script or style is matched whole and passed over, so nothing inside it counts as markup
  for (const [, skipped, tag, rest] of html.matchAll(/<(script|style)\b[\s\S]*?<\/\1[^>]*>|<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    if (skipped) continue
    tokens.tags.add(tag.toLowerCase())
    for (const [, name, double, single, bare] of rest.matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const attribute = name.toLowerCase()
      const value = decoded(double ?? single ?? bare ?? '')
      tokens.attributes.add(attribute)
      if (attribute === 'class') for (const part of value.split(/\s+/)) tokens.classes.add(part)
      if (attribute === 'id') tokens.ids.add(value)
    }
  }
  return tokens
}

/** What is inside :is(), :not() and the rest is not checked, so those can only keep a rule too many. */
function withoutArguments(selector) {
  let out = '', depth = 0
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i]
    if (c === '\\') { if (!depth) out += c + (selector[i + 1] ?? ''); i++; continue }
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (!depth) out += c
  }
  return out
}

const unescaped = (name) => name.replace(/\\([0-9a-f]{1,6})\s?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\(.)/g, '$1')
const NAME = '((?:\\\\[0-9a-fA-F]{1,6}\\s?|\\\\.|[\\w\\u0080-\\uffff-])+)'

/** Whether the document has every tag, class, id and attribute the selector names. */
export function couldMatch(selector, tokens) {
  let rest = withoutArguments(selector)
  // Answers to a pointer come after the first screen, with the full sheets.
  if (/:(?:hover|active)\b/.test(rest)) return false
  let ok = true
  rest = rest.replace(/\[\s*([\w-]+)[^\]]*\]/g, (_, name) => { ok &&= tokens.attributes.has(name.toLowerCase()); return '' })
    .replace(new RegExp(`\\.${NAME}`, 'g'), (_, name) => { ok &&= tokens.classes.has(unescaped(name)); return '' })
    .replace(new RegExp(`#${NAME}`, 'g'), (_, name) => { ok &&= tokens.ids.has(unescaped(name)); return '' })
    .replace(new RegExp(`::?${NAME}`, 'g'), '')
  if (!ok) return false
  return (rest.match(/[a-zA-Z][\w-]*/g) ?? []).every((tag) => tokens.tags.has(tag.toLowerCase()))
}

const declared = (rule, name) => rule.nodes?.find((node) => node.prop === name)?.value ?? ''
/** A face made of installed fonts only: it loads nothing, and it is what the first paint is drawn in. */
const standsIn = (rule) => /\blocal\(/.test(declared(rule, 'src')) && !/\burl\(/.test(declared(rule, 'src'))

/** The part of `css` the document's markup can match, in the order it had. `held` is the styles the page already has. */
export function criticalCss(css, tokens, held = '') {
  const root = postcss.parse(css)
  root.walkComments((comment) => { comment.remove() })
  root.walkAtRules((rule) => {
    // The page fonts are in index.html once: a second face for the same font would load it again and redraw the text.
    // A stand-in stays: without it the first paint takes the system font, and the text wraps anew when the sheets land.
    if (rule.name === 'font-face' && standsIn(rule) && !held.includes(declared(rule, 'font-family').replace(/['"]/g, ''))) return
    if (rule.name === 'font-face' || (rule.name === 'media' && /^\s*print\s*$/.test(rule.params))) rule.remove()
  })
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
    const kept = rule.selectors.filter((selector) => couldMatch(selector, tokens))
    if (!kept.length) rule.remove()
    else if (kept.length < rule.selectors.length) rule.selectors = kept
  })
  const animated = []
  root.walkDecls(/^(?:-webkit-)?animation(?:-name)?$|^--/, (declaration) => { animated.push(declaration.value) })
  root.walkAtRules(/keyframes$/i, (rule) => { if (!animated.some((value) => value.includes(rule.params))) rule.remove() })
  let empty = true
  while (empty) {
    empty = false
    root.walkAtRules((rule) => { if (rule.nodes && !rule.nodes.length) { rule.remove(); empty = true } })
  }
  return root.toString().replaceAll('</', '<\\/')
}

/** The page's own style blocks (the font faces), which Vite leaves as written: without comments and line breaks. */
const tightened = (html) => html.replace(/(<style>)([\s\S]*?)(<\/style>)/g, (_, open, css, close) =>
  open + css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/ ?([{};,]) ?/g, '$1').trim() + close)

const STYLESHEET = /[ \t]*<link rel="stylesheet"[^>]*>\n?/g

/**
 * The document with its first-screen styles inside and its stylesheets asked for without holding the
 * paint. Without scripts the plain links apply. `read` gives a stylesheet's text by its address.
 */
export function withCriticalCss(html, read) {
  const end = html.indexOf('</head>')
  const head = tightened(html.slice(0, end))
  const links = head.match(STYLESHEET)?.map((link) => link.trim()) ?? []
  if (!links.length) return html
  const tokens = markupTokens(html)
  const css = links.reduce((sofar, link) => [...sofar, criticalCss(read(/href="([^"]+)"/.exec(link)[1]), tokens, head + sofar.join(''))], []).filter(Boolean).join('\n')
  const styles = `    <style data-first-screen>${css}</style>
    <noscript>${links.join('')}</noscript>
    ${links.map((link) => link.replace('rel="stylesheet"', 'rel="preload" as="style" data-full-styles')).join('\n    ')}\n`
  const rest = head.replace(STYLESHEET, '')
  const script = rest.search(/[ \t]*<script type="module"/)
  const at = script < 0 ? rest.length : script
  return rest.slice(0, at) + styles + rest.slice(at) + html.slice(end)
}
