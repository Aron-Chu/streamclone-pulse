// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { quarterBars, recentRate } from '../src/lib/kickPages'
import { resolvePageMetadata } from '../src/lib/pageMetadata'
import KickChannelPage from '../src/routes/public/KickChannelPage'
import KickPage from '../src/routes/public/KickPage'

const api = vi.hoisted(() => ({ read: vi.fn(), hub: vi.fn() }))
vi.mock('../src/lib/apiClient', async (original) => ({ ...await original<object>(), apiClient: api.read }))
vi.mock('../src/lib/publicHub', async (original) => ({ ...await original<object>(), fetchPublicHubBase: api.hub }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const MIN = 60_000, END = Date.parse('2027-01-01T12:00:00Z'), START = END - 1440 * MIN
const iso = (at: number) => new Date(at).toISOString()
const kick = { schemaVersion: 1, platform: 'kick', generatedAt: iso(END) }
const DAYS = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']
const ranked = (slug: string, chat: number, more: object = {}) => ({ slug, name: slug, chat, days: DAYS.map(() => chat / 7), ...more })
const top = [ranked('alpha', 7000, { name: 'Alpha', days: [1000, null, 1000, 1000, 1000, 2000, 1000], timesUsual: 2.4 }), ranked('beta', 3500, { timesUsual: 1.1 }), ...Array.from({ length: 10 }, (_, i) => ranked(`small${i}`, 700 - i))]
const ranking = (window = '7d', channels: object[] = top) => ({ ...kick, window, days: DAYS, channels })
const list = (change: object = {}) => ({ ...kick, countingNow: true, total: 14, channels: [{ slug: 'beta', chatPerMin: 90.4 }, { slug: 'alpha', chatPerMin: 12 }, { slug: 'unranked' }], ...change })
const minutes = [{ t: iso(START), chat: 5 }, { t: iso(END - 10 * MIN), chat: 30 }, { t: iso(END - 2 * MIN), chat: 50 }]
const channel = (change: object = {}) => ({ ...kick, slug: 'alpha', counted: true, countingNow: true, chatActive: true, start: iso(START), end: iso(END), totals: { partlyMinutes: 0 }, minutes, ...change })
const hubPoint = (i: number) => ({ t: START + i * 5 * MIN, bucketComplete: true })
const hub = { hubEndpointOk: true, data: { activity: { points: Array.from({ length: 288 }, (_, i) => hubPoint(i)), kick: { bucketMinutes: 5, channels: 14, complete: true, points: [{ t: START, chat: 500 }, { t: START + 15 * MIN, chat: 1000 }] } } } }

/** What the server says to each address. An Error is a failed read. */
let answers: Record<string, unknown>
let host: HTMLDivElement
let root: Root
const mount = async (path: string) => {
  await act(async () => { root.render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/kick" element={<KickPage />} /><Route path="/kick/:slug" element={<KickChannelPage />} /></Routes></MemoryRouter>) })
  return host.querySelector('article')!
}
const button = (name: string) => [...host.querySelectorAll('button')].find((one) => one.textContent === name)!
const click = (name: string) => act(async () => button(name).click())
const box = (title: string) => [...host.querySelectorAll('section')].find((one) => one.querySelector('h2')?.textContent === title)
const type = (value: string) => act(async () => {
  const input = host.querySelector('input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  answers = { '/v1/public/kick': list(), '/v1/public/kick-ranking?window=7d': ranking(), '/v1/public/kick-ranking?window=24h': ranking('24h', [ranked('beta', 900), ranked('alpha', 800)]), '/v1/public/kick/alpha': channel() }
  api.read.mockImplementation(async (path: string) => {
    const data = answers[path]
    if (data === undefined || data instanceof Error) throw data ?? new Error(`404 ${path}`)
    return { data }
  })
  api.hub.mockResolvedValue(hub)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllEnvs(); vi.clearAllMocks() })

describe('the Kick ranking', () => {
  it('ranks by chat and says what it is a ranking of', async () => {
    const page = await mount('/kick')
    expect(page.querySelector('.wp-lead')!.textContent).toBe('Alpha leads the last 7 days with 7,000 messages.')
    const rows = page.querySelectorAll('.wp-rank > li')
    expect(rows).toHaveLength(10)
    expect(rows[0]!.querySelector('a')!.getAttribute('href')).toBe('/kick/alpha')
    expect(page.textContent).toContain('Ranked by chat messages, not viewers. We have no viewer history for Kick. We count chat in 14 Kick channels, not all of them.')
    expect(page.textContent).not.toMatch(/\blive\b|\bnow\b|offline/i)
  })
  it('draws a day we did not record as a gap, not as no chat', async () => {
    const bars = (await mount('/kick')).querySelector('.wp-rank > li')!.querySelectorAll('.wp-mini > span')
    expect([...bars].map((bar) => bar.classList.contains('is-gap'))).toEqual([false, true, false, false, false, false, false])
    expect(host.querySelector('.wp-rank .wp-value')!.textContent).toBe('7,000 messages, 1 of the last 7 days without a full count')
    expect(box('Most chat')!.querySelector('.wp-key')!.textContent).toBe('No full count')
  })
  it('switches the period, and never shows one period under another’s name', async () => {
    const page = await mount('/kick')
    await click('24 hours')
    expect(page.querySelector('.wp-lead')!.textContent).toBe('beta leads the last 24 hours with 900 messages.')
    expect(button('24 hours').getAttribute('aria-pressed')).toBe('true')
    answers['/v1/public/kick-ranking?window=30d'] = ranking('7d')
    await click('30 days')
    expect(box('Most chat')!.textContent).toContain('We couldn’t load the ranking.')
    expect(page.querySelector('.wp-rank')).toBeNull()
    // The rest of the page keeps the names and numbers it had, under the period they are for.
    expect(page.querySelector('.wp-lead')!.textContent).toBe('beta leads the last 24 hours with 900 messages.')
    expect(box('Busiest recently')!.textContent).toContain('beta90 a minute')
  })
  it('shows the rest and puts the keyboard on the first new row', async () => {
    const page = await mount('/kick')
    await click('Show all 12 channels')
    expect(page.querySelectorAll('.wp-rank > li')).toHaveLength(12)
    expect(document.activeElement!.textContent).toBe('small8')
    button('Show fewer').scrollIntoView = vi.fn()
    await click('Show fewer')
    expect(page.querySelectorAll('.wp-rank > li')).toHaveLength(10)
    expect(button('Show all 12 channels')).toBeTruthy()
  })
  it('lists recent chat as an average, and only what is well above usual as busier', async () => {
    await mount('/kick')
    expect(box('Busiest recently')!.textContent).toBe('Busiest recentlyAverage of up to the last 35 minutesbeta90 a minuteAlpha12 a minute')
    expect(box('Busier than usual')!.querySelectorAll('li')).toHaveLength(1)
    expect(box('Busier than usual')!.textContent).toContain('2.4× usual')
  })
  it('finds every channel we count, ranked or not', async () => {
    const page = await mount('/kick')
    await type('ALPHA')
    expect(box('Channels we count')!.textContent).toContain('1st, 7,000 messages in 7 days')
    expect(page.querySelector('.wp-found')!.textContent).toBe('1 channel found.')
    for (const pasted of ['@Alpha', 'https://kick.com/Alpha', 'kick.com/alpha?tab=home']) {
      await type(pasted)
      expect(page.querySelector('.wp-found')!.textContent).toBe('1 channel found.')
    }
    await type('unranked')
    expect(box('Channels we count')!.textContent).toContain('No recent count')
    await type('someone else')
    expect(page.querySelector('.wp-found')!.textContent).toBe('We don’t count a Kick channel by that name. We count 14 channels, not all of them.')
    await click('Clear search')
    expect(box('Most chat')).toBeTruthy()
    expect(document.activeElement).toBe(host.querySelector('input'))
  })
  it('keeps the rest of the page when the ranking is missing, and can try again', async () => {
    const good = answers['/v1/public/kick-ranking?window=7d']
    answers['/v1/public/kick-ranking?window=7d'] = new Error('down')
    await mount('/kick')
    expect(box('Busiest recently')!.textContent).toContain('90 a minute')
    answers['/v1/public/kick-ranking?window=7d'] = good
    await click('Try again')
    expect(document.activeElement!.textContent).toBe('Most chat')
    expect(box('Most chat')!.querySelectorAll('.wp-rank > li')).toHaveLength(10)
  })
  it('says when counting has stopped', async () => {
    answers['/v1/public/kick'] = list({ countingNow: false, channels: [{ slug: 'alpha' }] })
    const page = await mount('/kick')
    expect(page.textContent).toContain('We haven’t counted any Kick chat in the last few minutes, so recent numbers are missing.')
    expect(box('Busiest recently')!.textContent).toContain('No recent count.')
  })
})

describe('one Kick channel', () => {
  it('gives its place, its numbers and its neighbours', async () => {
    const page = await mount('/kick/Alpha')
    expect(page.querySelector('h1')!.textContent).toBe('Alpha Kick stats')
    expect(page.querySelector('.wp-lead')!.textContent).toBe('1st of 12 Kick channels by chat, with 7,000 messages in 7 days.')
    expect(box('At a glance')!.textContent).toContain('40 a minute')
    expect(box('At a glance')!.textContent).toContain('50 messages')
    expect(box('Day by day')!.textContent).toContain('Sat 26No full count')
    expect(box('Near it on the list')!.querySelector('[aria-current]')!.textContent).toContain('1. Alpha')
    expect(page.querySelector('a[href="https://kick.com/alpha"]')!.getAttribute('rel')).toContain('noopener')
  })
  it('says no recent count, never offline, when its chat is quiet', async () => {
    answers['/v1/public/kick/alpha'] = channel({ chatActive: false })
    const page = await mount('/kick/alpha')
    expect(box('At a glance')!.textContent).toContain('No recent count')
    expect(box('At a glance')!.textContent).not.toContain('Against usual')
    expect(page.textContent).toContain('no chat here can mean a quiet channel or minutes we didn’t record')
    expect(page.textContent).not.toMatch(/offline/i)
  })
  it('does not say whether Kick has a channel we don’t count', async () => {
    answers['/v1/public/kick/nobody'] = { ...kick, slug: 'nobody', counted: false }
    const page = await mount('/kick/nobody')
    expect(page.textContent).toContain('We don’t count this Kick channel.')
    expect(page.textContent).toContain('This doesn’t say whether Kick has a channel by this name.')
    expect(box('Chat, last 24 hours')).toBeUndefined()
  })
  it('still shows the day when the ranking is missing', async () => {
    answers['/v1/public/kick-ranking?window=7d'] = new Error('down')
    await mount('/kick/alpha')
    expect(box('Chat, last 24 hours')!.textContent).toContain('Busiest 15 minutes: 40 a minute')
    expect(box('Day by day')).toBeUndefined()
    expect(box('Its place on the list')!.textContent).toContain('We couldn’t load its place on the list.')
  })
  it('says what it could not load instead of waiting for it, and keeps its place', async () => {
    answers['/v1/public/kick/alpha'] = new Error('down')
    const page = await mount('/kick/alpha')
    expect(box('Chat, last 24 hours')!.textContent).toContain('We couldn’t load this channel.')
    expect(box('At a glance')!.textContent).not.toContain('…')
    expect(box('At a glance')!.textContent).toContain('Couldn’t load')
    expect(page.querySelector('.wp-lead')!.textContent).toContain('1st of 12')
  })
  it('says so when a channel we count has no place on the list', async () => {
    answers['/v1/public/kick-ranking?window=7d'] = ranking('7d', top.slice(1))
    await mount('/kick/alpha')
    expect(box('Its place on the list')!.textContent).toContain('It isn’t on the 7-day list.')
  })
  it('never asks the server for an address no channel can have', async () => {
    await mount('/kick/no%20such')
    expect(api.read).not.toHaveBeenCalled()
    expect(host.textContent).not.toContain('Kick stats')
  })
})

describe('the numbers behind the graphs', () => {
  it('averages over the minutes counted and leaves a quarter with none unknown', () => {
    const bars = quarterBars([{ t: 0, chat: 10 }, { t: MIN, chat: 20 }, { t: 30 * MIN, chat: 0 }], 0, 45 * MIN)
    expect(bars.map((bar) => bar.perMin)).toEqual([15, null, 0])
    expect(quarterBars([{ t: 0, chat: 50 }], 0, 15 * MIN, 5)[0]!.perMin).toBe(10)
  })
  it('counts only minutes with chat in the last 35 as recent', () => {
    const one = { countingNow: true, chatActive: true, start: START, end: END, partlyMinutes: 0, minutes: [{ t: END - 36 * MIN, chat: 900 }, { t: END - 20 * MIN, chat: 0 }, { t: END - 5 * MIN, chat: 12 }] }
    expect(recentRate(one)).toBe(12)
    expect(recentRate({ ...one, chatActive: false })).toBeNull()
  })
})

describe('the Kick pages’ place in search', () => {
  it('names them only in a build that has them, and keeps them out of search', () => {
    expect(resolvePageMetadata('/kick').title).not.toContain('Kick')
    vi.stubEnv('VITE_PUBLIC_KICK_PAGES', 'on')
    expect(resolvePageMetadata('/kick')).toMatchObject({ title: 'Top Kick Streamers by Chat — StreamPulse', canonicalPath: '/kick', robots: 'noindex,nofollow' })
    expect(resolvePageMetadata('/kick/Alpha')).toMatchObject({ canonicalPath: '/kick/alpha', robots: 'noindex,nofollow' })
  })
})
