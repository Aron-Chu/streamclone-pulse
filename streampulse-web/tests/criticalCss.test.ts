import { describe, expect, it } from 'vitest'
// @ts-expect-error -- plain .mjs build helper without type declarations
import { criticalCss, markupTokens, withCriticalCss } from '../scripts/critical-css.mjs'

const tokens = markupTokens('<html><head></head><body><div id="root" class="hero hero--big"><a href="/x" aria-current="page">Go</a><details><p>Hi</p></details></div></body></html>')

describe('criticalCss', () => {
  it('keeps the rules the markup can match, in order, and drops the rest', () => {
    expect(criticalCss('.hero{a:1}.other{a:2}a{a:3}table{a:4}#root{a:5}#nope{a:6}', tokens)).toBe('.hero{a:1}a{a:3}#root{a:5}')
    expect(criticalCss('.hero,.other{a:1}', tokens)).toBe('.hero{a:1}')
    expect(criticalCss('[aria-current]{a:1}[data-x]{a:2}', tokens)).toBe('[aria-current]{a:1}')
  })

  it('keeps a rule it cannot rule out: what is inside :is() and :not(), and states the browser sets', () => {
    for (const css of [':is(.other,.hero) a{a:1}', '.hero:not(.other){a:1}', 'details[open]{a:1}', '.hero::before{a:1}', '.hero--big > *{a:1}']) {
      expect(criticalCss(css, tokens)).toBe(css)
    }
  })

  it('keeps every width, and no fonts, print rules or answers to a pointer', () => {
    expect(criticalCss('@media (min-width:900px){.hero{a:1}.other{a:2}}@media print{.hero{a:3}}@font-face{font-family:G}.hero:hover{a:4}', tokens))
      .toBe('@media (min-width:900px){.hero{a:1}}')
  })

  it('keeps only the keyframes a kept rule names', () => {
    expect(criticalCss('.hero{animation:in 1s}.other{animation:out 1s}@keyframes in{to{a:1}}@keyframes out{to{a:2}}', tokens))
      .toBe('.hero{animation:in 1s}@keyframes in{to{a:1}}')
  })
})

describe('withCriticalCss', () => {
  const html = '<html><head><title>T</title>\n    <script type="module" crossorigin src="/m.js"></script>\n    <link rel="stylesheet" crossorigin href="/a.css">\n    <link rel="stylesheet" crossorigin href="/b.css">\n  </head><body><p class="one">Hi</p></body></html>'
  const out = withCriticalCss(html, (path: string) => (path === '/a.css' ? '.one{color:red}.two{a:1}' : 'p{margin:0}'))

  it('puts the first screen in the page and asks for the full sheets without holding the paint', () => {
    expect(out).toContain('<style data-first-screen>.one{color:red}\np{margin:0}</style>')
    const withoutScripts = out.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
    expect(withoutScripts).not.toContain('rel="stylesheet"')
    expect(withoutScripts.match(/<link rel="preload" as="style" data-full-styles crossorigin href="\/[ab]\.css">/g)).toHaveLength(2)
    expect(out.indexOf('/a.css')).toBeLessThan(out.indexOf('/b.css'))
  })

  it('keeps the plain links for a reader without scripts, and the body as it was', () => {
    expect(out).toContain('<noscript><link rel="stylesheet" crossorigin href="/a.css"><link rel="stylesheet" crossorigin href="/b.css"></noscript>')
    expect(out.slice(out.indexOf('</head>'))).toBe(html.slice(html.indexOf('</head>')))
  })

  it('leaves a document without stylesheets alone', () => {
    expect(withCriticalCss('<html><head></head><body></body></html>', () => '')).toBe('<html><head></head><body></body></html>')
  })

  it('keeps a stand-in font the page does not have yet, and no face that downloads', () => {
    const sheet = `@font-face{font-family:'Inter';src:url(/inter.woff2)}
      @font-face{font-family:'Inter Fallback';font-weight:700;src:local('Arial Bold');size-adjust:102%}
      @font-face{font-family:'Geist Fallback';src:local('Arial')}
      h1{font-family:Inter,'Inter Fallback'}`
    const read = () => sheet
    const page = `<html><head><style>@font-face{font-family:'Geist Fallback';src:local('Arial')}</style><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/b.css"></head><body><h1>Hi</h1></body></html>`
    const first = /<style data-first-screen>([\s\S]*?)<\/style>/.exec(withCriticalCss(page, read))![1]!
    expect(first).not.toContain('url(')
    expect(first).not.toContain('Geist Fallback')
    expect(first.match(/@font-face/g)).toHaveLength(1)
  })
})
