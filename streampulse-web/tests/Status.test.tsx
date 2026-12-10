import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { statusFeedFixture, type StatusFeedScenario } from '../scripts/fixtures/statusFeedFixtures.mjs'
import { dayLabel, parseStatusFeed, readStatusFeed, STATUS_SKEW_MS } from '../src/lib/statusFeed'
import Status from '../src/routes/public/Status'

vi.mock('../src/lib/apiClient', async importOriginal => ({
  ...await importOriginal<typeof import('../src/lib/apiClient')>(),
  getBackendUrl: () => 'https://api.streampulse.stream',
}))
vi.mock('../src/lib/portalRelease', () => ({ portalReleaseShort: () => 'v1.2.3' }))

const NOW = Date.UTC(2026, 11, 6, 22, 30, 20)
const PARTS = ['site', 'api', 'chat', 'moments', 'signin'] as const
type Part = typeof PARTS[number]
type Answer = () => Response | Promise<Response>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const scenario = (name: StatusFeedScenario): Answer => () => {
  const feed = statusFeedFixture(name, Date.now())
  return feed ? json(feed) : json({ error: 'not_found' }, 404)
}

let feedAnswer: Answer
let healthAnswer: Answer
let visibility: DocumentVisibilityState
let fetchMock: ReturnType<typeof vi.fn>
const feedReads = () => fetchMock.mock.calls.filter(([input]) => String(input).includes('/status/feed.json')).length

