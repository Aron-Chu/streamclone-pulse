// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatBadgeDecorator, buildChatBadgeIndex, chatBadgeCss, decorateLine, locateChat, undecorate } from '../src/content/chatBadgeDom.ts'
import { MAX_PLAYING, NAME_EFFECTS, NAME_EFFECTS_STYLE_ID, NameEffects, ROUND_MS, nameEffectsCss } from '../src/content/chatBadgeEffects.ts'
import { chatNameEffectsMode, isChatBadgeEntry, type ChatBadgeEntry } from '../src/shared/chatBadges.ts'
import { FIXTURE_PEOPLE, chatContainer, chatLine, type ChatFixtureStyle } from './fixtures/chat-badges/chatMarkup.ts'

const STYLES: ChatFixtureStyle[] = ['native', 'bttv', 'ffz', '7tv']
/** One Supporter per effect, plus one with paint and no effect. */
const LIST: ChatBadgeEntry[] = [
  ['10000001', 'crest_glass', 3, 1, 0, 1],
  ['10000003', 'crest_etched', 2, 2, 1, 2],
  ['10000004', 'crest_halo', 4, 3, 3, 3],
  ['10000006', 'crest_new', 0, 0, 0, 4],
  ['10000005', 'another_one', 1, 1, 0],
]
/** The same people with Press, Tide and Marquee. */
const MORE: ChatBadgeEntry[] = [
  ['10000001', 'crest_glass', 3, 1, 0, 5],
  ['10000003', 'crest_etched', 2, 3, 3, 6],
  ['10000004', 'crest_halo', 4, 2, 1, 7],
]

function mount(style: ChatFixtureStyle, people = FIXTURE_PEOPLE) {
  document.body.innerHTML = `<div class="chat-column">${chatContainer(style, people.map(person => chatLine(style, person)).join(''))}</div>`
  return locateChat(document)!
}

function nameOf(login: string): Element {
  const name = [...document.querySelectorAll('[data-sp-ne]')].find(element => element.textContent?.toLowerCase().includes(login))
  if (!name) throw new Error(`no effect name for ${login}`)
  return name
}

function decorateAll(style: ChatFixtureStyle, list = LIST) {
  const { container, style: located } = mount(style)
  const index = buildChatBadgeIndex(list)
  for (const line of container.querySelectorAll(located === '7tv' ? '.seventv-message' : '.chat-line__message')) decorateLine(line, located, index)
  return container
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  document.head.innerHTML = ''
})

describe('Name effects in the signed list', () => {
  it('the 6th field is optional and 0–7; anything else still rejects the entry', () => {
    expect(isChatBadgeEntry(['123', 'ok', 0, 0, 0])).toBe(true)
    for (const effect of [0, 1, 2, 3, 4, 5, 6, 7]) expect(isChatBadgeEntry(['123', 'ok', 0, 0, 0, effect])).toBe(true)
    expect(isChatBadgeEntry(['123', 'ok', 0, 0, 0, 8])).toBe(false)
    expect(isChatBadgeEntry(['123', 'ok', 0, 0, 0, 1.5])).toBe(false)
    expect(isChatBadgeEntry(['123', 'ok', 0, 0, 0, 1, 0])).toBe(false)
    expect(NAME_EFFECTS).toEqual(['flare', 'orrery', 'gold', 'trail', 'press', 'tide', 'marquee'])
  })

  it('codes 5–7 fit the 3 bits above tier, paint and wave', () => {
    const index = buildChatBadgeIndex(MORE)
    expect(MORE.map(([id]) => index.byId.get(id)! >> 7 & 7)).toEqual([5, 6, 7])
  })

  it('the effect is packed above tier, paint and wave; a 5-field entry has none', () => {
    const index = buildChatBadgeIndex(LIST)
    expect(index.byId.get('10000004')).toBe(4 | 3 << 3 | 3 << 5 | 3 << 7)
    expect(index.byId.get('10000005')! >> 7).toBe(0)
  })

  it('an unknown stored setting reads as Full', () => {
    expect(chatNameEffectsMode('calm')).toBe('calm')
    expect(chatNameEffectsMode('off')).toBe('off')
    expect(chatNameEffectsMode('loud')).toBe('full')
    expect(chatNameEffectsMode(undefined)).toBe('full')
  })
})

