/**
 * The Hub document's own first read (scripts/hub-early.js, 12-30): it asks for the live numbers before the page's code
 * has downloaded, and the app takes the answer over. Asking for another address than the app would mean two reads.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient, type EarlyRead } from '../src/lib/apiClient'
import { primedHubRequestForLocation, primePublicHub, publicHubPath, readyPrimedPublicHub, resetPrimedPublicHubForTests, takePrimedPublicHub } from '../src/lib/hubEarlyFetch'

const API = 'https://api.streampulse.stream'
const HUB = `${API}/v1/public/hub?activityWindow=24h`
const script = readFileSync(resolve(__dirname, '../scripts/hub-early.js'), 'utf8')

interface Page { __spHubEarly?: EarlyRead }
/** Runs the script as the document at `pathname` does. */
function run(pathname: string, search = '', { api = API as string | null, fetch = vi.fn(async () => new Response('{}')) } = {}) {
  const page: Page & Record<string, unknown> = { fetch, AbortController, URLSearchParams }
  const document = { currentScript: { getAttribute: () => api } }
  new Function('window', 'document', 'location', 'fetch', script)(page, document, { pathname, search }, fetch)
  return { early: page.__spHubEarly, fetch }
}

const answer = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init)
function earlyRead(response: Promise<Response>, url = HUB): EarlyRead & { abort: ReturnType<typeof vi.fn> } {
  response.catch(() => undefined)
  return { url, receivedAt: 1234, response, abort: vi.fn() }
}

