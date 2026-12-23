/**
 * The Emotes page's Providers card: each provider's share of the window's counted uses (and of the last
 * hour's, with a pace), from the emote map's own aggregates, and its rows as switches for the map.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import { HubV5EmoteProviders, PROVIDERS_FOOT, providerRowWords } from '../src/ui/components/hub/v5/HubV5EmoteProviders'
import { emoteMapData } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import { emoteProviderShares } from '../src/ui/components/hub/v5/hubV5EmoteProvidersModel'

const SLOT = 6 * 60_000
const T0 = Date.UTC(2026, 11, 10, 0, 0)

type Plan = { name: string; provider: string; before: number; hour: number }

/** `buckets` closed 6-minute intervals, the last 10 of them the last hour. */
function points(plans: readonly Plan[], buckets = 40): HubActivityPoint[] {
  return Array.from({ length: buckets }, (_, i) => {
    const inHour = i >= buckets - 10
    const topEmotes: HubBucketEmote[] = plans
      .map((p) => ({ name: p.name, provider: p.provider, count: inHour ? p.hour : p.before }))
      .filter((e) => e.count > 0)
    return { t: T0 + i * SLOT, chat: 100, seventv: 10, viewers: 1000, bucketComplete: true, topEmotes }
  })
}
const data = (plans: readonly Plan[], buckets?: number) => emoteMapData(points(plans, buckets), 6)!

// 40 intervals: Twitch 2,400 uses (600 this hour), 7TV 1,200 (150), FFZ 400 (250), no BTTV
const MIX: Plan[] = [
  { name: 'Kappa', provider: 'twitch', before: 60, hour: 60 },
  { name: 'KEKW', provider: 'seventv', before: 35, hour: 15 },
  { name: 'monkaS', provider: 'ffz', before: 5, hour: 25 },
]

afterEach(() => cleanup())

describe('emoteProviderShares', () => {
  it('gives the four providers in the switch’s order, with shares of the window and of the hour', () => {
    const rows = emoteProviderShares(data(MIX))
    expect(rows.map((r) => r.field)).toEqual(['twitch', 'seventv', 'bttv', 'ffz'])
    expect(rows.map((r) => r.name)).toEqual(['Twitch', '7TV', 'BTTV', 'FFZ'])
    const [twitch, seventv, bttv, ffz] = rows
    expect([twitch!.n, twitch!.uses, twitch!.shareText, twitch!.hourText]).toEqual([1, 2400, '60%', '60%'])
    expect([seventv!.shareText, seventv!.hourText]).toEqual(['30%', '15%'])
    expect([ffz!.shareText, ffz!.hourText]).toEqual(['10%', '25%'])
    // none counted in a top 10 is not a measured zero (data audit C7): a dash, as Most used writes it
    expect([bttv!.n, bttv!.uses, bttv!.shareText, bttv!.hourText, bttv!.w]).toEqual([0, 0, '–', '–', 0])
    expect(rows.reduce((s, r) => s + r.w, 0)).toBeCloseTo(1)
  })

  it('adds Other only when an emote with no known provider has uses', () => {
    expect(emoteProviderShares(data(MIX)).some((r) => r.field === 'other')).toBe(false)
    const rows = emoteProviderShares(data([...MIX, { name: 'Mystery', provider: 'somewhere', before: 10, hour: 10 }]))
    expect(rows.map((r) => r.field)).toEqual(['twitch', 'seventv', 'bttv', 'ffz', 'other'])
    expect(rows.at(-1)!.name).toBe('Other')
  })

  it('has no hour share while the window is only an hour long, and nothing without counts', () => {
    const short = data(MIX, 10)
    expect(short.paceOk).toBe(false)
    expect(emoteProviderShares(short).every((r) => r.hourText === null)).toBe(true)
    expect(emoteProviderShares(null)).toEqual([])
  })

  it('says each row in words', () => {
    const d = data(MIX)
    const [twitch, , bttv] = emoteProviderShares(d)
    expect(providerRowWords(twitch!, d.windowLabel)).toBe(`Twitch, 60% of counted uses in the last ${d.windowLabel}, 60% of the last hour’s, 1 emote`)
    expect(providerRowWords(bttv!, d.windowLabel)).toBe(`BTTV, no emote made a top 10 in the last ${d.windowLabel}`)
  })

  it('says a provider with uses in the day but none counted this hour in words, not as a dash or 0%', () => {
    const d = data([...MIX, { name: 'catJAM', provider: 'bttv', before: 10, hour: 0 }])
    const bttv = emoteProviderShares(d).find((r) => r.field === 'bttv')!
    expect(bttv.hourText).toBe('–')
    expect(providerRowWords(bttv, d.windowLabel)).toBe(`BTTV, ${bttv.shareText} of counted uses in the last ${d.windowLabel}, none in a top 10 in the last hour, 1 emote`)
  })
})