describe('Name effects: marking and undecorate', () => {
  for (const style of STYLES) {
    it(`${style}: the name that carries the paint is marked with its effect; no effect, no mark`, () => {
      const container = decorateAll(style)
      const marked = [...container.querySelectorAll('[data-sp-ne]')]
      expect(marked.map(name => name.getAttribute('data-sp-ne')).sort()).toEqual(['1', '2', '3', '4'])
      for (const name of marked) expect(name.matches(style === '7tv' ? '.seventv-chat-user-username' : '.chat-author__display-name')).toBe(true)
      undecorate(container)
      expect(container.querySelector('[data-sp-ne]')).toBeNull()
    })
  }

  it('undecorate in the middle of a play puts the chat back byte for byte', () => {
    const before = mount('native').container.innerHTML
    const container = decorateAll('native')
    const effects = new NameEffects(document)
    for (const login of ['crest_glass', 'crest_halo', 'crest_new']) expect(effects.play(nameOf(login))).toBe(true)
    expect(container.querySelectorAll('.sp-ne')).toHaveLength(3)
    undecorate(container)
    expect(container.innerHTML).toBe(before)
  })
})

describe('Name effects: playing', () => {
  it('each effect adds one aria-hidden layer inside the name, then leaves nothing', () => {
    vi.useFakeTimers()
    decorateAll('native')
    const effects = new NameEffects(document)
    const name = nameOf('crest_glass')
    const host = name.parentElement!
    const before = name.outerHTML
    expect(effects.play(name, 0)).toBe(true)
    const layer = name.querySelector('.sp-ne')!
    expect(layer.getAttribute('aria-hidden')).toBe('true')
    expect(layer.textContent).toBe('')
    expect(name.hasAttribute('data-sp-ne-go')).toBe(true)
    expect(host.hasAttribute('data-sp-ne-h')).toBe(true)
    expect(layer.querySelectorAll('.sp-ne-fl').length).toBeGreaterThanOrEqual(5)
    expect(document.getElementById(NAME_EFFECTS_STYLE_ID)?.textContent).toBe(nameEffectsCss())
    vi.advanceTimersByTime(1250)
    expect(name.outerHTML).toBe(before)
    expect(host.hasAttribute('data-sp-ne-h')).toBe(false)
  })

  it('Orrery, Gold dust and Neon trail draw their own pieces; Gold dust sheens the name', () => {
    decorateAll('native')
    const effects = new NameEffects(document)
    effects.play(nameOf('crest_etched'))
    effects.play(nameOf('crest_halo'))
    effects.play(nameOf('crest_new'))
    expect(nameOf('crest_etched').querySelectorAll('.sp-ne-pl, .sp-ne-mo, .sp-ne-ob')).toHaveLength(3)
    expect(nameOf('crest_halo').hasAttribute('data-sp-ne-s')).toBe(true)
    expect(nameOf('crest_halo').querySelectorAll('.sp-ne-gd')).toHaveLength(10)
    const path = nameOf('crest_new').querySelector('svg.sp-ne-tr path')!
    expect(path.getAttribute('d')).toMatch(/^M0 8\.5 L.* L\d+(\.\d)? 8\.5$/)
    // Each trail has its own gradient id, so two trails never share one.
    expect(path.getAttribute('stroke')).toMatch(/^url\(#sp-ne-g\d+\)$/)
  })

  /** Stands in for the browser's IntersectionObserver: `hand` gives each watched element's box, as after a layout. */
  function fakeObserver() {
    type Hand = (entries: Array<{ target: Element, boundingClientRect: DOMRectReadOnly }>) => void
    const watched: Array<{ targets: Element[], callback: Hand, off: boolean }> = []
    vi.stubGlobal('IntersectionObserver', class {
      private readonly record: { targets: Element[], callback: Hand, off: boolean }
      constructor(callback: Hand) {
        this.record = { targets: [], callback, off: false }
        watched.push(this.record)
      }
      observe(target: Element) { this.record.targets.push(target) }
      disconnect() { this.record.off = true }
    })
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRectReadOnly
    const hand = (boxes: Map<Element, DOMRectReadOnly>) => {
      for (const record of watched) if (!record.off) record.callback(record.targets.map(target => ({ target, boundingClientRect: boxes.get(target) ?? box(0, 0, 0, 0) })))
    }
    return { watched, box, hand }
  }

  it('N3: in Full a line with a size gets the Neon trail all the way round it, from under the name and home again, then nothing is left', () => {
    vi.useFakeTimers()
    const { watched, box, hand } = fakeObserver()
    decorateAll('native')
    const name = nameOf('crest_new')
    const line = name.closest('.chat-line__message')!
    const before = name.outerHTML
    const effects = new NameEffects(document)
    expect(effects.play(name, 0)).toBe(true)
    // Until the browser hands the boxes over, the trail is the line under the name; nothing reads layout.
    expect(name.querySelector('svg.sp-ne-tr:not(.sp-ne-rt)')).not.toBeNull()
    expect(watched).toHaveLength(1)
    expect(watched[0].targets).toEqual([line, name])
    hand(new Map([[line, box(10, 100, 300, 40)], [name, box(60, 104, 80, 18)]]))
    expect(watched[0].off).toBe(true)
    // The layer stays inside the name, moved and sized to the whole line.
    const layer = name.querySelector<HTMLElement>(':scope > .sp-ne.sp-ne-r')!
    expect([layer.style.left, layer.style.top, layer.style.width, layer.style.height].map(parseFloat)).toEqual([-50, -4, 300, 40])
    const svg = layer.querySelector('svg.sp-ne-tr.sp-ne-rt')!
    expect(svg.getAttribute('viewBox')).toBe('0 0 300.0 40.0')
    const d = svg.querySelector('path')!.getAttribute('d')!
    expect(d.startsWith('M50.0 38.5 L')).toBe(true)
    // Along the foot, up the far end, back along the top, down the near end, with 7 px corners.
    expect(d).toContain(' H291.5 q7.0 0 7.0 -7.0 V8.5 q0 -7.0 -7.0 -7.0 H8.5 q-7.0 0 -7.0 7.0 V31.5 q0 7.0 7.0 7.0 H50.0')
    expect(d.endsWith(' H50.0')).toBe(true)
    // It plays longer than the line under the name, then leaves the name as it was.
    vi.advanceTimersByTime(ROUND_MS)
    expect(name.querySelector('.sp-ne')).not.toBeNull()
    vi.advanceTimersByTime(100)
    expect(name.outerHTML).toBe(before)
    expect(nameEffectsCss()).toContain('.sp-ne-rt path{animation:sp-ne-round 2s ')
    vi.unstubAllGlobals()
  })

  it('N3: Calm, a line with no size, and a play that ends first keep the Neon trail under the name', () => {
    vi.useFakeTimers()
    const { watched, box, hand } = fakeObserver()
    decorateAll('native')
    const name = nameOf('crest_new')
    const line = name.closest('.chat-line__message')!
    const calm = new NameEffects(document)
    calm.mode = 'calm'
    expect(calm.play(name, 0)).toBe(true)
    expect(watched).toHaveLength(0)
    expect(name.querySelector('svg.sp-ne-tr path')!.getAttribute('d')).toMatch(/^M0 8\.5 L.* L\d+(\.\d)? 8\.5$/)
    vi.advanceTimersByTime(1250)
    expect(name.querySelector('.sp-ne')).toBeNull()
    // A line the browser gives no size stays under the name.
    const full = new NameEffects(document)
    expect(full.play(name, 0)).toBe(true)
    hand(new Map([[name, box(60, 104, 80, 18)]]))
    expect(name.querySelector('.sp-ne-r')).toBeNull()
    expect(name.querySelector('svg.sp-ne-tr')).not.toBeNull()
    vi.advanceTimersByTime(2100)
    // Boxes that arrive after the play has ended draw nothing.
    const late = new NameEffects(document)
    expect(late.play(name, 5000)).toBe(true)
    vi.advanceTimersByTime(2100)
    expect(watched.at(-1)!.off).toBe(true)
    hand(new Map([[line, box(10, 100, 300, 40)], [name, box(60, 104, 80, 18)]]))
    expect(name.querySelector('.sp-ne')).toBeNull()
    vi.unstubAllGlobals()
  })

  it(`at most ${MAX_PLAYING} play at once; a slot frees when one ends`, () => {
    vi.useFakeTimers()
    decorateAll('native')
    const effects = new NameEffects(document)
    const names = ['crest_glass', 'crest_etched', 'crest_halo', 'crest_new'].map(nameOf)
    expect(names.map(name => effects.play(name, 0))).toEqual([true, true, true, false])
    vi.advanceTimersByTime(1250)
    expect(effects.play(names[3], 1250)).toBe(true)
  })

  it('Calm keeps the line and the sheen only; Off and reduced motion play nothing', () => {
    decorateAll('native')
    const effects = new NameEffects(document)
    effects.mode = 'calm'
    expect(effects.play(nameOf('crest_glass'))).toBe(false)
    expect(effects.play(nameOf('crest_etched'))).toBe(false)
    expect(effects.play(nameOf('crest_halo'))).toBe(true)
    expect(nameOf('crest_halo').querySelector('.sp-ne')).toBeNull()
    expect(nameOf('crest_halo').hasAttribute('data-sp-ne-s')).toBe(true)
    expect(effects.play(nameOf('crest_new'))).toBe(true)
    expect(nameOf('crest_new').querySelector('.sp-ne-gd, .sp-ne-fl')).toBeNull()
    expect(nameOf('crest_new').querySelector('svg.sp-ne-tr')).not.toBeNull()

    document.head.innerHTML = ''
    decorateAll('native')
    const off = new NameEffects(document)
    off.mode = 'off'
    expect(off.play(nameOf('crest_new'))).toBe(false)
    expect(document.getElementById(NAME_EFFECTS_STYLE_ID)).toBeNull()

    const reduced = new NameEffects(document)
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }))
    try {
      expect(reduced.play(nameOf('crest_new'))).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a name 7TV already paints keeps its paint: Gold dust drops the sheen, keeps the dust', () => {
    const { container } = mount('7tv', [{ login: 'crest_halo', display: 'Crest_Halo', sevenTvPaint: true }])
    decorateLine(container.querySelector('.seventv-message')!, '7tv', buildChatBadgeIndex(LIST))
    const effects = new NameEffects(document)
    const name = nameOf('crest_halo')
    expect(effects.play(name)).toBe(true)
    expect(name.hasAttribute('data-sp-ne-s')).toBe(false)
    expect(name.querySelectorAll('.sp-ne-gd')).toHaveLength(10)
  })

  it('pointing at a name plays it again only after it has rested', () => {
    vi.useFakeTimers()
    decorateAll('native')
    const effects = new NameEffects(document)
    const name = nameOf('crest_new')
    expect(effects.play(name, 0)).toBe(true)
    vi.advanceTimersByTime(1250)
    expect(effects.replay(name, 1600)).toBe(false)
    expect(effects.replay(name, 1700)).toBe(true)
  })
})

