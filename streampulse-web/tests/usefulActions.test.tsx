import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

/**
 * What the site can and can't count about useful actions, checked against a pretend sink. Nothing leaves this
 * file. A store click is counted as a click on a store button, never as an install. A copied link, a visit to a
 * profile from a report and an opened replay have no event of their own: adding one needs a decision and new
 * consent wording first, so these cases fail if one appears without them.
 */
vi.mock('../src/generated/recap-page-paths.json', () => ({ default: [{ path: '/analytics/fixturechan', category: 'channel_summary' }] }))
const sent = vi.hoisted(() => [] as unknown[][])
vi.mock('../src/lib/productAnalyticsCapture', () => ({
  createPublicCaptureClient: () => ({
    capturePage: (...args: unknown[]) => { sent.push(['page', ...args]) },
    captureCta: (...args: unknown[]) => { sent.push(['cta', ...args]) },
    captureTimestampLinkBuilt: (...args: unknown[]) => { sent.push(['tool', ...args]) },
    openTimestampFeedback: async () => null,
    stop: () => {},
  }),
}))

const VOD = '2657788990'
let analytics: typeof import('../src/lib/productAnalytics')

async function openAt(path: string) {
  window.history.replaceState({}, '', path)
  analytics = await import('../src/lib/productAnalytics')
  analytics.setAnalyticsPreference('allowed')
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0))
}

/**
 * Everything the page hands to fetch or XMLHttpRequest from here on: address, method, headers and body, with a
 * form or blob body spelled out so a search through the JSON sees it. Nothing is sent. Undone by
 * vi.unstubAllGlobals(), which every test runs after it.
 */
/** `settled()` waits for the bodies still being read, so none is compared before it is on the list. */
function recordRequests(): { settled: () => Promise<unknown[]> } {
  const requests: unknown[] = []
  let reading: Promise<void>[] = []
  const plain = (value: unknown): unknown => {
    if (value instanceof URL || value instanceof URLSearchParams) return String(value)
    if (value instanceof Headers || value instanceof FormData) return [...value.entries()].map(([name, item]) => [name, plain(item)])
    if (value instanceof Request) {
      const seen: { request: unknown[]; body?: string } = { request: [value.method, value.url, [...value.headers.entries()]] }
      reading.push(value.clone().text().then((body) => { seen.body = body }))
      return seen
    }
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return new TextDecoder().decode(value as ArrayBuffer)
    if (value instanceof Blob) {
      const seen: { blob?: string } = {}
      reading.push(new Promise((done, failed) => {
        const reader = new FileReader()
        reader.onload = () => { seen.blob = String(reader.result); done() }
        reader.onerror = () => failed(new Error('a request body could not be read'))
        reader.readAsText(value)
      }))
      return seen
    }
    if (Array.isArray(value)) return value.map(plain)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, plain(item)]))
    return value
  }
  vi.stubGlobal('fetch', vi.fn(async (...args: unknown[]) => { requests.push(['fetch', ...args.map(plain)]); return new Response('{}') }))
  vi.stubGlobal('XMLHttpRequest', class {
    open(...args: unknown[]) { requests.push(['open', ...args.map(plain)]) }
    setRequestHeader(...args: unknown[]) { requests.push(['header', ...args.map(plain)]) }
    send(...args: unknown[]) { requests.push(['send', ...args.map(plain)]) }
    abort() {}
    addEventListener() {}
  })
  return { settled: async () => { while (reading.length) { const waiting = reading; reading = []; await Promise.all(waiting) } return requests } }
}

beforeEach(() => {
  vi.resetModules()
  sent.length = 0
  vi.stubEnv('VITE_POSTHOG_PROJECT_TOKEN', 'phc_testonly')
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn(() => true) })
  Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: false })
  Object.defineProperty(navigator, 'doNotTrack', { configurable: true, value: '0' })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); analytics?.setAnalyticsPreference('declined'); vi.unstubAllEnvs() })

