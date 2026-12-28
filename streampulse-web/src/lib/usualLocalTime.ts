import { clockWords, dayWords, usualFreshUntil, usualIsFresh, usualStartIn, zoneClock } from '../../scripts/usual-times.mjs'

/** The reader's time zone, or null when the browser doesn't say or can't convert to it: the page then keeps its reference clock. */
export function viewerTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (!zone || zone === 'Etc/Unknown') return null
    zoneClock(0, zone)
    return zone
  } catch {
    return null
  }
}

// Browsers still report these zones by an older city name.
const CITY_NOW: Record<string, string> = { 'Asia/Calcutta': 'Kolkata', 'Asia/Katmandu': 'Kathmandu', 'Asia/Rangoon': 'Yangon', 'Asia/Saigon': 'Ho Chi Minh City', 'Europe/Kiev': 'Kyiv' }

/** "Phoenix" from "America/Phoenix"; a zone that names no place ("UTC", "Etc/GMT+5") is given as it is. */
export const zonePlace = (zone: string) => CITY_NOW[zone] ?? (zone.startsWith('Etc/') ? zone.slice(4) : zone.split('/').at(-1)!.replace(/_/g, ' '))

export function onDaysWords(days: number[]): string {
  const words = dayWords(days)
  return words === null ? '' : words === 'every day' ? 'nearly every day' : `mostly ${words}`
}

type Options = { now?: number; viewerZone?: string | null }

/**
 * Moves a served streamer summary (scripts/usual-page.mjs) to the reader's clock, in place: the usual start with
 * the days it fell on there, and the date and time of each stream. The start is converted on the date of the last
 * measured stream, as the page's other clocks are, so two lines never give one place two times. Each line replaces
 * one of the same height, so nothing below it moves. Once the pattern is over 14 days old it gives no clock at all
 * and says so. Safe to run again on the same nodes.
 */
export function localizeUsualSummary(root: ParentNode, { now = Date.now(), viewerZone = viewerTimeZone() }: Options = {}): void {
  if (!root.querySelector('[data-usual]')) return
  const asOf = root.querySelector<HTMLElement>('[data-usual-fresh-until]')
  const start = root.querySelector<HTMLElement>('[data-usual-start]')
  const old = asOf !== null && now > Date.parse(asOf.dataset.usualFreshUntil!)
  if (old && !asOf.dataset.usualOld) {
    asOf.dataset.usualOld = 'true'
    root.querySelector('[data-usual-elsewhere]')?.remove()
    if (start) start.textContent = 'This start time is out of date. Our last measured stream ended over 14 days ago.'
    else asOf.textContent = `${asOf.textContent!.replace(/\.$/, '')}, over 14 days ago, so this may have changed.`
  }
  if (!viewerZone) return
  if (start && !asOf?.dataset.usualOld) {
    const { minute, days, zone, at } = start.dataset
    const there = usualStartIn({ minute: Number(minute), days: days ? days.split(',').map(Number) : [], timeZone: zone! }, viewerZone, Date.parse(at!))
    // The line above names the days already; they are only worth saying again where they fall a day over.
    const when = there.days.join() === days ? '' : onDaysWords(there.days)
    const time = document.createElement('strong')
    time.textContent = clockWords(there.minute)
    start.replaceChildren('That’s ', time, ` your time (${zonePlace(viewerZone)})${when ? `, ${when}` : ''}.`)
  }
  const date = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: viewerZone })
  for (const node of root.querySelectorAll<HTMLTimeElement>('time[data-usual-date]')) node.textContent = date.format(new Date(node.dateTime))
  for (const node of root.querySelectorAll<HTMLTimeElement>('time[data-usual-clock]')) {
    node.textContent = clockWords(zoneClock(Date.parse(node.dateTime), viewerZone).minute)
    node.closest('td')?.setAttribute('data-label', 'Start (your time)')
  }
  const head = root.querySelector('[data-usual-clock-head]')
  if (head) head.textContent = 'Went live (your time)'
}

/**
 * Runs `check` again at `next()`, the moment a pattern runs out in a page left open, and whenever the reader comes
 * back to it: a sleeping laptop skips timers, and a time zone can change while the page is away. Returns its cleanup.
 */
export function onUsualExpiry(next: () => number | null, check: () => void): () => void {
  let timer = 0
  const wait = () => {
    window.clearTimeout(timer)
    const at = next()
    // Browsers fire a longer timer at once.
    if (at !== null && at >= Date.now()) timer = window.setTimeout(again, Math.min(at - Date.now() + 1, 2 ** 31 - 1))
  }
  const again = () => { if (!document.hidden) check(); wait() }
  wait()
  document.addEventListener('visibilitychange', again)
  window.addEventListener('focus', again)
  window.addEventListener('pageshow', again)
  return () => {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', again)
    window.removeEventListener('focus', again)
    window.removeEventListener('pageshow', again)
  }
}

/** `localizeUsualSummary`, kept true for as long as the summary is on screen. */
export function keepUsualSummaryLocal(root: ParentNode): () => void {
  localizeUsualSummary(root)
  const asOf = root.querySelector<HTMLElement>('[data-usual-fresh-until]')
  if (!asOf) return () => {}
  return onUsualExpiry(() => asOf.dataset.usualOld ? null : Date.parse(asOf.dataset.usualFreshUntil!), () => localizeUsualSummary(root))
}

export { clockWords, usualFreshUntil, usualIsFresh, usualStartIn }