describe('Name effects: Press, Tide and Marquee', () => {
  it('Press prints three inks of the name as CSS content, so the name keeps its own text; Calm starts them closer', () => {
    vi.useFakeTimers()
    decorateAll('native', MORE)
    const effects = new NameEffects(document)
    const name = nameOf('crest_glass')
    const before = name.outerHTML
    expect(effects.play(name, 0)).toBe(true)
    const inks = [...name.querySelectorAll<HTMLElement>('.sp-ne-pr')]
    expect(inks.map(ink => ink.getAttribute('data-t'))).toEqual(['Crest_Glass', 'Crest_Glass', 'Crest_Glass'])
    expect(inks.map(ink => ink.style.getPropertyValue('--y'))).toEqual(['-3.0px', '2.0px', '4.0px'])
    expect(name.textContent).toBe('Crest_Glass')
    expect(name.hasAttribute('data-sp-ne-s')).toBe(false)
    vi.advanceTimersByTime(1250)
    expect(name.outerHTML).toBe(before)

    effects.mode = 'calm'
    expect(effects.play(name, 2000)).toBe(true)
    expect([...name.querySelectorAll<HTMLElement>('.sp-ne-pr')].map(ink => ink.style.getPropertyValue('--y'))).toEqual(['-1.0px', '0.7px', '1.4px'])
  })

  it('Tide paints the letters with no layer, in Full and Calm; a name 7TV paints plays nothing', () => {
    vi.useFakeTimers()
    decorateAll('native', MORE)
    const effects = new NameEffects(document)
    const name = nameOf('crest_etched')
    expect(effects.play(name, 0)).toBe(true)
    expect(name.getAttribute('data-sp-ne-s')).toBe('w')
    expect(name.querySelector('.sp-ne')).toBeNull()
    vi.advanceTimersByTime(1250)
    expect(name.hasAttribute('data-sp-ne-s')).toBe(false)
    effects.mode = 'calm'
    expect(effects.play(name, 2000)).toBe(true)
    expect(name.getAttribute('data-sp-ne-s')).toBe('w')

    const { container } = mount('7tv', [{ login: 'crest_etched', display: 'crest_etched', sevenTvPaint: true }])
    decorateLine(container.querySelector('.seventv-message')!, '7tv', buildChatBadgeIndex(MORE))
    expect(new NameEffects(document).play(nameOf('crest_etched'))).toBe(false)
    expect(document.querySelector('[data-sp-ne-s], [data-sp-ne-go]')).toBeNull()
  })

  it('Marquee lights its bulbs top then bottom; Calm shows them unlit', () => {
    decorateAll('native', MORE)
    const effects = new NameEffects(document)
    const name = nameOf('crest_halo')
    expect(effects.play(name)).toBe(true)
    expect(name.querySelectorAll('.sp-ne-mq')).toHaveLength(4)
    expect([...name.querySelectorAll<HTMLElement>('.sp-ne-ml')].map(bulbs => [bulbs.classList.contains('sp-ne-mb'), bulbs.style.getPropertyValue('--dl')])).toEqual([[false, '60ms'], [true, '540ms']])

    document.head.innerHTML = ''
    decorateAll('native', MORE)
    const calm = new NameEffects(document)
    calm.mode = 'calm'
    expect(calm.play(nameOf('crest_halo'))).toBe(true)
    expect(nameOf('crest_halo').querySelectorAll('.sp-ne-mq')).toHaveLength(2)
    expect(nameOf('crest_halo').querySelector('.sp-ne-ml')).toBeNull()
  })

  it('undecorate in the middle of all three puts the chat back byte for byte', () => {
    const before = mount('native').container.innerHTML
    const container = decorateAll('native', MORE)
    const effects = new NameEffects(document)
    for (const login of ['crest_glass', 'crest_etched', 'crest_halo']) expect(effects.play(nameOf(login))).toBe(true)
    undecorate(container)
    expect(container.innerHTML).toBe(before)
  })

  it('each has its light-theme colours, and Tide runs on every paint wave', () => {
    const css = nameEffectsCss()
    for (const rule of ['.sp-ne-pr{mix-blend-mode:multiply}', 'span[data-sp-ne-s=w]{--sp-tw:', '.sp-ne-ml{--sp-q:']) expect(css).toContain(`html.tw-root--theme-light ${rule}`)
    for (const wave of [0, 1, 2, 3]) expect(css).toContain(`span[data-sp-paint][data-sp-wave="${wave}"][data-sp-ne-s=w]{background-image:var(--sp-tw),`)
  })
})

