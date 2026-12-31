// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EmoteRow, StillEmote } from '../src/popup/EmoteRow.tsx'
import { emoteImage } from '../src/popup/popupModel.ts'
import type { HubSnapshot } from '../src/shared/hubSnapshot.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const EMOTES = [
  { name: 'KEKW', count: 900, imageUrl: 'https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/4x.webp' },
  { name: 'catJAM', count: 800, imageUrl: 'https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/2x.webp' },
  { name: 'ffzDance', count: 700, imageUrl: 'https://cdn.frankerfacez.com/emoticon/720507/animated/2' },
  { name: 'ffzPlain', count: 600, imageUrl: 'https://cdn.frankerfacez.com/emoticon/128054/4' },
  { name: 'Mystery', count: 500, imageUrl: 'https://evil.example/emote.gif' },
  { name: 'Kappa', count: 400, imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' },
] as unknown as HubSnapshot['topEmotes']

describe('popup emote row (MO8)', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root?.unmount())
    container?.remove()
    root = null
    container = null
  })

  it('knows a still for 7TV, Twitch and FFZ plain pictures, and none for BTTV, FFZ animated or unknown hosts', () => {
    expect(emoteImage('https://cdn.frankerfacez.com/emoticon/128054/4')?.still).toBe('https://cdn.frankerfacez.com/emoticon/128054/4')
    expect(emoteImage('https://cdn.frankerfacez.com/emoticon/720507/animated/2')?.still).toBeNull()
    expect(emoteImage('https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/2x.webp')?.still).toBeNull()
    expect(emoteImage('https://evil.example/emote.gif')).toBeNull()
  })

  it('renders only still pictures; an emote with none shows its name in place of the picture', async () => {
    await act(async () => { root!.render(<EmoteRow emotes={EMOTES} />) })
    const ticks = Array.from(container!.querySelectorAll('.pp-emotes li'))
    expect(ticks.map(tick => tick.querySelector('img')?.getAttribute('src') ?? null)).toEqual([
      'https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/2x_static.webp',
      null,
      null,
      'https://cdn.frankerfacez.com/emoticon/128054/4',
      null,
      'https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/2.0',
    ])
    // No animated source anywhere in the row.
    const srcs = Array.from(container!.querySelectorAll('img'), img => img.getAttribute('src') ?? '')
    expect(srcs.some(src => /betterttv|\/animated\/|evil\.example|\/default\//.test(src) || src.endsWith('/2x.webp'))).toBe(false)
    expect(ticks.map(tick => tick.textContent)).toEqual(['900', 'catJAM800', 'ffzDance700', '600', 'Mystery500', '400'])
  })

  it('the top emote picture uses the same still rule (StillEmote)', async () => {
    const srcOf = async (imageUrl: string | null) => {
      await act(async () => { root!.render(<StillEmote imageUrl={imageUrl} className="pp-emote" />) })
      return container!.querySelector('img.pp-emote')?.getAttribute('src') ?? null
    }
    expect(await srcOf(EMOTES[0].imageUrl)).toBe('https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/2x_static.webp')
    expect(await srcOf(EMOTES[3].imageUrl)).toBe('https://cdn.frankerfacez.com/emoticon/128054/4')
    expect(await srcOf(EMOTES[1].imageUrl)).toBeNull()
    expect(await srcOf(EMOTES[2].imageUrl)).toBeNull()
    expect(await srcOf(null)).toBeNull()
    await srcOf(EMOTES[0].imageUrl)
    const img = container!.querySelector('img')!
    await act(async () => { img.dispatchEvent(new Event('error')) })
    expect(container!.querySelector('img')).toBeNull()
  })

  it('a picture that fails to load gives its place to the name', async () => {
    await act(async () => { root!.render(<EmoteRow emotes={EMOTES.slice(0, 1)} />) })
    const img = container!.querySelector('img')!
    await act(async () => { img.dispatchEvent(new Event('error')) })
    expect(container!.querySelector('img')).toBeNull()
    expect(container!.querySelector('.pp-emotes li')?.textContent).toBe('KEKW900')
  })

  it('shows six at most, and reads out what it shows', async () => {
    await act(async () => { root!.render(<EmoteRow emotes={[...EMOTES, { ...EMOTES[0], name: 'Seventh' }]} />) })
    expect(container!.querySelectorAll('.pp-emotes li')).toHaveLength(6)
    expect(container!.querySelector('.pp-sr')?.textContent).toBe('Top emotes in the last 30 minutes: KEKW, 900 uses; catJAM, 800 uses; ffzDance, 700 uses; ffzPlain, 600 uses; Mystery, 500 uses; Kappa, 400 uses.')
  })
})
