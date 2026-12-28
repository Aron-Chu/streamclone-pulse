// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepUsualSummaryLocal, localizeUsualSummary, onDaysWords, viewerTimeZone, zonePlace } from '../src/lib/usualLocalTime'

const NOW = Date.parse('2026-12-26T12:00:00Z')
const page = (zone = 'America/New_York') => {
  const root = document.createElement('div')
  root.innerHTML = `<article data-usual>
    <p data-usual-start data-minute="1320" data-days="0,1,2,3,4" data-zone="${zone}" data-at="2026-12-20T03:00:00Z">Reference clock: Eastern Time, New York.</p>
    <span data-usual-elsewhere>That was 3:00 AM in London. </span><span data-usual-fresh-until="2027-01-03T09:00:00.000Z">Last measured stream: <time datetime="2026-12-20T03:00:00Z">Dec 19, 2026</time>.</span>
    <time datetime="2026-12-20T03:00:00Z" data-usual-date>Sat, Dec 19</time>
    <table><tr><th data-usual-clock-head>Went live (ET)</th></tr><tr><td data-label="Went live (ET)"><time datetime="2026-12-20T03:00:00Z" data-usual-clock>10:00 PM</time></td></tr></table></article>`
  return root
}
const text = (root: Element, selector: string) => root.querySelector(selector)!.textContent

afterEach(() => vi.restoreAllMocks())

describe('a served streamer page on the reader’s clock', () => {
  it('moves the start and its days together, past midnight', () => {
    const root = page()
    localizeUsualSummary(root, { now: NOW, viewerZone: 'Europe/London' })
    expect(text(root, '[data-usual-start]')).toBe('That’s 3:00 AM your time (London), mostly Tuesday to Saturday.')
    expect(text(root, '[data-usual-date]')).toBe('Sun, Dec 20')
    expect(text(root, '[data-usual-clock]')).toBe('3:00 AM')
    expect(text(root, '[data-usual-clock-head]')).toBe('Went live (your time)')
  })

  it('gives the same words when it runs twice', () => {
    const root = page()
    localizeUsualSummary(root, { now: NOW, viewerZone: 'America/Phoenix' })
    const once = root.innerHTML
    localizeUsualSummary(root, { now: NOW, viewerZone: 'America/Phoenix' })
    expect(root.innerHTML).toBe(once)
    expect(text(root, '[data-usual-start]')).toBe('That’s 8:00 PM your time (Phoenix).')
  })

  it('converts on the date of the last stream, so it never disagrees with the other clocks beside it', () => {
    // Between 14 and 28 March New York has moved its clocks and London has not: a page read then once said 2 AM for a
    // London reader beside “3 AM in London”.
    const root = page()
    root.querySelector<HTMLElement>('[data-usual-fresh-until]')!.dataset.usualFreshUntil = '2027-04-01T00:00:00Z'
    localizeUsualSummary(root, { now: Date.parse('2027-03-21T17:00:00Z'), viewerZone: 'Europe/London' })
    expect(text(root, '[data-usual-start]')).toContain('That’s 3:00 AM your time')
    expect(text(root, '[data-usual-elsewhere]')).toContain('3:00 AM in London')
  })

  it.each([['Australia/Adelaide', '1:30 PM'], ['Asia/Kolkata', '8:30 AM'], ['Pacific/Honolulu', '5:00 PM']])('reads right in %s', (zone, clock) => {
    const root = page()
    localizeUsualSummary(root, { now: NOW, viewerZone: zone })
    expect(text(root, '[data-usual-start]')).toContain(`That’s ${clock} your time`)
  })

  it('keeps the labelled reference clock when the browser gives no time zone', () => {
    const root = page(), served = root.innerHTML
    localizeUsualSummary(root, { now: NOW, viewerZone: null })
    expect(root.innerHTML).toBe(served)
  })

  it('takes every clock away once the pattern has run out, only after the last allowed moment', () => {
    const root = page(), cutoff = Date.parse('2027-01-03T09:00:00.000Z')
    localizeUsualSummary(root, { now: cutoff, viewerZone: 'Europe/London' })
    expect(text(root, '[data-usual-start]')).toContain('your time')
    localizeUsualSummary(root, { now: cutoff + 1, viewerZone: 'Europe/London' })
    localizeUsualSummary(root, { now: cutoff + 1, viewerZone: 'Europe/London' })
    expect(text(root, '[data-usual-start]')).toBe('This start time is out of date. Our last measured stream ended over 14 days ago.')
    expect(root.querySelector('[data-usual-elsewhere]')).toBeNull()
    expect(text(root, '[data-usual-fresh-until]')).toBe('Last measured stream: Dec 19, 2026.')
  })

  it('says it beside the date on a page that never had a steady start', () => {
    const root = page()
    root.querySelector('[data-usual-start]')!.remove()
    for (let n = 0; n < 2; n++) localizeUsualSummary(root, { now: Date.parse('2027-01-06T12:00:00Z'), viewerZone: null })
    expect(text(root, '[data-usual-fresh-until]')).toBe('Last measured stream: Dec 19, 2026, over 14 days ago, so this may have changed.')
  })

  it('leaves a page without measured starts alone', () => {
    const root = document.createElement('div')
    root.innerHTML = '<time datetime="2026-12-20T03:00:00Z" data-usual-date>Sat</time>'
    localizeUsualSummary(root, { now: NOW, viewerZone: 'Asia/Tokyo' })
    expect(root.textContent).toBe('Sat')
  })
})