describe('Name effects in the decorator', () => {
  it('a line arriving live plays; history at attach and a burst over 10 lines never do; hover replays', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    const { container } = mount('native')
    const decorator = new ChatBadgeDecorator(document)
    decorator.setList(LIST)
    decorator.start()
    expect(container.querySelectorAll('[data-sp-ne]')).toHaveLength(4)
    expect(container.querySelector('.sp-ne, [data-sp-ne-s]')).toBeNull()

    const template = document.createElement('template')
    template.innerHTML = Array.from({ length: 11 }, () => chatLine('native', FIXTURE_PEOPLE[5])).join('')
    container.append(...template.content.childNodes)
    await Promise.resolve()
    expect(container.querySelector('.sp-ne')).toBeNull()

    template.innerHTML = chatLine('native', FIXTURE_PEOPLE[5])
    container.append(...template.content.childNodes)
    await Promise.resolve()
    const live = container.lastElementChild!.querySelector('[data-sp-ne]')!
    expect(live.querySelector('svg.sp-ne-tr')).not.toBeNull()

    vi.advanceTimersByTime(2000)
    expect(live.querySelector('.sp-ne')).toBeNull()
    live.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(live.querySelector('svg.sp-ne-tr')).not.toBeNull()

    decorator.setNameEffects('off')
    vi.advanceTimersByTime(2000)
    live.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(live.querySelector('.sp-ne')).toBeNull()

    decorator.stop()
    expect(document.querySelector('[data-sp-ne], [data-sp-ne-h], .sp-ne')).toBeNull()
    expect(document.getElementById(NAME_EFFECTS_STYLE_ID)).toBeNull()
  })
})

describe('Name effects stylesheet', () => {
  it('is its own sheet, added with the first play; the crest sheet stays still and unchanged', () => {
    expect(chatBadgeCss(false)).not.toMatch(/sp-ne|@keyframes/)
    const css = nameEffectsCss()
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.sp-ne\{display:none\}/)
    expect(css.lastIndexOf('prefers-reduced-motion')).toBeGreaterThan(css.lastIndexOf('@keyframes'))
    // The layer never takes clicks and sits behind the letters.
    expect(css).toMatch(/\.sp-ne\{[^}]*z-index:-1;[^}]*pointer-events:none/)
    // Twitch's colours are never overridden: no bare color, no letter changes.
    expect(css).not.toMatch(/(^|[^-])color\s*:/)
    // Every effect runs 1.2 s at most.
    for (const match of css.matchAll(/animation:[\w-]+ (\d+)ms/g)) expect(Number(match[1])).toBeLessThanOrEqual(1200)
  })
})