describe('HubV5EmoteProviders', () => {
  const rowOf = (container: HTMLElement, field: string) => container.querySelector<HTMLElement>(`.hv5-epv-r[data-field="${field}"]`)!

  it('holds its place while loading, and shows nothing once there is nothing to share', () => {
    const { container, rerender } = render(<HubV5EmoteProviders data={null} loading provider="all" onPick={() => {}} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Providers' })).toBeTruthy()
    expect(container.querySelector('section')!.getAttribute('aria-busy')).toBe('true')
    expect(container.querySelector('.hv5-epv-skel')).toBeTruthy()
    rerender(<HubV5EmoteProviders data={null} provider="all" onPick={() => {}} />)
    expect(container.querySelector('section')).toBeNull()
  })

  it('draws a row per provider with its bar, its shares and its words', () => {
    const d = data(MIX)
    const { container } = render(<HubV5EmoteProviders data={d} provider="all" onPick={() => {}} />)
    expect(container.querySelector('section')!.hasAttribute('data-hour')).toBe(true)
    expect([...container.querySelectorAll('.hv5-epv-cols span')].map((s) => s.textContent)).toEqual([d.windowLabel, 'Last hour'])
    const twitch = rowOf(container, 'twitch')
    expect(twitch.getAttribute('aria-pressed')).toBe('false')
    expect([...twitch.querySelectorAll('.hv5-epv-v')].map((v) => v.textContent)).toEqual(['60%', '60%'])
    expect((twitch.querySelector('.hv5-epv-fill') as HTMLElement).style.getPropertyValue('--w')).toBe('0.6')
    // a provider with no uses draws no sliver
    expect((rowOf(container, 'bttv').querySelector('.hv5-epv-fill') as HTMLElement).style.getPropertyValue('--w')).toBe('0')
    expect(screen.getByRole('button', { name: `7TV, 30% of counted uses in the last ${d.windowLabel}, 15% of the last hour’s, 1 emote` })).toBeTruthy()
    expect(screen.getByText(PROVIDERS_FOOT)).toBeTruthy()
  })

  it('sets the map’s switch: a row shows that provider alone, the pressed row all of them, an empty one nothing', () => {
    const onPick = vi.fn()
    const { container, rerender } = render(<HubV5EmoteProviders data={data(MIX)} provider="all" onPick={onPick} />)
    fireEvent.click(rowOf(container, 'ffz'))
    expect(onPick).toHaveBeenLastCalledWith('ffz')
    const bttv = rowOf(container, 'bttv')
    expect(bttv.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(bttv)
    expect(onPick).toHaveBeenCalledTimes(1)
    rerender(<HubV5EmoteProviders data={data(MIX)} provider="ffz" onPick={onPick} />)
    expect(rowOf(container, 'ffz').getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('section')!.hasAttribute('data-one')).toBe(true)
    fireEvent.click(rowOf(container, 'ffz'))
    expect(onPick).toHaveBeenLastCalledWith('all')
  })

  it('draws Other as a plain row, since the map’s switch has no place for it', () => {
    const { container } = render(<HubV5EmoteProviders data={data([...MIX, { name: 'Mystery', provider: 'somewhere', before: 10, hour: 10 }])} provider="all" onPick={() => {}} />)
    const other = rowOf(container, 'other')
    expect(other.tagName).toBe('SPAN')
    expect(container.querySelectorAll('button.hv5-epv-r')).toHaveLength(4)
  })

  it('has one column while the window is only an hour long', () => {
    const { container } = render(<HubV5EmoteProviders data={data(MIX, 10)} provider="all" onPick={() => {}} />)
    expect(container.querySelector('section')!.hasAttribute('data-hour')).toBe(false)
    expect(container.querySelectorAll('.hv5-epv-hr')).toHaveLength(0)
  })
})
