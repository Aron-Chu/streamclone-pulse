import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openingLabel, pageKind } from '../src/lib/openingPage'
import { loadPageFiles, OPENING_LINK, watchPageLinks } from '../src/lib/pageLinks'

describe('openingPage', () => {
  it('tells the big pages from the rest', () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    const kinds = Object.fromEntries(['/analytics', '/analytics/', '/analytics/moments', '/analytics/moments/12/90', '/analytics/emotes', '/analytics/xqc', '/analytics/xqc/123',
      '/', '/help', '/analyticsx', '/analytics/hub', '/analytics/clips/9', '/analytics/xqc/s/123', '/analytics/-', '/s/xqc'].map((path) => [path, pageKind(path)]))
    expect(kinds).toEqual({ '/analytics': 'hub', '/analytics/': 'hub', '/analytics/moments': 'moments', '/analytics/moments/12/90': 'moment', '/analytics/emotes': 'emotes',
      '/analytics/xqc': 'channel', '/analytics/xqc/123': 'channel', '/': 'other', '/help': 'other', '/analyticsx': 'other', '/analytics/hub': 'other',
      '/analytics/clips/9': 'other', '/analytics/xqc/s/123': 'other', '/analytics/-': 'other', '/s/xqc': 'other' })
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', '')
    expect(pageKind('/analytics/emotes')).toBe('other')
    vi.unstubAllEnvs()
  })

  it('says what is opening in plain words', () => {
    expect(['/analytics', '/analytics/moments', '/analytics/xqc/123', '/analytics-fallback'].map(openingLabel))
      .toEqual(['Opening the Hub', 'Opening Moments', 'Opening xqc', 'Opening the page'])
  })
})

describe('loadPageFiles', () => {
  afterEach(() => { document.head.innerHTML = ''; vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('downloads a page without running its code or applying its styles, and reads the list again after a failure', async () => {
    vi.stubEnv('DEV', false)
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ json: () => Promise.resolve({ hub: ['assets/hub.js', 'assets/hub.css'] }) })
    vi.stubGlobal('fetch', fetch)
    await expect(loadPageFiles('hub')).rejects.toThrow('offline')
    await loadPageFiles('hub')
    await loadPageFiles('moment')
    expect(fetch.mock.calls).toEqual([['/page-files.json'], ['/page-files.json']])
    expect([...document.head.querySelectorAll('link')].map((link) => [link.rel, link.getAttribute('href')])).toEqual([['modulepreload', '/assets/hub.js'], ['prefetch', '/assets/hub.css']])
  })
})

describe('watchPageLinks', () => {
  const load = vi.fn(() => Promise.resolve())
  const followed = vi.fn()
  let links: ReturnType<typeof watchPageLinks>
  const link = (id: string) => document.getElementById(id)!
  const click = (id: string, init: MouseEventInit = {}) => link(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))

  beforeEach(() => {
    vi.useFakeTimers()
    // the test machine may have few cores, which counts as a weak device
    vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8)
    document.body.innerHTML = `<main><a id="hub" href="/analytics"><b id="inner">Hub</b></a><a id="stream" href="/analytics/xqc/1">xQc</a><a id="help" href="/help">Help</a>
      <a id="tab" href="/analytics" target="_blank">Hub</a><a id="away" href="https://twitch.tv/analytics">Twitch</a><a id="place" href="#here">Here</a></main>`
    document.addEventListener('click', prevent)
    links = watchPageLinks({ load, followed })
  })
  const prevent = (event: Event) => event.preventDefault()
  afterEach(() => {
    links.stop()
    document.removeEventListener('click', prevent)
    Reflect.deleteProperty(navigator, 'connection')
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it.each(['pointerover', 'touchstart', 'focusin'])('loads the page of a link on %s, once', (type) => {
    link('inner').dispatchEvent(new Event(type, { bubbles: true }))
    link('inner').dispatchEvent(new Event(type, { bubbles: true }))
    for (const id of ['help', 'tab', 'away', 'place']) link(id).dispatchEvent(new Event(type, { bubbles: true }))
    expect(load.mock.calls).toEqual([['hub']])
    link('stream').dispatchEvent(new Event(type, { bubbles: true }))
    expect(load.mock.calls).toEqual([['hub'], ['channel']])
  })

  it('asks again after a load that failed', async () => {
    load.mockRejectedValueOnce(new Error('offline'))
    link('hub').dispatchEvent(new Event('focusin', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(0)
    link('hub').dispatchEvent(new Event('focusin', { bubbles: true }))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('marks a followed link at once, until the next page shows', () => {
    click('inner')
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(true)
    expect(followed.mock.calls[0][0].pathname).toBe('/analytics')
    links.routeShown()
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(false)
  })

  it('unmarks a link the page itself answered without leaving', () => {
    click('hub')
    vi.advanceTimersByTime(0)
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(false)
  })

  it('leaves links alone that open elsewhere', () => {
    click('hub', { ctrlKey: true })
    click('hub', { button: 1 })
    for (const id of ['tab', 'away', 'place']) click(id)
    expect(document.querySelector(`[${OPENING_LINK}]`)).toBeNull()
    expect(followed).not.toHaveBeenCalled()
  })

  it('unmarks a link whose page never came', () => {
    const from = window.location.href
    click('hub')
    window.history.pushState(null, '', '/analytics')
    vi.advanceTimersByTime(9_999)
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(false)
    window.history.replaceState(null, '', from)
  })

  describe('a link on screen', () => {
    let seen: (entries: unknown[]) => void
    beforeEach(() => {
      vi.stubGlobal('IntersectionObserver', class {
        constructor(callback: typeof seen) { seen = callback }
        observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn()
      })
      vi.stubGlobal('requestIdleCallback', (then: () => void) => then())
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete')
      seen = () => { throw new Error('not looking') }
    })

    it('loads its page once the browser is free', () => {
      links.routeShown()
      expect(() => seen([])).toThrow()
      vi.advanceTimersByTime(1500)
      seen([{ isIntersecting: false, target: link('stream') }, { isIntersecting: true, target: link('hub') }])
      expect(load.mock.calls).toEqual([['hub']])
    })

    it.each([{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }, { effectiveType: '3g' }])('is left alone with %o', (connection) => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
      links.routeShown()
      vi.advanceTimersByTime(30_000)
      expect(() => seen([])).toThrow()
    })

    it('is left alone on a weak device', () => {
      vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(4)
      links.routeShown()
      vi.advanceTimersByTime(30_000)
      expect(() => seen([])).toThrow()
    })
  })

  it('loads nothing early with data saver on', () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })
    link('hub').dispatchEvent(new Event('focusin', { bubbles: true }))
    expect(load).not.toHaveBeenCalled()
    click('hub')
    expect(link('hub').hasAttribute(OPENING_LINK)).toBe(true)
  })
})
