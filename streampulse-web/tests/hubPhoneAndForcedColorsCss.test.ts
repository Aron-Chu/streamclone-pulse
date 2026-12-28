import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(resolve(process.cwd(), 'src/ui/components/hub', file), 'utf8')
/** The rules inside every at-rule that starts with `head`, joined. */
const inside = (css: string, head: string) => css.split(`${head} {`).slice(1).map((rest) => rest.slice(0, rest.indexOf('\n}'))).join('\n')

describe('the Hub on the narrowest phones', () => {
  it('drops the vs usual column under 375 px, head, cell and column together, so names stay readable', () => {
    const rules = inside(read('v5/hub-v5.css'), '@media (max-width: 374px)')
    expect(rules).toMatch(/col\.k-vs[^{]*\{[^}]*display: none/)
    expect(rules).toMatch(/\.c-vs[^{]*\{[^}]*display: none/)
  })

  it('gives the viewers readout the width its longest line needs, and lets a longer one wrap', () => {
    const rules = inside(read('hub-activity-d3.css'), '@container hubact (max-width: 380px)')
    expect(rules).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 112px/)
    expect(rules).toMatch(/\.lv \{ white-space: normal; \}/)
  })
})

describe('the Hub and Emotes page in forced colours', () => {
  const forced = (file: string) => inside(read(file), '@media (forced-colors: active)')
  it('keeps the colours that are the only key to a chart', () => {
    expect(forced('hub-activity-d3.css')).toMatch(/\.sw \{ forced-color-adjust: none; \}/)
    expect(forced('v5/hub-v5-emotes-page.css')).toContain('.hv5-day')
    expect(forced('v5/hub-v5-emotes-graphs.css')).toContain('forced-color-adjust: none')
  })
})