beforeEach(() => { resetPrimedPublicHubForTests(); localStorage.clear() })
afterEach(() => {
  resetPrimedPublicHubForTests()
  delete window.__spHubEarly
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a press before the page’s code runs', () => {
  const shell = '<div id="root"><p><button type="button" data-hub-window="24h" aria-pressed="true">24h</button><button type="button" data-hub-window="7d" aria-pressed="false">7d</button></p><button type="button" class="more">More</button><button type="submit">Search</button></div>'
  const at = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
  /** The page as React leaves it: the same buttons, new elements, each with React's own key. */
  async function takeOver() {
    const pressed = vi.fn()
    document.getElementById('root')!.innerHTML = shell.replace(/^<div id="root">|<\/div>$/g, '')
    document.querySelectorAll('button').forEach((button) => {
      Object.assign(button, { __reactFiber$test: {} })
      button.addEventListener('click', () => pressed(button.textContent))
    })
    await new Promise((done) => setTimeout(done))
    return pressed
  }
  beforeEach(() => {
    document.body.innerHTML = shell
    new Function('location', 'fetch', script)({ pathname: '/analytics', search: '' }, vi.fn(async () => new Response('{}')))
  })
  afterEach(() => { at('.more')?.click(); document.body.replaceChildren() })

  it('shows the pick at once and passes the last press on, once', async () => {
    at('.more').click()
    at('[data-hub-window="7d"]').click()
    expect(at('[data-hub-window="7d"]').getAttribute('aria-pressed')).toBe('true')
    expect(at('[data-hub-window="24h"]').getAttribute('aria-pressed')).toBe('false')
    const pressed = await takeOver()
    expect(pressed.mock.calls).toEqual([['7d']])
    document.body.append(document.createElement('i'))
    await new Promise((done) => setTimeout(done))
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it('leaves a submit, and every press once React has drawn the page, alone', async () => {
    at('[type="submit"]').addEventListener('click', (event) => event.preventDefault())
    at('[type="submit"]').click()
    const pressed = await takeOver()
    expect(pressed).not.toHaveBeenCalled()
    at('.more').click()
    expect(pressed.mock.calls).toEqual([['More']])
  })
})

describe('the script', () => {
  it('asks for the same address as the app, whatever the page’s window', () => {
    const windows = ['30m', '24h', '7d', '1m', '3m', '1y', '6m', 'recent', 'bogus', '']
    const searches = ['', '?activityWindow=7d', '?window=bogus&activityWindow=7d', '?window=&activityWindow=7d', '?window=7d&activityWindow=30m', '?q=xqc', ...windows.map((name) => `?window=${name}`)]
    for (const pathname of ['/analytics', '/analytics/']) {
      for (const search of searches) {
        expect(run(pathname, search).early?.url, pathname + search).toBe(API + primedHubRequestForLocation({ pathname, search })!.path)
      }
    }
  })

  it('asks once, uncached, and reads nothing on another page or without an API address', () => {
    const { fetch } = run('/analytics')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(HUB, expect.objectContaining({ cache: 'no-store', headers: { Accept: 'application/json' } }))
    for (const pathname of ['/', '/analytics/moments', '/analytics/xqc', '/analyticsx']) expect(run(pathname).fetch).not.toHaveBeenCalled()
    expect(run('/analytics', '', { api: null }).fetch).not.toHaveBeenCalled()
  })

  it('leaves no unhandled rejection when the read fails', async () => {
    const { early } = run('/analytics', '', { fetch: vi.fn(async () => { throw new TypeError('Failed to fetch') }) })
    await expect(early!.response).rejects.toThrow('Failed to fetch')
  })
})

describe('the app takes it over', () => {
  it('uses the answer instead of asking again', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const onAnswer = vi.fn()
    const early = earlyRead(Promise.resolve(answer({ ok: 1 }, { headers: { 'x-hub-copy-age-seconds': '7' } })))
    const result = await apiClient('/v1/public/hub?activityWindow=24h', { early, onAnswer })
    expect(result).toMatchObject({ data: { ok: 1 }, status: 200, receivedAt: 1234, hubCopyAge: '7' })
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
    expect(early.abort).not.toHaveBeenCalled()
  })

  it('asks once more itself when the early read failed', async () => {
    const fetch = vi.fn(async () => answer({ ok: 2 }))
    vi.stubGlobal('fetch', fetch)
    const result = await apiClient('/v1/public/hub?activityWindow=24h', { early: earlyRead(Promise.reject(new TypeError('Failed to fetch'))) })
    expect(result.data).toEqual({ ok: 2 })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not ask an overloaded API again', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const onAnswer = vi.fn()
    await expect(apiClient('/v1/public/hub?activityWindow=24h', { early: earlyRead(Promise.resolve(answer({ error: 'busy' }, { status: 503 }))), onAnswer }))
      .rejects.toMatchObject({ kind: 'server', status: 503 })
    expect(fetch).not.toHaveBeenCalled()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('holds it to the same size, and ends it with the page’s own read', async () => {
    vi.stubGlobal('fetch', vi.fn())
    await expect(apiClient('/v1/public/hub?activityWindow=24h', { early: earlyRead(Promise.resolve(answer({ long: 'x'.repeat(50) }))), maxResponseBytes: 20 }))
      .rejects.toMatchObject({ kind: 'response_too_large' })

    let fail!: (reason: unknown) => void
    const early = earlyRead(new Promise((_resolve, reject) => { fail = reject }))
    early.abort.mockImplementation(() => fail(new DOMException('Aborted', 'AbortError')))
    const caller = new AbortController()
    const read = apiClient('/v1/public/hub?activityWindow=24h', { early, signal: caller.signal })
    caller.abort()
    await expect(read).rejects.toMatchObject({ kind: 'aborted' })
    expect(early.abort).toHaveBeenCalledTimes(1)
  })

  it('takes the document’s read on the Hub, once', async () => {
    const fetch = vi.fn(async () => answer({ from: 'app' }))
    vi.stubGlobal('fetch', fetch)
    window.__spHubEarly = earlyRead(Promise.resolve(answer({ from: 'document' })))
    primePublicHub({ pathname: '/analytics', search: '' })
    expect(window.__spHubEarly).toBeUndefined()
    await expect(takePrimedPublicHub(publicHubPath('24h'))).resolves.toMatchObject({ data: { from: 'document' } })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('ends the document’s read when the page needs another address', async () => {
    const fetch = vi.fn(async () => answer({ from: 'app' }))
    vi.stubGlobal('fetch', fetch)
    const early = window.__spHubEarly = earlyRead(Promise.resolve(answer({ from: 'document' })), 'https://elsewhere.example/v1/public/hub?activityWindow=24h')
    primePublicHub({ pathname: '/analytics', search: '' })
    expect(early.abort).toHaveBeenCalledTimes(1)
    await expect(takePrimedPublicHub(publicHubPath('24h'))).resolves.toMatchObject({ data: { from: 'app' } })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('the answer that is already here', () => {
  const settle = async () => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve() }

  it('is handed out without being taken, for its own address only', async () => {
    window.__spHubEarly = earlyRead(Promise.resolve(answer({ ok: 1 })))
    primePublicHub({ pathname: '/analytics', search: '' })
    expect(readyPrimedPublicHub(publicHubPath('24h'))).toBeNull()
    await vi.waitFor(() => expect(readyPrimedPublicHub(publicHubPath('24h'))).toMatchObject({ data: { ok: 1 } }))
    expect(readyPrimedPublicHub(publicHubPath('7d'))).toBeNull()
    const ready = readyPrimedPublicHub(publicHubPath('24h'))
    expect(await takePrimedPublicHub(publicHubPath('24h'))).toBe(ready)
    expect(readyPrimedPublicHub(publicHubPath('24h'))).toBeNull()
  })

  it('is not used once it is too old', async () => {
    vi.useFakeTimers()
    window.__spHubEarly = earlyRead(Promise.resolve(answer({ ok: 1 })))
    primePublicHub({ pathname: '/analytics', search: '' })
    await vi.advanceTimersByTimeAsync(1)
    await settle()
    expect(readyPrimedPublicHub(publicHubPath('24h'))).not.toBeNull()
    await vi.advanceTimersByTimeAsync(10_001)
    expect(readyPrimedPublicHub(publicHubPath('24h'))).toBeNull()
  })
})

describe('picture order', () => {
  // React sets an <img>'s attributes in the order they are written: with the address first, the browser starts the
  // download before it knows the picture can wait.
  it('writes every picture’s loading before its address', () => {
    const roots = [resolve(__dirname, '../src'), resolve(__dirname, '../../packages')]
    const wrong: string[] = []
    const visit = (folder: string) => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name)
        if (entry.isDirectory()) {
          if (!/node_modules|dist|tests?$|__tests__/.test(path)) visit(path)
          continue
        }
        if (!path.endsWith('.tsx')) continue
        const source = readFileSync(path, 'utf8')
        for (const { 0: tag, index } of source.matchAll(/<img\b[\s\S]*?\/>/g)) {
          const src = tag.search(/\ssrc=/)
          const loading = tag.search(/\sloading=/)
          if (src >= 0 && loading > src) wrong.push(`${path}:${source.slice(0, index).split('\n').length}`)
        }
      }
    }
    roots.forEach(visit)
    expect(wrong).toEqual([])
  })
})