describe('a page left open', () => {
  afterEach(() => vi.useRealTimers())
  // The whole set would swap Intl too, and with it the time zone stub below.
  const freeze = (now: number) => vi.useFakeTimers({ now, toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  const zone = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)

  it('runs out on the minute, without a reload', () => {
    freeze(Date.parse('2027-01-03T08:59:00Z'))
    zone('Europe/London')
    const root = page(), stop = keepUsualSummaryLocal(root)
    expect(text(root, '[data-usual-start]')).toContain('your time')
    vi.advanceTimersByTime(60_000)
    expect(text(root, '[data-usual-start]')).toContain('your time')
    vi.advanceTimersByTime(1)
    expect(text(root, '[data-usual-start]')).toContain('out of date')
    stop()
  })

  it('looks again when the reader comes back: the time zone and the date', () => {
    freeze(NOW)
    zone('Europe/London')
    const root = page(), stop = keepUsualSummaryLocal(root)
    zone('Asia/Tokyo')
    window.dispatchEvent(new Event('focus'))
    expect(text(root, '[data-usual-start]')).toContain('12:00 PM')
    // A laptop asleep past the date: no timer ran.
    vi.setSystemTime(Date.parse('2027-01-06T12:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(text(root, '[data-usual-start]')).toContain('out of date')
    stop()
  })

  it('stops looking once it is gone', () => {
    freeze(NOW)
    zone('Europe/London')
    const root = page()
    keepUsualSummaryLocal(root)()
    expect(vi.getTimerCount()).toBe(0)
    zone('Asia/Tokyo')
    window.dispatchEvent(new Event('focus'))
    expect(text(root, '[data-usual-start]')).toContain('(London)')
  })
})

describe('the reader’s time zone', () => {
  const zone = (timeZone: string | undefined) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)
  it('is null when it is missing, unknown or not supported', () => {
    for (const given of [undefined, '', 'Etc/Unknown', 'Mars/Olympus']) { zone(given); expect(viewerTimeZone()).toBeNull() }
    zone('Asia/Tokyo')
    expect(viewerTimeZone()).toBe('Asia/Tokyo')
  })
  it('is named by its place', () => {
    expect([zonePlace('America/Argentina/Buenos_Aires'), zonePlace('UTC'), zonePlace('Etc/GMT+5'), zonePlace('Asia/Calcutta')]).toEqual(['Buenos Aires', 'UTC', 'GMT+5', 'Kolkata'])
    expect([onDaysWords([]), onDaysWords([0, 1, 2, 3, 4, 5, 6]), onDaysWords([1, 3])]).toEqual(['', 'nearly every day', 'mostly Tuesday and Thursday'])
  })
})
