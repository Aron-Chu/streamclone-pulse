/**
 * The Hub's "Emotes right now" (board g-emotes ★A): the providers' shares in one bar and its key, a Most used |
 * Rising switch, and ranked rows linking to the Emotes page, each picture falling back to the small file and
 * then to its initials. Synthetic points; no live API.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import { EMOTE_STRIP_TIP, EMOTE_STRIP_TIP_RISE, HubV5EmoteStrip } from '../src/ui/components/hub/v5/HubV5EmoteStrip'
import { emoteMapId, emoteVariant } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'
import { TREND_NEW_LABEL } from '../src/ui/components/hub/v5/hubV5EmoteTrendModel'

const SLOT = 6 * 60_000
const T0 = Date.UTC(2026, 11, 10, 0, 0)
const SEVENTV = 'https://cdn.7tv.app/emote/01ABC/1x.webp'

type Plan = { name: string; provider: string; before: number; hour: number; imageUrl?: string }

/** `buckets` closed 6-minute intervals, the last 10 of them the last hour. */
function points(plans: readonly Plan[], buckets = 40): HubActivityPoint[] {
  return Array.from({ length: buckets }, (_, i) => {
    const inHour = i >= buckets - 10
    const topEmotes: HubBucketEmote[] = plans
      .map((p) => ({ name: p.name, provider: p.provider, imageUrl: p.imageUrl, count: inHour ? p.hour : p.before }))
      .filter((e) => e.count > 0)
    return { t: T0 + i * SLOT, chat: 100, seventv: 10, viewers: 1000, bucketComplete: true, topEmotes }
  })
}

// this hour: Twitch 600 uses, 7TV 150, FFZ 250 (monkaS five times its pace), no BTTV
const MIX: Plan[] = [
  { name: 'Kappa', provider: 'twitch', before: 60, hour: 60 },
  { name: 'KEKW', provider: 'seventv', before: 35, hour: 15, imageUrl: SEVENTV },
  { name: 'monkaS', provider: 'ffz', before: 5, hour: 25 },
]

const href = (name: string) => `/analytics/emotes?emote=${name}&emoteVariant=${emoteVariant(emoteMapId(MIX.find(p => p.name === name)!))}`

const strip = (pts: HubActivityPoint[]) => render(<MemoryRouter><HubV5EmoteStrip points={pts} bucketMinutes={6} /></MemoryRouter>)

afterEach(() => cleanup())

describe('Emotes right now', () => {
  it('shows each provider’s share of the hour’s uses, then the most used emotes ranked, linking to the Emotes page', () => {
    strip(points(MIX))
    expect(screen.getByText('Last hour · 3 emotes · % of counted uses')).toBeTruthy()
    const key = screen.getByRole('list', { name: 'Uses by provider, last hour' })
    // BTTV had no emote in a top 10: a dash on screen and words for a screen reader, never "0%" (data audit C7)
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Twitch 60%', '7TV 15%', 'BTTV –none in a top 10', 'FFZ 25%'])
    expect(within(key).getAllByRole('listitem')[2]!.querySelector('[aria-hidden="true"]')!.textContent).toBe('–')
    const rows = screen.getByRole('list', { name: 'Most used, last hour' })
    const links = within(rows).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([href('Kappa'), href('monkaS'), href('KEKW')])
    expect(links[0]!.textContent).toContain('1. Kappa, Twitch, 60% of counted uses, at least 600 counted uses in the last hour. Opens it on the Emotes page.')
    // what the counts leave out sits behind the header's (i), one press away
    const tip = screen.getByRole('button', { name: 'About these emotes' })
    fireEvent.click(tip)
    expect(screen.getByText(`${EMOTE_STRIP_TIP} ${EMOTE_STRIP_TIP_RISE}`)).toBeTruthy()
  })

  it('switches to Rising: the emotes most above their own pace, with their extra uses', () => {
    strip(points(MIX))
    const most = screen.getByRole('button', { name: 'Most used' })
    const rising = screen.getByRole('button', { name: 'Rising' })
    expect(most.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(rising)
    expect(rising.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('list', { name: 'Most used, last hour' })).toBeNull()
    const rows = within(screen.getByRole('list', { name: 'Rising in the last hour' })).getAllByRole('link')
    expect(rows[0]!.getAttribute('href')).toBe(href('monkaS'))
    expect(rows[0]!.querySelector('.hw-st-up')!.textContent).toBe('+150')
  })

  it('on Rising, puts the emotes new to the top 10 under a thin label after the measured rises, ranks running on (call 38)', () => {
    const { container } = strip(points([...MIX, { name: 'Fresh', provider: 'seventv', before: 0, hour: 40 }]))
    fireEvent.click(screen.getByRole('button', { name: 'Rising' }))
    const measured = within(screen.getByRole('list', { name: 'Rising in the last hour' })).getAllByRole('link')
    expect(measured.map((a) => a.getAttribute('href'))).toEqual([href('monkaS')])
    const fresh = screen.getByRole('list', { name: TREND_NEW_LABEL })
    expect(fresh.getAttribute('start')).toBe('2')
    const row = within(fresh).getByRole('link')
    expect(row.querySelector('.hw-st-rk')!.textContent).toBe('2')
    expect(row.querySelector('.hw-st-up')!.textContent).toBe('+400')
    expect(row.textContent).toContain('2. Fresh, 7TV, at least 400 uses in the last hour, 400 uses this hour and none before it.')
    // one box keeps the eight rows' height, so the switch never moves the foot
    expect(container.querySelectorAll('[data-mode="rise"]')).toHaveLength(1)
    expect(container.querySelector('[data-mode="rise"] > .hw-st-sub')!.textContent).toBe(TREND_NEW_LABEL)
  })

  it('with no hour to tell apart, ranks the window, says so, and offers no Rising', () => {
    strip(points(MIX, 5))
    expect(screen.queryByRole('button', { name: 'Rising' })).toBeNull()
    expect(screen.getByRole('list', { name: /^Most used, last / })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'About these emotes' }))
    expect(screen.getByText(EMOTE_STRIP_TIP)).toBeTruthy()
  })

  it('draws the 2x file, falls back to the 1x file, then to the name’s initials', () => {
    const { container } = strip(points(MIX))
    const row = [...container.querySelectorAll('.hw-st-r')].find((r) => r.getAttribute('href') === href('KEKW'))!
    const img = () => row.querySelector('img')
    expect(img()!.getAttribute('src')).toBe('https://cdn.7tv.app/emote/01ABC/2x.webp')
    fireEvent.error(img()!)
    expect(img()!.getAttribute('src')).toBe(SEVENTV)
    fireEvent.error(img()!)
    expect(img()).toBeNull()
    expect(row.querySelector('.hw-st-ph')!.textContent).toBe('KE')
  })

  it('says when nothing was counted', () => {
    strip([])
    expect(screen.getByText('No emotes counted in this window yet.')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Which emotes' })).toBeNull()
  })
})

describe('the strip’s heading matches what it counts', () => {
  it('says right now for the last hour, and not for days with no hour to tell apart', () => {
    const view = strip(points(MIX))
    expect(screen.getByRole('heading', { name: 'Emotes right now' })).toBeTruthy()
    view.unmount()
    // three-hour intervals over 5 days: the counts are the whole range's
    const days = points(MIX).map((p, i) => ({ ...p, t: T0 + i * 3 * 60 * 60_000 }))
    render(<MemoryRouter><HubV5EmoteStrip points={days} bucketMinutes={180} /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Top emotes' })).toBeTruthy()
    expect(screen.getByText('Last 5 days · 3 emotes · % of counted uses')).toBeTruthy()
  })
})
