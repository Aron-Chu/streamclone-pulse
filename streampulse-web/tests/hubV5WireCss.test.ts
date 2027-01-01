import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
const css = read('src/ui/components/hub/v5/hub-v5.css')
const wireCss = read('src/ui/components/hub/v5/hub-v5-wire.css')

/** The sections one rule of the hub's reset covers, by what it styles in them. */
const sectionsOf = (styles: string) => {
  const rule = [...css.matchAll(/\n\.hub-v5 :is\((\.hv5-mast,[^)]*)\) ([^{]*?)(?:,\n[^{]*)? \{/g)].filter((match) => match[2] === styles)
  expect(rule, styles).toHaveLength(1)
  return rule[0]![1]!.split(', ')
}

describe('the live wire and the emote strip take the hub’s section reset (surface audit, 23 Dec)', () => {
  it('names the wire in each list, or the browser’s grey buttons and blue links show through', () => {
    for (const styles of [':is(h1, h2, h3, p, ol, ul)', 'a', 'a:hover', ':is(button, input)', 'button']) {
      expect(sectionsOf(styles), styles).toContain('.hw-wire')
    }
  })

  it('names the strip where it has text and links; its switch has a reset of its own', () => {
    for (const styles of [':is(h1, h2, h3, p, ol, ul)', 'a', 'a:hover']) expect(sectionsOf(styles), styles).toContain('.hw-strip')
    expect(wireCss).toMatch(/\.hw-strip \.hw-st-seg button \{[^}]*border: 0; background: none;/)
  })

  it('keeps a plain row’s reason whole and lets the game give way', () => {
    expect(wireCss).toMatch(/\n\.hub-v5 \.hw-why \{ flex: none; \}/)
    expect(wireCss).toMatch(/\n\.hub-v5 \.hw-game \{ min-width: 0; overflow: hidden;[^}]*text-overflow: ellipsis; \}/)
  })
})

describe('the emote hover card', () => {
  it('is wide enough for its longest unbroken piece, and stays inside a phone', () => {
    expect(css).toMatch(/\n\.hv5-emc \.hv5-ec-dl dd > span \{ white-space: nowrap; \}/)
    expect(css).toMatch(/\n\.hv5-layer\.hv5-emc \{ width: 320px; max-width: calc\(100vw - 16px\); \}/)
  })
})

describe('the Channels table on a narrow window', () => {
  it('moves the game under the name at the width the open row’s span reads', () => {
    const width = /const NO_GAME_COLUMN = '(\(max-width: \d+px\))'/.exec(read('src/ui/components/hub/v5/HubV5Channels.tsx'))?.[1]
    expect(width).toBe('(max-width: 859px)')
    const block = css.slice(css.indexOf(`@media ${width} {`))
    expect(block.slice(0, block.indexOf('\n}'))).toMatch(/\.hv5-ch5 col\.k-gm,\s*\.hv5-ch5 \.c-gm \{ display: none; \}\s*\.hv5-ch5-g2 \{ display: -webkit-box;/)
  })
})