function stubFetch() {
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes('/status/feed.json')) return feedAnswer()
    if (url.includes('/v1/extension/health')) return healthAnswer()
    throw new TypeError(`unexpected request ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
}

/** Each part's row: the word it shows and the line under its name. */
function rows(): Record<string, { state: string; note: string }> {
  return Object.fromEntries([...document.querySelectorAll<HTMLElement>('.status-row')].map(row => [
    row.dataset.part!,
    { state: row.querySelector('.status-row__state')!.textContent!, note: row.querySelector('.status-row__meaning')?.textContent ?? '' },
  ]))
}
const states = () => Object.fromEntries(Object.entries(rows()).map(([part, row]) => [part, row.state]))
const headline = () => screen.getByTestId('status-overall').textContent!.replace('System Status: ', '')
const sub = () => screen.getByTestId('status-overall').querySelector('.status-head__sub')?.textContent ?? ''
const banner = () => screen.getByTestId('status-banner').textContent!
const logLines = () => [...document.querySelectorAll('[data-testid="status-log"] li')].map(line => line.querySelector('span')!.textContent!)
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

async function open(answer: Answer) {
  feedAnswer = answer
  render(<MemoryRouter><Status /></MemoryRouter>)
  await screen.findByTestId('status-checked')
}
/** Moves the clock on, as a page left open would see it. */
async function wait(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('public Status', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(NOW)
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
    healthAnswer = () => json({ ok: true, version: '0.2.75' })
    stubFetch()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the parts at once while it reads, with the button already there', async () => {
    let answer: (value: Response) => void = () => {}
    feedAnswer = () => new Promise<Response>(resolve => { answer = resolve })
    render(<MemoryRouter><Status /></MemoryRouter>)
    expect(headline()).toBe('Checking systems…')
    expect(states()).toEqual({ site: 'Checking…', api: 'Checking…', chat: 'Checking…', moments: 'Checking…', signin: 'Checking…' })
    expect(screen.getByTestId('status-probing').textContent).toBe('Reading our checks…')
    // The button is there from the start, marked busy, so focus never has to move.
    expect(screen.getByRole('button', { name: 'Check again' }).getAttribute('aria-disabled')).toBe('true')

    answer(statusFeedJson('healthy'))
    await screen.findByTestId('status-checked')
    expect(screen.queryByTestId('status-probing')).toBeNull()
    expect(headline()).toBe('All working.')
    expect(screen.getByRole('button', { name: 'Check again' }).getAttribute('aria-disabled')).toBeNull()
  })

  it('reads an all-working snapshot: every part Working, the log, 90 days and past incidents', async () => {
    await open(scenario('healthy'))
    expect(headline()).toBe('All working.')
    expect(sub()).toBe('')
    expect(states()).toEqual({ site: 'Working', api: 'Working', chat: 'Working', moments: 'Working', signin: 'Working' })
    expect(rows().api.note).toBe('Charts, the live hub and the Twitch panel get data.')
    expect(banner()).toMatch(/Every check passed since \d{1,2}:\d{2}/)
    expect(screen.getByTestId('status-checked').textContent).toBe(`Checked ${clock(Math.floor(NOW / 60_000) * 60_000)}`)
    // The newest run shows its last three minutes, then folds the rest into one line.
    expect(logLines().slice(0, 4)).toEqual([
      'Everything answered. Newest chat minute 1 min old.', 'Everything answered. Newest chat minute 1 min old.',
      'Everything answered. Newest chat minute 1 min old.', expect.stringMatching(/^[\d,]+ more checks · same result$/),
    ])
    expect(logLines()).toContain('3 checks missed · every part showed Unknown, never Working')
    // A day in the time column is said the way the rest of the page says it, in the reader's own time zone:
    // nothing for today, 'yesterday' for the day before, never yesterday's date.
    const yesterday = new Date(NOW)
    yesterday.setDate(yesterday.getDate() - 1)
    const own = [...document.querySelectorAll('.status-log time')].filter(node => !node.querySelector('small')?.textContent?.startsWith('from '))
    expect(own.length).toBeGreaterThan(0)
    for (const node of own) {
      const at = new Date(node.getAttribute('dateTime')!)
      const word = at.toDateString() === new Date(NOW).toDateString() ? '' : at.toDateString() === yesterday.toDateString() ? 'yesterday' : dayLabel(at.getTime())
      expect(node.querySelector('small')?.textContent ?? '').toBe(word)
    }
    expect([...document.querySelectorAll('.status-log time small')].map(node => node.textContent)).not.toContain(dayLabel(yesterday.getTime()))
    expect(document.querySelectorAll('.status-days__bars > span')).toHaveLength(90)
    expect(screen.getByTestId('status-incidents').textContent).toContain('Resolved · 25 min')
    expect(screen.getByTestId('status-incidents').textContent).toContain('Back · 3 min')
    expect(screen.getByTestId('status-browser').textContent).toBe('From your browser: the API answered just now.')
    // No operator words, hostnames or providers on the page.
    expect(screen.getByTestId('status-page').textContent).not.toMatch(/IRC|tunnel|VPS|host|Cloudflare|Hetzner|origin|streampulse\.stream|Operational|Telemetry/i)
  })

  it('reads servers that cannot be reached: Down, why, and only the website Working', async () => {
    await open(scenario('unreachable'))
    expect(headline()).toBe("Down.Our servers can't be reached.")
    expect(sub()).toBe("Our servers can't be reached.")
    expect(states()).toEqual({ site: 'Working', api: 'Down', chat: 'Down', moments: 'Down', signin: 'Down' })
    expect(rows().site.note).toBe("Pages load. Charts can't get data.")
    expect(rows().api.note).toBe("Can't be reached.")
    expect(rows().chat.note).toBe("Can't be shown while our servers can't be reached.")
    expect(rows().moments.note).toBe("Can't open right now. Moments you saved stay on your device.")
    expect(banner()).toMatch(/Down since \d{1,2}:\d{2} [AP]M · 47 min/)
    expect(logLines()).toContain('Second failed check in a row: marked Down. We were alerted.')
    expect(logLines()).toContain('First failed check. One miss can be a blip, so not Down yet.')
    const incidents = screen.getByTestId('status-incidents').textContent!
    expect(incidents).toContain('API, live chat, Moments and sign-in')
    expect(incidents).toContain('Ongoing')
    expect(incidents).toContain('47 min so far. Checking every minute.')
  })

  it('reads API errors: Down, and live chat behind', async () => {
    await open(scenario('errors'))
    expect(sub()).toBe('Our API is returning errors.')
    expect(states()).toEqual({ site: 'Working', api: 'Down', chat: 'Down', moments: 'Down', signin: 'Down' })
    expect(rows().api.note).toBe('Returning errors.')
    expect(rows().chat.note).toMatch(/^Newest minute \d{1,2}:\d{2} [AP]M · 20 min behind\.$/)
    expect(logLines()).toContain('API errors for 5 min. We were alerted.')
    expect(logLines()).toContain('Second API error in a row: marked Down.')
    expect(logLines()).toContain('Newest chat minute is 10 min old: Live chat marked Down.')
    // Incident titles list parts in row order, whatever order the snapshot gave them in.
    const ongoing = screen.getByTestId('status-incidents').querySelector('h3')!.textContent
    expect(ongoing).toBe('API, live chat, Moments and sign-in')
  })

  it('reads live chat behind as Partly down, with only live chat Down', async () => {
    await open(scenario('chat-behind'))
    expect(headline()).toMatch(/^Partly down\./)
    expect(sub()).toBe('Live chat is 21 min behind.')
    expect(states()).toEqual({ site: 'Working', api: 'Working', chat: 'Down', moments: 'Working', signin: 'Working' })
    expect(banner()).toMatch(/Live chat down since \d{1,2}:\d{2} [AP]M · 25 min/)
    expect(banner()).toMatch(/Your data.*isn't in charts yet\./)
  })

  it('reads checks that cannot reach us as Unknown on every part, never Working', async () => {
    await open(scenario('checks-stopped'))
    expect(headline()).toMatch(/^Unknown\./)
    expect(sub()).toMatch(/^Our checks stopped at \d{1,2}:\d{2} [AP]M\.$/)
    expect(states()).toEqual({ site: 'Unknown', api: 'Unknown', chat: 'Unknown', moments: 'Unknown', signin: 'Unknown' })
    expect(screen.getByTestId('status-incidents').textContent).toContain('Our checks')
  })

  it.each(PARTS)('shows %s as Working, Down or Unknown, from the snapshot', async part => {
    for (const state of ['up', 'down', 'unknown'] as const) {
      await open(() => statusFeedJson('healthy', feed => {
        (feed.components as Record<Part, { state: string }>)[part].state = state
        if (state !== 'up') feed.overall = state === 'down' ? 'partial' : 'unknown'
      }))
      expect(rows()[part].state).toBe({ up: 'Working', down: 'Down', unknown: 'Unknown' }[state])
      for (const other of PARTS.filter(name => name !== part)) expect(rows()[other].state).toBe('Working')
      cleanup()
    }
  })

  it('hides a part the snapshot marks off', async () => {
    await open(() => statusFeedJson('healthy', feed => { (feed.components as Record<Part, { state: string }>).signin.state = 'off' }))
    expect(Object.keys(rows())).toEqual(['site', 'api', 'chat', 'moments'])
  })

  it('reads a snapshot over three minutes old as Unknown everywhere, with the missed checks on top', async () => {
    await open(scenario('stale'))
    expect(headline()).toMatch(/^Unknown\./)
    expect(sub()).toMatch(/^Our checks stopped at \d{1,2}:\d{2} [AP]M\. Nothing is known to be wrong\.$/)
    expect(states()).toEqual({ site: 'Unknown', api: 'Unknown', chat: 'Unknown', moments: 'Unknown', signin: 'Unknown' })
    expect(rows().api.note).toMatch(/^Last reading \d{1,2}:\d{2} [AP]M: Working\.$/)
    expect(screen.getByTestId('status-checked').textContent).toMatch(/^Last check \d{1,2}:\d{2} [AP]M · 1[01] min ago$/)
    expect(logLines()[0]).toMatch(/^1[01] checks missed · every part shows Unknown, never Working$/)
    expect(screen.getByTestId('status-incidents').textContent).toContain('Our checks')
  })

  it.each([
    ['no snapshot', () => json({ error: 'not_found' }, 404)],
    ['not JSON', () => new Response('<!doctype html><title>x</title>', { status: 200, headers: { 'Content-Type': 'text/html' } })],
    ['another version', () => json({ v: 2, generatedAt: new Date(NOW).toISOString() })],
    ['no time', () => json({ v: 1, overall: 'up' })],
  ] as const)('reads %s as Unknown everywhere, never Working', async (_name, answer) => {
    await open(answer)
    expect(headline()).toBe("Unknown.We can't read our checks right now.")
    expect(states()).toEqual({ site: 'Unknown', api: 'Unknown', chat: 'Unknown', moments: 'Unknown', signin: 'Unknown' })
    expect(screen.getByTestId('status-checked').textContent).toBe('No check read')
    expect(screen.queryByTestId('status-log')).toBeNull()
    expect(screen.queryByTestId('status-days')).toBeNull()
  })

  it('reads an unexpected state inside a snapshot as Unknown, and never says All working past it', async () => {
    await open(() => statusFeedJson('healthy', feed => { (feed.components as Record<Part, { state: string }>).api.state = 'operational' }))
    expect(rows().api.state).toBe('Unknown')
    expect(headline()).toMatch(/^Unknown\./)
    expect(screen.getByTestId('status-banner').className).not.toContain('status-banner--up')
  })

  it('reads again every minute while open, and shows a change without a reload', async () => {
    await open(scenario('healthy'))
    expect(headline()).toBe('All working.')
    expect(feedReads()).toBe(1)
    feedAnswer = scenario('unreachable')
    await wait(60_000)
    await waitFor(() => expect(headline()).toMatch(/^Down\./))
    expect(feedReads()).toBe(2)
    expect(states().api).toBe('Down')

    feedAnswer = scenario('healthy')
    await wait(60_000)
    await waitFor(() => expect(headline()).toBe('All working.'))
    expect(states().api).toBe('Working')
  })

  it('stops reading while the tab is hidden, and reads at once when it comes back', async () => {
    await open(scenario('healthy'))
    visibility = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    feedAnswer = scenario('errors')
    await wait(5 * 60_000)
    expect(feedReads()).toBe(1)
    expect(headline()).toBe('All working.')

    visibility = 'visible'
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(sub()).toBe('Our API is returning errors.'))
    expect(feedReads()).toBe(2)
  })

  it('keeps the last snapshot when a re-read fails, and turns it Unknown once it is three minutes old', async () => {
    await open(scenario('healthy'))
    feedAnswer = () => { throw new TypeError('Failed to fetch') }
    await wait(60_000)
    expect(headline()).toBe('All working.')
    await wait(3 * 60_000)
    await waitFor(() => expect(headline()).toMatch(/^Unknown\./))
    expect(states()).toEqual({ site: 'Unknown', api: 'Unknown', chat: 'Unknown', moments: 'Unknown', signin: 'Unknown' })
  })

  it('does not read a snapshot stamped far ahead of this browser, so failed re-reads cannot keep it Working', async () => {
    await open(() => json(statusFeedFixture('healthy', Date.now() + 60 * 60_000)))
    expect(headline()).toBe("Unknown.We can't read our checks right now.")
    feedAnswer = () => { throw new TypeError('Failed to fetch') }
    await wait(4 * 60_000)
    expect(headline()).toBe("Unknown.We can't read our checks right now.")
    expect(Object.values(states())).not.toContain('Working')
  })

  it('keeps the last good snapshot when a re-read is stamped far ahead, and it still turns Unknown on time', async () => {
    await open(scenario('healthy'))
    feedAnswer = () => json(statusFeedFixture('healthy', Date.now() + 60 * 60_000))
    await wait(60_000)
    expect(headline()).toBe('All working.')
    await wait(3 * 60_000)
    await waitFor(() => expect(headline()).toMatch(/^Unknown\./))
    expect(sub()).toBe(`Our checks stopped at ${clock(NOW - (NOW % 60_000))}. Nothing is known to be wrong.`)
    expect(states()).toEqual({ site: 'Unknown', api: 'Unknown', chat: 'Unknown', moments: 'Unknown', signin: 'Unknown' })
  })

  it('reads a snapshot stamped up to three minutes ahead, for a browser clock that is a little off, and none further', async () => {
    const stamped = (ahead: number) => () => statusFeedJson('healthy', feed => { feed.generatedAt = new Date(Date.now() + ahead).toISOString() })
    feedAnswer = stamped(2 * 60_000)
    expect(await readStatusFeed()).not.toBeNull()
    feedAnswer = stamped(STATUS_SKEW_MS)
    expect(await readStatusFeed()).not.toBeNull()
    feedAnswer = stamped(STATUS_SKEW_MS + 1_000)
    expect(await readStatusFeed()).toBeNull()
  })

  it('keeps keyboard focus on Check again through a re-read, and ignores presses while it runs', async () => {
    await open(scenario('healthy'))
    const button = screen.getByRole('button', { name: 'Check again' })
    button.focus()
    let answer: (value: Response) => void = () => {}
    feedAnswer = () => new Promise<Response>(resolve => { answer = resolve })
    act(() => { button.click() })
    expect(button.textContent).toBe('Checking…')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(button)
    act(() => { button.click() })
    expect(feedReads()).toBe(2)

    answer(statusFeedJson('chat-behind'))
    await waitFor(() => expect(button.textContent).toBe('Check again'))
    expect(document.activeElement).toBe(button)
    expect(states().chat).toBe('Down')
  })

  it("says when this browser can't reach the API, apart from our checks", async () => {
    healthAnswer = () => { throw new TypeError('Failed to fetch') }
    await open(scenario('healthy'))
    await waitFor(() => expect(screen.getByTestId('status-browser').textContent).toBe("From your browser: the API can't be reached."))
    expect(headline()).toBe('All working.')

    cleanup()
    healthAnswer = () => json({ error: 'internal' }, 503)
    await open(scenario('healthy'))
    await waitFor(() => expect(screen.getByTestId('status-browser').textContent).toBe('From your browser: the API answered with an error.'))
  })

  it('shows how we check and the website build in the details, not behind a toggle', async () => {
    await open(scenario('healthy'))
    const details = screen.getByTestId('status-details').textContent!
    expect(details).toContain('How we checkEvery minute, from outside our servers')
    expect(details).toContain('HistoryCheck log · incidents · 90 days')
    expect(details).toContain('Website buildv1.2.3')
    expect(details).not.toContain('Local or custom API')
  })
})

/** A scenario's snapshot as a response, optionally changed first. */
describe('reading a snapshot', () => {
  const healthy = () => statusFeedFixture('healthy', NOW) as Record<string, unknown>
  const parts = (feed: Record<string, unknown>) => feed.components as Record<Part, { state: string }>

  it('refuses a time on a day the calendar does not have, and keeps one it does', () => {
    expect(parseStatusFeed({ ...healthy(), generatedAt: '2026-11-31T12:00:00.000Z' })).toBeNull()
    expect(parseStatusFeed({ ...healthy(), generatedAt: '2026-02-29T12:00:00.000Z' })).toBeNull()
    expect(parseStatusFeed({ ...healthy(), generatedAt: '2028-02-29T12:00:00.000Z' })?.generatedAt).toBe(Date.UTC(2028, 1, 29, 12))
    expect(parseStatusFeed({ ...healthy(), passingSince: '2026-04-31T08:00:00.000Z' })?.passingSince).toBeNull()
  })

  it('lets the parts decide when the snapshot says up but a part it shows does not', () => {
    const said = (change: (feed: Record<string, unknown>) => void) => {
      const feed = healthy()
      change(feed)
      return parseStatusFeed(feed)?.overall
    }
    expect(said(() => {})).toBe('up')
    expect(said(feed => { parts(feed).signin.state = 'off' })).toBe('up')
    expect(said(feed => { parts(feed).chat.state = 'operational' })).toBe('unknown')
    expect(said(feed => { parts(feed).moments.state = 'down' })).toBe('partial')
    expect(said(feed => { parts(feed).api.state = 'down' })).toBe('down')
    expect(said(feed => { parts(feed).chat.state = 'down'; feed.overall = 'partial' })).toBe('partial')
  })
})

function statusFeedJson(name: StatusFeedScenario, change?: (feed: Record<string, unknown>) => void): Response {
  const feed = statusFeedFixture(name, Date.now())!
  change?.(feed)
  return json(feed)
}