describe('useful actions against a pretend sink', () => {
  it('counts a built link once, sends nothing the person typed, and has no event for the copy', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await openAt('/guides/twitch-vod-timestamps')
    const { TimestampLinkBuilder } = await import('../src/routes/public/TimestampLinkBuilder')
    render(<TimestampLinkBuilder feedback={false} />)
    fireEvent.change(screen.getByLabelText('Twitch VOD link or video ID'), { target: { value: `https://www.twitch.tv/videos/${VOD}?private=1` } })
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '1:23:45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText('Link copied.')).toBeTruthy()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`https://www.twitch.tv/videos/${VOD}?t=1h23m45s`)
    expect(sent).toEqual([['page', 'tool'], ['tool']])
    expect(JSON.stringify(sent)).not.toContain(VOD)
  })

  it('counts nothing for a built and copied link until the visitor agrees', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })
    window.history.replaceState({}, '', '/guides/twitch-vod-timestamps')
    analytics = await import('../src/lib/productAnalytics')
    analytics.setAnalyticsPreference('declined')
    const { TimestampLinkBuilder } = await import('../src/routes/public/TimestampLinkBuilder')
    render(<TimestampLinkBuilder feedback={false} />)
    fireEvent.change(screen.getByLabelText('Twitch VOD link or video ID'), { target: { value: VOD } })
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText('Link copied.')).toBeTruthy()
    expect(sent).toEqual([])
  })

  it('keeps what was pasted out of requests, the address, storage and cookies', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })
    await openAt('/guides/twitch-vod-timestamps')
    const requests = recordRequests()
    const { TimestampLinkBuilder } = await import('../src/routes/public/TimestampLinkBuilder')
    render(<TimestampLinkBuilder />)
    fireEvent.change(screen.getByLabelText('Twitch VOD link or video ID'), { target: { value: `https://www.twitch.tv/videos/${VOD}?t=77s&private=secret-word` } })
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '1:23:45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText('Link copied.')).toBeTruthy()
    const kept = JSON.stringify([await requests.settled(), vi.mocked(navigator.sendBeacon).mock.calls, sent, window.location.href, window.history.state,
      { ...localStorage }, { ...sessionStorage }, document.cookie])
    for (const typed of [VOD, 'secret-word', '1:23:45', '1h23m45s']) expect(kept).not.toContain(typed)
    vi.unstubAllGlobals()
  })

  it('would notice pasted input in a fetch body, an address, a header or an XHR body', async () => {
    const requests = recordRequests()
    await fetch('/x', { method: 'POST', body: 'marker-fetch-body', headers: { 'X-Note': 'marker-fetch-header' } })
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/x?q=marker-query')
    xhr.setRequestHeader('X-Note', 'marker-xhr-header')
    xhr.send('marker-xhr-body')
    const form = new URLSearchParams({ typed: 'marker-form' })
    xhr.send(form)
    await fetch(new Request('https://streampulse.stream/x?q=marker-request-query', { method: 'POST', body: 'marker-request-body', headers: { 'X-Note': 'marker-request-header' } }))
    xhr.send(new Blob(['marker-blob-body']))
    const said = JSON.stringify(await requests.settled())
    const found = (marker: string) => said.includes(marker)
    for (const marker of ['marker-request-body', 'marker-request-header', 'marker-request-query', 'marker-blob-body', 'marker-fetch-body', 'marker-fetch-header', 'marker-query', 'marker-xhr-header', 'marker-xhr-body', 'marker-form']) expect(found(marker), marker).toBe(true)
    expect(found('marker-never-sent')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('says so and selects the link when copying is blocked', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('blocked') } } })
    await openAt('/guides/twitch-vod-timestamps')
    const { TimestampLinkBuilder } = await import('../src/routes/public/TimestampLinkBuilder')
    render(<TimestampLinkBuilder feedback={false} />)
    fireEvent.change(screen.getByLabelText('Twitch VOD link or video ID'), { target: { value: VOD } })
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText(/Copy is unavailable here/)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Timestamped Twitch link'))
    // The tool never says the replay exists: it asks the reader to check.
    expect(screen.getByText(/open the link on Twitch to check the scene and who can watch it/)).toBeTruthy()
  })

  it('counts a store button as a click only', async () => {
    await openAt('/')
    const { InstallCta } = await import('../src/ui/components/InstallCta')
    render(<MemoryRouter><InstallCta className="btn" /></MemoryRouter>)
    const store = document.querySelector('a')!
    store.addEventListener('click', event => event.preventDefault())
    fireEvent.click(store)
    expect(sent).toEqual([['page', 'home'], ['cta', 'home', 'install_extension']])
    expect(JSON.stringify(sent)).not.toMatch(/installed|https?:/)
  })

  it('counts a profile as a kind of page, without the streamer, the report it came from or its replay links', async () => {
    await openAt('/analytics/fixturechan')
    document.body.insertAdjacentHTML('beforeend', `<a id="replay" href="https://www.twitch.tv/videos/${VOD}?t=60s">Watch</a>`)
    const replay = document.getElementById('replay')!
    replay.addEventListener('click', event => event.preventDefault())
    fireEvent.click(replay)
    replay.remove()
    expect(sent).toEqual([['page', 'channel_summary']])
    expect(JSON.stringify(sent)).not.toContain('fixturechan')
  })

  it('does not count the dated reports until they are approved as a kind of page', async () => {
    const { publicPageCategory } = await import('../src/lib/productAnalytics')
    for (const path of ['/chat-report', '/stream-times', '/emotes', '/emotes/kekw']) expect(publicPageCategory(path)).toBeNull()
  })
})
