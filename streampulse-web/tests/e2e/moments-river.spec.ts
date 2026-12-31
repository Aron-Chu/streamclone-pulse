import { expect, test, type Page, type Route } from './helpers/portalMockedTest'
import { installHubUxMock, READY_FEATURED_SESSION, type HubUxMockOptions } from './helpers/hubUxMock'
import { archiveMonthName } from './helpers/archiveScope'

/**
 * The Day river at /analytics/moments (Aron's pick A + calendar picker, 28 Nov), on synthetic
 * archive answers shaped like the backend's v2 reads and the hub mock's live moments.
 * No real channel or count; every request is answered here or refused by the network guard.
 */
const DAY = 86_400_000
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const monthOf = (day: string) => day.slice(0, 7)
const monthStart = (month: string, back = 0) => utcDay(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - back, 1))

const today = utcDay(Date.now())
const yesterday = utcDay(Date.parse(today) - DAY)
/** The archive block: `from` and `throughExclusive` are null before its first settled day, `sweptAt` before its first sweep. */
type Bounds = { from: string | null; throughExclusive: string | null; sweptAt: string | null; freshness: string; selection: string; detectorVersion: string }
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')
const archive: Bounds = { from: monthStart(monthOf(today), 3), throughExclusive: today, sweptAt: iso(Date.now() - 30 * 60_000),
  freshness: 'ready', selection: 'top3_per_stream_v1', detectorVersion: 'detector-fixture-1' }
const asOf = iso(Date.now())
const archived = (bounds: Bounds, value: string) => Boolean(bounds.from && bounds.throughExclusive && value >= bounds.from && value < bounds.throughExclusive)
const addDays = (value: string, by: number) => utcDay(Date.parse(value) + by * DAY)
/** A UTC day as the river writes it: "Fri 27 Nov", "Friday 27 November" and "27 November 2026". */
const dayLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(value)).replace(',', '')
const dayLong = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.parse(value)).replace(',', '')
const dateLong = (value: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(value))

/** The availability's months, oldest first: each month's archived days and its moments in `pool`, or no measurement for `unmeasured`. */
function months(bounds: Bounds = archive, unmeasured: readonly string[] = [], pool: () => Fixture[] = moments) {
  const out: object[] = []
  if (!bounds.from || !bounds.throughExclusive || bounds.from >= bounds.throughExclusive) return out
  const from = bounds.from, through = bounds.throughExclusive, items = pool()
  for (let month = monthOf(from); month <= monthOf(addDays(through, -1)); month = monthStart(month, -1).slice(0, 7)) {
    const start = monthStart(month) < from ? from : monthStart(month), end = monthStart(month, -1) < through ? monthStart(month, -1) : through
    const archivedDays = (Date.parse(end) - Date.parse(start)) / DAY
    if (unmeasured.includes(month)) { out.push({ month, state: 'no_measurement', archivedDays, streams: 0, measuredMinutes: 0, moments: null }); continue }
    const count = items.filter(item => monthOf(utcDay(item.at)) === month && archived(bounds, utcDay(item.at))).length
    out.push({ month, state: 'measured', archivedDays, streams: 3, measuredMinutes: 600, moments: count })
  }
  return out
}

const minutes = (peak: number) => Array.from({ length: 21 }, (_, index) => index === 10
  ? { state: 'measured', chat: peak, emotes: 40, top: [[0, 20]] }
  : index === 13 ? { state: 'not_recorded' } : { state: 'measured', chat: Math.round(peak / 4), emotes: 8, top: [] })

/**
 * Yesterday's three moments: two in Just Chatting, one with no known game. Alpha has a VOD, a clip
 * and the server's usual rate; beta and gamma have none of them.
 */
function moments() {
  const at = (hour: number) => Date.parse(`${yesterday}T${String(hour).padStart(2, '0')}:00:00Z`)
  const emotes = [{ name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp', count: 20 }]
  return [
    { id: `dm_${'a'.repeat(32)}`, login: 'fixturealpha', displayName: 'FixtureAlpha', streamId: 'fixture-stream-a', at: at(10), offsetSeconds: 3600, label: 'Chat spike',
      categoryId: '509658', category: 'Just Chatting', chatPerMin: 900, emotesPerMin: 40, topEmotes: emotes, window: minutes(900),
      vodId: '2300000001', vodOffsetSeconds: 3600, clipId: 'FixtureClipAlpha', clipUrl: 'https://clips.twitch.tv/FixtureClipAlpha',
      usual: { chatPerMin: 300, emotesPerMin: 10, chatMultiplier: 3, emoteMultiplier: 4, baselineMinutes: 60, basis: 'stream_average_before_peak' } },
    { id: `dm_${'b'.repeat(32)}`, login: 'fixturebeta', streamId: 'fixture-stream-b', at: at(11), offsetSeconds: 600, label: 'Chat spike',
      categoryId: '509658', category: 'Just Chatting', chatPerMin: 700, emotesPerMin: 40, topEmotes: emotes, window: minutes(700) },
    { id: `dm_${'c'.repeat(32)}`, login: 'fixturegamma', streamId: 'fixture-stream-c', at: at(12), offsetSeconds: 1200, label: 'Chat spike',
      chatPerMin: 500, emotesPerMin: 40, topEmotes: emotes, window: minutes(500) },
  ]
}

type Fixture = ReturnType<typeof moments>[number] | ReturnType<typeof many>[number]

/** `count` moments on `on` (yesterday unless given), biggest first (#n is Fixture<n>), for days that read on a few pages. */
function many(count: number, on = yesterday) {
  const start = Date.parse(`${on}T10:00:00Z`)
  const emotes = [{ name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp', count: 20 }]
  return Array.from({ length: count }, (_, index) => ({
    id: `dm_${(index + 1).toString(16).padStart(32, 'e')}`, login: `fixturech${index + 1}`, displayName: `Fixture${String(index + 1).padStart(2, '0')}`,
    streamId: `fixture-stream-${index + 1}`, at: start + index * 60_000, offsetSeconds: 600 + index * 60, label: 'Chat spike',
    categoryId: '509658', category: 'Just Chatting', chatPerMin: 2000 - index * 10, emotesPerMin: 40, topEmotes: emotes, window: minutes(2000 - index * 10),
  }))
}

/** One page of the archive's read: `limit` at a time from the cursor's offset, days, nights and games on the first page only. */
function ranked(url: URL, pool: () => Fixture[] = moments, bounds: Bounds = archive) {
  const from = url.searchParams.get('from')!, to = url.searchParams.get('to')!, sort = url.searchParams.get('sort')!
  const login = url.searchParams.get('login'), categoryId = url.searchParams.get('categoryId')
  const all = pool().filter(item => { const on = utcDay(item.at); return on >= from && on < to && archived(bounds, on) }).filter(item => !login || item.login === login)
  const matched = all.filter(item => !categoryId || (categoryId === 'none' ? !item.categoryId : item.categoryId === categoryId))
  const sorted = [...matched].sort((a, b) => sort === 'newest' ? b.at - a.at : b.chatPerMin - a.chatPerMin)
  const items = sorted.map((item, index) => ({ ...item, rank: index + 1, score: sort === 'newest' ? item.at : item.chatPerMin }))
  // Each day from the pool: a day with none of the matched moments wasn't recorded.
  const days = Array.from({ length: (Date.parse(to) - Date.parse(from)) / DAY }, (_, index) => {
    const day = utcDay(Date.parse(from) + index * DAY)
    if (!archived(bounds, day)) return { day, state: 'not_archived', streams: null, measuredMinutes: null, moments: null, best: null }
    const onDay = matched.filter(item => utcDay(item.at) === day)
    if (!onDay.length) return { day, state: 'no_measurement', streams: 0, measuredMinutes: 0, moments: null, best: null }
    const best = [...onDay].sort((a, b) => b.chatPerMin - a.chatPerMin)[0]!
    return { day, state: 'measured', streams: 3, measuredMinutes: 600, moments: onDay.length,
      best: { id: best.id, login: best.login, displayName: best.displayName, at: best.at, chatPerMin: best.chatPerMin, score: best.chatPerMin } }
  })
  // Alpha's minute is a whole-site night (the server's count of channels that peaked in it); beta is listed in it, for Compare.
  const alpha = matched.find(item => item.login === 'fixturealpha'), beta = matched.find(item => item.login === 'fixturebeta')
  const nights = alpha ? [{ at: alpha.at, channels: 6, moments: [alpha, beta].filter((item): item is Fixture => Boolean(item))
    .map(item => ({ id: item.id, login: item.login, chatPerMin: item.chatPerMin })) }] : []
  const games = new Map<string | null, number>()
  for (const item of all) { const id = 'categoryId' in item ? item.categoryId ?? null : null; games.set(id, (games.get(id) ?? 0) + 1) }
  const categories = [...games].map(([id, count]) => ({ categoryId: id, category: id ? 'Just Chatting' : null, count }))
  const limit = Number(url.searchParams.get('limit')) || 50
  const start = Number(url.searchParams.get('cursor')?.slice(1) ?? 0)
  const nextCursor = start + limit < items.length ? `o${start + limit}` : null
  const page = { schemaVersion: 2, state: 'ready', scope: 'moment_archive', archive: bounds, from, to, sort, login, categoryId, asOf,
    rankingVersion: sort === 'newest' ? 'newest_v1' : 'volume_v1', totals: { moments: matched.length, ranked: matched.length },
    coverage: all.length ? { state: 'partial', streams: 3, measuredMinutes: 600 } : { state: 'none', streams: 0, measuredMinutes: 0 },
    items: items.slice(start, start + limit), nextCursor, emotes: [{ name: 'KEKW', provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/fixture-kekw/1x.webp' }] }
  return start ? page : { ...page, days, nights, categories }
}

/** What a test changes in the archive's answers: its block and unrecorded months, the moments, the hub, and reads that fail or wait. */
type Serve = {
  bounds?: Bounds; unmeasured?: string[]; pool?: () => Fixture[]; hub?: HubUxMockOptions
  fail?: (url: URL) => boolean; delay?: (url: URL) => number
  /** The availability's clock on its nth answer (default: now, today). */
  clock?: (call: number) => { asOf: string; serverToday: string }
}

/** The archive's reads; the hub mock (registered after, so it answers first) serves Live now. */
async function serveRiver(page: Page, requests: URL[] = [], serve: Serve = {}) {
  const bounds = serve.bounds ?? archive, pool = serve.pool ?? moments
  let checks = 0
  await page.route('**/v1/**', async (route: Route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/discovery/ranked/availability')) {
      const login = url.searchParams.get('login')
      const when = serve.clock?.(checks) ?? { asOf, serverToday: today }
      checks += 1
      return route.fulfill({ json: { schemaVersion: 2, state: 'ready', scope: 'moment_archive', ...when, login, archive: bounds,
        months: months(bounds, serve.unmeasured, () => pool().filter(item => !login || item.login === login)) } })
    }
    if (url.pathname.endsWith('/discovery/ranked')) {
      requests.push(url)
      const wait = serve.delay?.(url) ?? 0
      if (wait) await new Promise(resolve => setTimeout(resolve, wait))
      if (serve.fail?.(url)) return route.fulfill({ status: 503, json: { error: 'fixture_unavailable' } }).catch(() => undefined)
      return route.fulfill({ json: ranked(url, pool, bounds) }).catch(() => undefined)
    }
    if (url.pathname.endsWith('/discovery/ranked/streamers')) return route.fulfill({ status: 404, json: { error: 'not_found' } })
    if (url.pathname.endsWith('/discovery')) return route.fulfill({ status: 503, json: { error: 'legacy_calendar_unused' } })
    return route.fulfill({ json: {} })
  })
  await installHubUxMock(page, serve.hub)
}

/** The archive's reads with `count` moments yesterday; `fail` answers a read with a 503 when it returns true. */
async function serveMany(page: Page, count: number, fail: (url: URL) => boolean = () => false) {
  const requests: URL[] = []
  await serveRiver(page, requests, { pool: () => many(count), fail })
  return requests
}
const detection = (rank: number) => `dm_${rank.toString(16).padStart(32, 'e')}`

const day = (page: Page, value: string) => page.locator(`section[data-mark="${value}"]`)
const cards = (page: Page, value: string) => day(page, value).locator('.mr-card:not(.mr-card-wait)')
const pickButton = (page: Page) => page.getByRole('button', { name: 'Pick a day' })
const picker = (page: Page) => page.getByRole('dialog', { name: 'Pick a day' })
/** Bottom of the sticky controls (and the phone's month bar) that a jump lands below. */
const stickyBottom = (page: Page) => page.evaluate(() => Math.max(...[...document.querySelectorAll<HTMLElement>('.mr-controls, .mr-mbar')]
  .map(element => element.getBoundingClientRect().bottom)))
/** A day row reads twenty at a time; a month (its calendar, Best row and game counts) reads forty. */
const isDayRead = (url: URL) => url.searchParams.get('limit') === '20'
const isMonthRead = (url: URL) => url.searchParams.get('limit') === '40'
const daysRead = (requests: URL[], value?: string) => requests.filter(url => isDayRead(url) && (!value || url.searchParams.get('from') === value))
const monthsRead = (requests: URL[]) => requests.filter(isMonthRead)
const liveHeading = (page: Page) => day(page, 'live').getByRole('heading', { level: 2 })
/** Steps the open calendar back from the month it shows to `month`, one at a time. */
async function calendarBack(page: Page, shown: string, month: string) {
  const index = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7))
  for (let back = 1; back <= index(shown) - index(month); back += 1) {
    await picker(page).getByRole('button', { name: 'Earlier month' }).click()
    await expect(picker(page).getByRole('heading', { level: 2 })).toContainText(archiveMonthName(monthStart(shown, back).slice(0, 7)))
  }
}
/** Targets under 44 × 44 px inside `selector`, by name and size. */
// Sizes are read once motion settles: a translate mid-arrival reads 43.999 for a 44 px box.
const smallTargets = async (page: Page, selector: string) => page.evaluate(async root => {
  await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity).map(animation => animation.finished.catch(() => null)))
  return [...document.querySelectorAll<HTMLElement>(`${root} :is(button, a[href], input, select)`)]
  .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
  .map(element => ({ element, box: element.getBoundingClientRect() }))
  .filter(({ box }) => box.width < 44 || box.height < 44)
  .map(({ element, box }) => `${element.tagName.toLowerCase()}.${String(element.className).trim().split(/\s+/).join('.')} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}" ${Math.round(box.width)}x${Math.round(box.height)}`)
}, selector)
/** How far `selector` (the page when empty) scrolls sideways. */
const sideways = (page: Page, selector = '') => page.evaluate(value => {
  const element = value ? document.querySelector<HTMLElement>(value) : document.documentElement
  return element ? element.scrollWidth - element.clientWidth : -1
}, selector)

test.describe('the Day river', () => {
  // Today and Yesterday are named only while the viewer's date is the row's UTC date.
  test.use({ timezoneId: 'UTC' })

  test('an Emotes link filters loaded moments until the visitor edits the search', async ({ page }) => {
    await serveRiver(page, [])
    await page.goto('/analytics/moments?emote=OMEGALUL&order=newest')
    const search = page.getByRole('searchbox', { name: 'Search the loaded moments by channel, game or emote' })
    await expect(search).toHaveValue('OMEGALUL')
    await expect(cards(page, 'live')).toHaveCount(1)
    await expect(cards(page, yesterday)).toHaveCount(0)
    await search.fill('fixturebeta')
    await expect(page).toHaveURL(/\/analytics\/moments\?order=newest$/)
    await expect(cards(page, yesterday)).toHaveCount(1)
    await search.clear()
    await expect(cards(page, yesterday)).toHaveCount(3)
  })

  test('desktop: Live now, the days biggest first, gaps, the calendar, a game and the detail card', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests: URL[] = []
    await serveRiver(page, requests)
    await page.goto('/analytics/moments')

    // One page, no view tabs; Live now on top with the hub's live moments.
    await expect(page.getByRole('heading', { level: 1, name: 'Moments' })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
    await expect(cards(page, 'live').first()).toBeVisible()
    await expect(cards(page, 'live').first()).toHaveAttribute('aria-label', /live now/)

    // Today is not in the archive yet, so it has no row and no rail tick; yesterday lists its three, biggest first, with the server's count.
    await expect(page.locator(`[data-mark="${today}"]`)).toHaveCount(0)
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['FixtureAlpha', 'fixturebeta', 'fixturegamma'])
    await expect(day(page, yesterday).locator('.mr-meta')).toHaveText('3 moments')
    // No client-side × on the archive's cards: the figure, the game and the archive's minute line (Live now's cards say Latest's ×).
    await expect(cards(page, yesterday).first().locator('.mr-n')).toHaveText('900 chat a minute')
    await expect(cards(page, yesterday).first().locator('.mr-line')).toBeVisible()
    await expect(day(page, yesterday).locator('.mr-card').getByText(/×/)).toHaveCount(0)
    if (Number(yesterday.slice(8)) > 1) await expect(page.locator('.mr-gap .mr-hatch').first()).toBeVisible()
    // Every read is the archive's, by volume.
    for (const url of requests) expect(url.searchParams.get('sort')).toBe('volume')

    // The calendar: opens on this month, Esc closes it and gives focus back.
    await pickButton(page).click()
    await expect(picker(page)).toBeVisible()
    await expect(picker(page).getByRole('heading', { level: 2 })).toContainText(archiveMonthName(monthOf(today)))
    if (today.slice(8) !== '01' && !(await picker(page).locator('.mr-pc-none').count())) await calendarBack(page, monthOf(today), monthStart(monthOf(today), 1).slice(0, 7))
    if (today.slice(8) !== '01') await expect(picker(page).locator('.mr-pc-none').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker(page)).toBeHidden()
    await expect(pickButton(page)).toBeFocused()

    // ‹ › switch months; a pick closes it, lands the day under the sticky controls and gives focus back.
    await pickButton(page).click()
    await picker(page).getByRole('button', { name: 'Earlier month' }).click()
    await expect(picker(page).getByRole('heading', { level: 2 })).toContainText(archiveMonthName(monthStart(monthOf(today), 1).slice(0, 7)))
    await picker(page).getByRole('button', { name: 'Later month' }).click()
    if (monthOf(yesterday) !== monthOf(today)) await picker(page).getByRole('button', { name: 'Earlier month' }).click()
    const cell = picker(page).locator(`button[data-day="${yesterday}"]`)
    await expect(cell).toHaveAttribute('aria-label', /3 moments, biggest 900 chat a minute by FixtureAlpha$/)
    await cell.click()
    await expect(picker(page)).toBeHidden()
    await expect(pickButton(page)).toBeFocused()
    await expect.poll(async () => {
      const box = await day(page, yesterday).boundingBox()
      const top = await stickyBottom(page)
      return box ? Math.abs(box.y - top) < 48 : false
    }, { timeout: 5000 }).toBe(true)

    // A game chip filters the rows and says the month's count.
    const games = page.getByRole('group', { name: /^Game \(counts for / })
    await games.getByRole('button', { name: /^Just Chatting/ }).click()
    await expect(page).toHaveURL(/[?&]categoryId=509658/)
    await expect(cards(page, yesterday)).toHaveCount(2)
    await games.getByRole('button', { name: /^All games/ }).click()
    await expect(cards(page, yesterday)).toHaveCount(3)

    // The detail card opens as a dialog and gives focus back to its card on Esc.
    const first = cards(page, yesterday).first()
    await first.click()
    const detail = page.getByRole('dialog', { name: 'Moment: FixtureAlpha' })
    await expect(detail).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await expect(first).toBeFocused()
  })

  test('forced colors keep the day rail’s bars and gaps, and Live now says in words what its graphs draw', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.emulateMedia({ forcedColors: 'active' })
    await serveRiver(page)
    // Two hours of minutes for each live stream, so its card has a graph to draw.
    const startedAt = Math.floor(Date.now() / 60_000) * 60_000 - 2 * 3_600_000
    await page.route('**/v1/**/streams/*/minutes**', route => route.fulfill({ json: { startedAt: iso(startedAt),
      minutes: Array.from({ length: 121 }, (_, index) => ({ offsetSeconds: index * 60, chatCount: 100 + index % 7 * 10, totalEmoteCount: 10 + index % 5 })) } }))
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const bars = await page.locator('.mr-rail .mr-tk-b').evaluateAll(all => all.map(bar => {
      const style = getComputedStyle(bar)
      return { fill: style.backgroundColor, hatch: style.backgroundImage, gap: Boolean(bar.closest('[data-gap]')), page: getComputedStyle(document.body).backgroundColor }
    }))
    const drawn = bars.filter(bar => !bar.gap)
    expect(drawn.length).toBeGreaterThan(0)
    for (const bar of drawn) {
      expect(bar.fill).not.toBe('rgba(0, 0, 0, 0)')
      expect(bar.fill).not.toBe(bar.page)
    }
    for (const bar of bars.filter(bar => bar.gap)) expect(bar.hatch).toContain('repeating-linear-gradient')
    await expect(page.locator('.mr-day-live .mr-key')).toHaveText(/^On the graphs, the line is .+\. Dashes are the stream’s earlier average\.$/)
  })

  test('the detail card: the server’s video, × usual and night, and nothing a moment lacks', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    await cards(page, yesterday).first().click()
    const alpha = page.getByRole('dialog', { name: 'Moment: FixtureAlpha' })
    await expect(alpha.getByRole('link', { name: /^Watch the lead-up/ })).toHaveAttribute('href', /twitch\.tv\/videos\/2300000001/)
    await expect(alpha).toContainText('3.0× more chat')
    await expect(alpha).toContainText('Whole-site night: 6 channels peaked in this same minute.')
    await page.keyboard.press('Escape')
    await expect(alpha).toBeHidden()

    // Beta has no usual rate, no video and no night: the card offers none of them, says so, and ends at its emotes
    // (real products board M3: the Coming soon tiles are gone).
    await cards(page, yesterday).nth(1).click()
    const beta = page.getByRole('dialog', { name: 'Moment: fixturebeta' })
    await expect(beta).toBeVisible()
    await expect(beta.getByRole('link', { name: /^(Watch the lead-up|Watch the clip)/ })).toHaveCount(0)
    await expect(beta).toContainText('No video link for this moment. The chart stays.')
    await expect(beta).not.toContainText('Coming soon')
    await expect(beta).not.toContainText('ReplayForge')
    await expect(beta).not.toContainText('Whole-site night')
  })

  test('a measured minute the backend sent without top keeps the row line and the chart, with no minutes read', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const fallback: URL[] = []
    await serveRiver(page)
    // The Go encoder leaves out an empty `top` (omitempty); minute 4 is exactly what it sends for a quiet measured minute.
    const goWindow = (peak: number) => minutes(peak).map((minute, index) => {
      if (index === 4) return JSON.parse('{"state":"measured","chat":7,"emotes":0}')
      const { top, ...rest } = minute as { top?: unknown[] }
      return top && top.length ? minute : rest
    })
    await page.route(url => url.pathname.endsWith('/discovery/ranked'), (route: Route) =>
      route.fulfill({ json: ranked(new URL(route.request().url()), () => moments().map(item => ({ ...item, window: goWindow(item.chatPerMin) }))) }))
    // Live now's cards read their own streams' minutes for the picture line (A3); only the archive's streams count here.
    page.on('request', request => { const url = new URL(request.url()); if (url.pathname.endsWith('/minutes') && url.pathname.includes('fixture-stream')) fallback.push(url) })
    await page.goto('/analytics/moments')
    const first = cards(page, yesterday).first()
    await expect(first.locator('.mr-line')).toBeVisible()
    await first.click()
    const alpha = page.getByRole('dialog', { name: 'Moment: FixtureAlpha' })
    await expect(alpha.locator('.mac-figure')).toHaveAttribute('data-state', 'chart')
    await expect(alpha.locator('.mac-figure svg').first()).toBeVisible()
    await expect(alpha).not.toContainText('can’t be read right now')
    expect(fallback).toHaveLength(0)
  })

  test('Newest is the server’s order, and the unknown game is a real filter', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests: URL[] = []
    await serveRiver(page, requests)
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await page.getByRole('group', { name: 'Order' }).getByRole('button', { name: 'Newest' }).click()
    await expect(page).toHaveURL(/[?&]order=newest/)
    await expect.poll(() => requests.some(url => url.searchParams.get('from') === yesterday && url.searchParams.get('sort') === 'newest')).toBe(true)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['fixturegamma', 'fixturebeta', 'FixtureAlpha'])

    await page.goto('/analytics/moments?categoryId=none')
    await expect.poll(() => requests.some(url => url.searchParams.get('categoryId') === 'none')).toBe(true)
    await expect(cards(page, yesterday)).toHaveCount(1)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['fixturegamma'])
    await expect(page.getByRole('group', { name: /^Game \(counts for / }).getByRole('button', { name: /^Unknown/ })).toHaveAttribute('aria-pressed', 'true')
  })

  test('Live now finds each moment’s game by its name, for its colour and the game filter', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    const live = cards(page, 'live')
    await expect(live).toHaveCount(2)
    // The hub sends a game's name and no id. Just Chatting is one of the archive's games and takes its
    // colour; Minecraft isn't, and stays grey.
    await expect(live.filter({ hasText: 'sodapoppin' })).toHaveAttribute('style', /--mr-g:\s*var\(--mr-g0\)/)
    await expect(live.filter({ hasText: 'xQc' })).toHaveAttribute('style', /--mr-g:\s*var\(--mr-gx\)/)

    // A game chip keeps that game's live moments and hides the rest, a game the archive doesn't list included.
    await page.getByRole('group', { name: /^Game \(counts for / }).getByRole('button', { name: /^Just Chatting/ }).click()
    await expect(day(page, 'live').locator('.mr-meta')).toHaveText('1 of 2 moments match')
    await expect(live.locator('.mr-sub b')).toHaveText(['sodapoppin'])

    // The unknown game holds no live moment that names its game.
    await page.goto('/analytics/moments?categoryId=none')
    await expect(day(page, 'live').locator('.mr-meta')).toHaveText('0 of 2 moments match')
    await expect(live).toHaveCount(0)
  })

  // A3, A4, A7–A9 (5 Dec): Live now's cards are Latest's, and one opens its moment in the archive's side sheet.
  test('a Live now card opens its moment in the side sheet; Esc, × and outside close it, ‹ › step, focus comes back', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    const live = cards(page, 'live')
    await expect(live).toHaveCount(2)
    // Latest's picture and its words: no chat figure on the card.
    await expect(live.first().locator('.msc-picture')).toBeVisible()
    await expect(live.first().locator('.mr-hl')).not.toBeEmpty()
    await expect(live.first()).not.toContainText('chat a minute')
    const address = page.url()
    const first = live.first()
    const firstName = (await first.locator('.mr-sub b').textContent())!
    await first.click()
    const sheet = page.getByRole('dialog', { name: `Moment: ${firstName}` })
    await expect(sheet).toBeVisible()
    await expect(sheet).toBeFocused()
    // No clip and no live frame on this card (its picture is the top emotes), so the sheet has no picture: the card's headline is first (A7).
    await expect(sheet.locator('.mr-live-photo')).toHaveCount(0)
    await expect(sheet.locator('.moments-detail > *').first()).toHaveClass(/moments-detail-lede/)
    const cardSaid = (await first.locator('.mr-hl').textContent())!
    await expect(sheet.locator('.moments-detail-lede b')).toHaveText(cardSaid.split(' · ')[0]!)
    // The address is this moment's own link, the river still behind it. Closing gives the river's address back.
    const link = new URL(page.url())
    expect(link.pathname).toBe('/analytics/moments')
    expect(link.searchParams.get('login')).toBe('xqc')
    expect(link.searchParams.get('stream')).toBeTruthy()
    expect(link.searchParams.get('offset')).toMatch(/^\d+$/)
    await expect(cards(page, yesterday)).toHaveCount(3)
    // One line of rates; the rest folded under "More about this moment".
    await expect(sheet.locator('.moments-detail-stat')).toHaveText(/^\d[\d,]* chat a minute · \d[\d,]* emotes a minute$/)
    const more = sheet.locator('details.moments-detail-more')
    await expect(more.locator(':scope > summary')).toHaveText('More about this moment')
    await expect(more).not.toHaveAttribute('open', /.*/)
    await expect(sheet.getByText('Detection window')).toBeHidden()
    await more.locator(':scope > summary').click()
    await expect(sheet.getByText('Detection window')).toBeVisible()
    // Esc closes it and gives focus back to the card.
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(first).toBeFocused()
    expect(page.url()).toBe(address)

    // › steps to the next live moment; × closes, back on that moment's card.
    await first.click()
    await expect(sheet).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Previous moment' })).toBeDisabled()
    await page.getByRole('dialog').getByRole('button', { name: 'Next moment' }).click()
    const secondName = (await live.nth(1).locator('.mr-sub b').textContent())!
    const second = page.getByRole('dialog', { name: `Moment: ${secondName}` })
    await expect(second).toBeVisible()
    await expect(second.getByRole('button', { name: 'Next moment' })).toBeDisabled()
    await second.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(second).toBeHidden()
    await expect(live.nth(1)).toBeFocused()

    // A click outside closes it; so does Back, and Forward opens it again.
    await first.click()
    await expect(sheet).toBeVisible()
    await page.mouse.click(200, 450)
    await expect(sheet).toBeHidden()
    await first.click()
    await expect(sheet).toBeVisible()
    await page.goBack()
    await expect(sheet).toBeHidden()
    expect(page.url()).toBe(address)
    await page.goForward()
    await expect(sheet).toBeVisible()
  })

  // M2 (5 Dec): the sheet slides in and back out; with reduced motion it simply appears and goes.
  test('a Live now moment with a nearby clip keeps the card’s two chips on the sheet’s picture, with no link of its own', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    // Registered after the river's reads, so it answers first: one clip made 30 s after each live moment.
    await page.route(url => /\/v1\/channels\/[^/]+\/clips$/.test(url.pathname), route => {
      const from = Date.parse(new URL(route.request().url()).searchParams.get('startedAt')!)
      return route.fulfill({ json: { items: [{ url: 'https://clips.twitch.tv/FixtureClipLive', title: 'fixture clip', viewCount: 3,
        thumbnailUrl: 'https://static-cdn.jtvnw.net/twitch-clips/fixture-live-480x272.jpg', createdAt: new Date(from + 90_000).toISOString() }] } })
    })
    await page.goto('/analytics/moments')
    const first = cards(page, 'live').first()
    await expect(first.locator('.msc-source')).toHaveText('Nearby clip')
    const time = (await first.locator('.msc-at').textContent())!.trim()
    await first.click()
    const sheet = page.getByRole('dialog', { name: /^Moment: / })
    await expect(sheet).toBeVisible()
    // As the board draws the sheet: the time with its live dot, and what the picture is, both plain chips.
    const chips = sheet.locator('.mr-live-photo-chips > span')
    await expect(chips).toHaveText([time, 'Nearby clip'])
    await expect(chips.first().locator('.mr-live')).toHaveCount(1)
    await expect(sheet.locator('.mr-live-photo a')).toHaveCount(0)
  })

  test('the Live now sheet slides in and out, and is still under reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    const first = cards(page, 'live').first()
    await first.click()
    const sheet = page.locator('.mr-live-dt')
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate(element => getComputedStyle(element).animationName)).toBe('mr-slide-in')
    await page.keyboard.press('Escape')
    await expect(page.locator('.mr-live-layer[data-leaving]')).toHaveCount(1)
    await expect(sheet).toHaveCount(0)
    await expect(first).toBeFocused()

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await first.click()
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate(element => getComputedStyle(element).animationName)).toBe('none')
    expect(await page.locator('.mr-live-body .moments-detail > *').first().evaluate(element => getComputedStyle(element).animationName)).toBe('none')
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(page.locator('.mr-live-layer[data-leaving]')).toHaveCount(0)
    await expect(first).toBeFocused()
  })

  // A5, A6 (5 Dec): a closed archive's empty rail goes. 4A (31 Dec): the newest recaps take the space under the row.
  test('a closed archive: one quiet line over the recent recaps, no rail, and the row takes the width', async ({ page }) => {
    // At this width the rail leaves room for three cards; without it, four (the board's A5).
    await page.setViewportSize({ width: 1024, height: 900 })
    await serveRiver(page)
    await page.route(url => url.pathname.endsWith('/discovery/ranked/availability'), (route: Route) => route.fulfill({ status: 503, json: { error: 'discovery_unavailable' } }))
    await page.goto('/analytics/moments')
    const recaps = page.getByRole('region', { name: 'Recent recaps' })
    await expect(recaps.getByRole('status')).toHaveText('The big moments from past days are off for now. These streams are ready to read.')
    await expect(recaps.getByRole('listitem')).toHaveCount(4)
    await expect(page.locator('.mr-notice')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Check again' })).toHaveCount(0)
    await expect(page.locator('.mr-rail')).toHaveCount(0)
    await expect(page.locator('.mr-controls').getByRole('button', { name: 'Pick a day' })).toHaveCount(0)
    // With the rail's column gone, four cards fit across at this width, not three.
    const card = (await day(page, 'live').locator('.mr-card').first().boundingBox())!.width
    const row = await day(page, 'live').locator('.mr-row').evaluate(element => element.clientWidth)
    expect(Math.floor((row + 16) / (card + 16))).toBe(4)
    // The page header has one link: Latest moments.
    await expect(page.getByRole('navigation', { name: 'More activity' }).getByRole('link')).toHaveText(['Latest moments'])
  })

  test('the side sheet is a card sized to what it holds, 12 px under the controls and in from the window’s edge (S2)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    const bar = (await page.locator('.mr-controls').boundingBox())!
    await cards(page, 'live').first().click()
    const sheet = page.getByRole('dialog', { name: /^Moment: / })
    await expect(sheet).toBeVisible()
    const box = (await sheet.boundingBox())!
    expect(Math.round(box.y)).toBe(Math.round(bar.y + bar.height + 12))
    expect(Math.round(1440 - box.x - box.width)).toBe(12)
    await expect(sheet).toHaveCSS('border-top-left-radius', '12px')
    // It ends with its content, above the window's foot, and grows when "More about this moment" opens.
    const fits = () => sheet.evaluate(element => element.scrollHeight - element.clientHeight)
    expect(await fits()).toBeLessThanOrEqual(0)
    expect(box.y + box.height).toBeLessThan(900 - 12)
    await sheet.getByText('More about this moment').click()
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(box.height)
    expect((await sheet.boundingBox())!.y + (await sheet.boundingBox())!.height).toBeLessThanOrEqual(900 - 12 + 0.5)
    // Scrolled, it sits under the stuck controls the same way.
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await page.mouse.wheel(0, 600)
    await expect.poll(() => page.locator('.mr-controls').evaluate(element => Math.round(element.getBoundingClientRect().top))).toBeLessThan(Math.round(bar.y))
    const stuck = (await page.locator('.mr-controls').boundingBox())!
    await cards(page, yesterday).first().click()
    const archived = page.getByRole('dialog', { name: /^Moment: / })
    await expect(archived).toBeVisible()
    expect(Math.round((await archived.boundingBox())!.y)).toBe(Math.round(stuck.y + stuck.height + 12))
  })

  test('Biggest and Newest order Live now too: the biggest × first, or the newest first (O2)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page, [], { hub: { extraPulseMoments: [{ login: 'channel2', streamId: 's3', offsetSeconds: 3_600, label: 'Chat spike', minutesBefore: 4, chatLift: 6.5 }] } })
    await page.goto('/analytics/moments')
    const names = cards(page, 'live').locator('.mr-sub b')
    // Biggest is the page's default: the one card with a × leads, the rest newest first.
    await expect(page.getByRole('button', { name: 'Biggest', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(names).toHaveText(['channel2', 'xQc', 'sodapoppin'])
    await expect(cards(page, 'live').first().locator('.mr-hl')).toHaveText(/^6\.5× more chat/)
    // The sheet steps through the row in the order it shows: the oldest card leads, and Next goes to the newest.
    await cards(page, 'live').first().click()
    const sheet = page.getByRole('dialog', { name: 'Moment: channel2' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Next moment' }).click()
    await expect(page.getByRole('dialog', { name: 'Moment: xQc' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Newest', exact: true }).click()
    await expect(names).toHaveText(['xQc', 'sodapoppin', 'channel2'])
  })

  test('keyboard: the sheet’s Tab loop reaches More about this moment, and Enter opens it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    await cards(page, 'live').first().click()
    const sheet = page.getByRole('dialog', { name: 'Moment: xQc' })
    await expect(sheet).toBeVisible()
    const more = sheet.locator('summary', { hasText: 'More about this moment' })
    // Back from the start of the loop lands on its last stop: the folded details, not the control before them.
    await page.keyboard.press('Shift+Tab')
    await expect(more).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(sheet.locator('details.moments-detail-more')).toHaveAttribute('open', '')
  })

  test('phone: the Live now sheet is a bottom sheet, every target 44 px, nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    const first = cards(page, 'live').first()
    await first.click()
    const sheet = page.locator('.mr-live-dt')
    await expect(sheet).toBeVisible()
    await page.waitForTimeout(400)
    const box = (await sheet.boundingBox())!
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(840)
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(388)
    expect(await smallTargets(page, '.mr-live-head')).toEqual([])
    expect(await sideways(page, '.mr-live-dt')).toBeLessThanOrEqual(0)
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
    await expect(sheet).toHaveCount(0)
    await expect(first).toBeFocused()
  })

  test('a shared link to #81 of a 100-moment day opens that exact detection, and a refresh reopens it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests = await serveMany(page, 100)
    await page.goto(`/analytics/moments?day=${yesterday}&pick=${detection(81)}`)
    const card = page.getByRole('dialog', { name: 'Moment: Fixture81' })
    await expect(card).toBeVisible()
    await expect(card.locator('.mac-rank')).toContainText('#81')
    // The link stays in the address while it opens, so a refresh opens the same detection again.
    await expect(page).toHaveURL(new RegExp(`[?&]pick=${detection(81)}`))
    // Five pages of twenty at most: #81 is on the fifth, and nothing past it was read.
    const dayReads = () => requests.filter(url => url.searchParams.get('from') === yesterday && url.searchParams.get('to') !== null && url.searchParams.get('limit') === '20')
    expect(dayReads().map(url => url.searchParams.get('cursor'))).toEqual([null, 'o20', 'o40', 'o60', 'o80'])
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'Moment: Fixture81' })).toBeVisible()
    // Closing a link's card takes the moment out of the address and stays on the day.
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Moment: Fixture81' })).toBeHidden()
    await expect(page).not.toHaveURL(/[?&]pick=/)
    await expect(page).toHaveURL(new RegExp(`[?&]day=${yesterday}`))
  })

  test('a card opened from the river: Back closes it at the same row and place, Forward opens it again', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveMany(page, 100)
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(20)
    const row = day(page, yesterday).locator('.mr-row')
    await row.evaluate(element => { element.scrollLeft = 900 })
    // The month's best comes before the days: bring the whole row on screen, so the click itself scrolls nothing.
    await row.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const place = async () => ({ y: await page.evaluate(() => Math.round(window.scrollY)), left: await row.evaluate(element => Math.round(element.scrollLeft)) })
    const before = await place()
    const card = cards(page, yesterday).nth(6)
    const name = await card.locator('.mr-sub b').textContent()
    await card.click()
    const detail = page.getByRole('dialog', { name: `Moment: ${name}` })
    await expect(detail).toBeVisible()
    await expect(page).toHaveURL(/[?&]pick=dm_/)
    await page.goBack()
    await expect(detail).toBeHidden()
    await expect(page).not.toHaveURL(/[?&]pick=/)
    expect(await place()).toEqual(before)
    await expect(card).toBeFocused()
    await page.goForward()
    await expect(detail).toBeVisible()
    // Esc on a card the river opened goes back too, so the address and the history agree.
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await expect(page).not.toHaveURL(/[?&]pick=/)
    expect(await place()).toEqual(before)
  })

  test('a shared link to a missing detection says so, and a failed read keeps the link with a retry', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    let failed = false
    await serveMany(page, 100, url => {
      // The third page fails once.
      if (url.searchParams.get('cursor') !== 'o40' || failed) return false
      failed = true
      return true
    })
    await page.goto(`/analytics/moments?day=${yesterday}&pick=${detection(81)}`)
    const seek = page.getByRole('dialog', { name: 'Shared moment' })
    await expect(seek.getByRole('status')).toContainText('past the first 40')
    await expect(page).toHaveURL(new RegExp(`[?&]pick=${detection(81)}`))
    await seek.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('dialog', { name: 'Moment: Fixture81' })).toBeVisible()
    await page.keyboard.press('Escape')
    // The row kept what it had read and went on without repeating a moment.
    await expect(cards(page, yesterday)).toHaveCount(100)
    const names = await cards(page, yesterday).locator('.mr-sub b').allTextContents()
    expect(new Set(names).size).toBe(100)

    // A detection the day doesn't hold: every page is read, then the card says so and keeps the link.
    await page.goto(`/analytics/moments?day=${yesterday}&pick=dm_${'f'.repeat(32)}`)
    await expect(seek.getByRole('status')).toContainText('isn’t in the archive for')
    await expect(page).toHaveURL(/[?&]pick=dm_f/)
    await expect(seek.getByRole('button', { name: /^Show / })).toBeVisible()
    await seek.getByRole('button', { name: 'Close' }).click()
    await expect(seek).toBeHidden()
    await expect(page).not.toHaveURL(/[?&]pick=/)
  })

  test('a shared link past the first 100 asks before reading further', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests = await serveMany(page, 130)
    await page.goto(`/analytics/moments?day=${yesterday}&pick=${detection(120)}`)
    const seek = page.getByRole('dialog', { name: 'Shared moment' })
    await expect(seek.getByRole('status')).toContainText('isn’t in the first 100')
    expect(requests.some(url => url.searchParams.get('cursor') === 'o100')).toBe(false)
    await seek.getByRole('button', { name: 'Keep looking' }).click()
    await expect(page.getByRole('dialog', { name: 'Moment: Fixture120' })).toBeVisible()
  })

  test('a History address opens the river in its place', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments?view=history')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page).not.toHaveURL(/view=history/)
    await expect(page.getByRole('tab')).toHaveCount(0)
  })

  test('phone: the month bar and the calendar as a bottom sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const bar = page.locator('.mr-mbar')
    await expect(bar).toBeVisible()
    await expect(bar.getByRole('group', { name: 'Month' }).getByRole('button', { name: new RegExp(archiveMonthName(monthOf(today)).slice(0, 3)) }).first()).toBeVisible()
    await bar.getByRole('button', { name: 'Pick a day' }).click()
    await expect(picker(page)).toBeVisible()
    const sheet = await picker(page).boundingBox()
    expect(sheet).not.toBeNull()
    expect(Math.round(sheet!.y + sheet!.height)).toBeGreaterThanOrEqual(840)
    expect(Math.round(sheet!.width)).toBeGreaterThanOrEqual(388)
    if (monthOf(yesterday) !== monthOf(today)) await picker(page).getByRole('button', { name: 'Earlier month' }).click()
    await picker(page).locator(`button[data-day="${yesterday}"]`).click()
    await expect(picker(page)).toBeHidden()
    await expect.poll(async () => {
      const box = await day(page, yesterday).boundingBox()
      const top = await stickyBottom(page)
      return box ? Math.abs(box.y - top) < 48 : false
    }, { timeout: 5000 }).toBe(true)
    // No sideways page scroll at phone width.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  // Audit 4: Live is said only for the network's live rows from a full, current answer.
  test('Live now says Live only for a current answer; rows kept from an earlier answer say they aren’t confirmed live', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    await expect(liveHeading(page)).toHaveText('Live now')
    await expect(day(page, 'live').locator('h2 .mr-live')).toHaveCount(1)
    await expect(day(page, 'live').locator('.mr-meta')).toHaveText('2 moments from 2 live channels')
    await expect(cards(page, 'live').first()).toHaveAttribute('aria-label', /, live now/)
    // The answer is kept on this device; a reload shows it while the new read is held.
    // The river reads the hub with its live moments, a projection kept under its own prefix.
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('sp:publicHubProjection:v1:')))).toBe(true)
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route(/\/v1\/public\/hub(\?.*)?$/, route => held.then(() => route.abort()).catch(() => undefined))
    await page.reload()
    await expect(liveHeading(page)).toHaveText('Recent moments')
    await expect(day(page, 'live').locator('.mr-live')).toHaveCount(0)
    await expect(cards(page, 'live').first()).toHaveAttribute('aria-label', /not confirmed live/)
    await expect(day(page, 'live').locator('.mr-meta')).toContainText('not confirmed live')
    await expect(cards(page, 'live').first()).not.toHaveAttribute('aria-label', /live now/)
    release()
  })

  test('with no live channel, the featured stream’s moments say where they’re from, not Live', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page, [], { hub: { mode: 'zero-live', featuredSession: { ...READY_FEATURED_SESSION, startedAt: iso(Date.now() - 2 * 3_600_000) } } })
    await page.goto('/analytics/moments')
    await expect(liveHeading(page)).toHaveText('Featured stream')
    await expect(day(page, 'live').locator('.mr-live')).toHaveCount(0)
    await expect(cards(page, 'live').first()).toHaveAttribute('aria-label', /from the featured stream/)
    await expect(day(page, 'live').locator('.mr-meta')).toHaveText(/^\d+ moments? from the featured stream, while no live channel has one$/)
  })

  // Audit 5.
  test('a creator link narrows Live now and its count too', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto('/analytics/moments?scope=creator&creator=sodapoppin')
    await expect(cards(page, 'live')).toHaveCount(1)
    await expect(cards(page, 'live').locator('.mr-sub b')).toHaveText(['sodapoppin'])
    await expect(day(page, 'live').locator('.mr-meta')).toHaveText('1 moment from 1 live channel')
    await page.goto('/analytics/moments?scope=creator&creator=fixturealpha')
    await expect(day(page, 'live')).toContainText('fixturealpha has no live moments right now.')
    await expect(cards(page, 'live')).toHaveCount(0)
    await expect(cards(page, yesterday)).toHaveCount(1)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['FixtureAlpha'])
  })

  // Audit 6.
  test('phone: a search reads on through the day when asked, and the calendar says what it searched', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const requests = await serveMany(page, 100)
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(20)
    await page.getByRole('searchbox', { name: 'Search the loaded moments by channel, game or emote' }).fill('Fixture55')
    const row = day(page, yesterday)
    // A day without a match has no row: one message says so. The day asked for by name gets its own.
    await expect(row).toHaveCount(0)
    await expect(page.locator('.mr-search-none')).toHaveText('No matches for “Fixture55” so far.')
    await page.locator('.mr-mbar').getByRole('button', { name: 'Pick a day' }).click()
    await calendarBack(page, monthOf(today), monthOf(yesterday))
    await picker(page).locator(`button[data-day="${yesterday}"]`).click()
    await expect(row).toContainText('None of the first 20 of this day’s moments match “fixture55”.')
    await row.getByRole('button', { name: 'Search more of this day' }).click()
    await expect(row).toContainText('None of the first 40 of this day’s moments match “fixture55”.')
    await row.getByRole('button', { name: 'Search more of this day' }).click()
    await expect(cards(page, yesterday)).toHaveCount(1)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['Fixture55'])
    await expect(row.locator('.mr-meta')).toHaveText('1 match among the first 60 loaded')
    expect(daysRead(requests, yesterday).map(url => url.searchParams.get('cursor'))).toEqual([null, 'o20', 'o40'])
    // The phone calendar counts the matches among what was read, and says so.
    await page.locator('.mr-mbar').getByRole('button', { name: 'Pick a day' }).click()
    await calendarBack(page, monthOf(today), monthOf(yesterday))
    const cell = picker(page).locator(`button[data-day="${yesterday}"]`)
    await expect(cell).toHaveAttribute('aria-label', `${dayLong(yesterday)}, 1 match “fixture55” among the first 60 of 100 moments`)
    await expect(cell.locator('.mr-pc-c')).toHaveText('1+')
    await expect(picker(page).locator('.mr-pk-foot')).toContainText('While searching, each number counts the day’s matches among its loaded moments')
  })

  test('a search that matches nothing says so once, reads older days when asked, and clears', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests: URL[] = [], older = addDays(yesterday, -3)
    await serveRiver(page, requests, { pool: () => [...many(3), ...many(4, older).map((item, index) => ({ ...item, id: `dm_${String(index).padStart(32, 'd')}`, login: `older${index}`, displayName: `Older${index}` }))] })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const search = page.getByRole('searchbox', { name: 'Search the loaded moments by channel, game or emote' })
    await search.fill('zzz')
    await expect(page.locator('.mr-search-none')).toHaveText('No matches for “zzz” so far.')
    await expect(page.locator('.mr')).not.toContainText('None of')
    await expect(page.locator('[data-mark]')).toHaveCount(0)
    // Said once, by the one region that is always there.
    await expect(page.locator('[data-mr-said]')).toHaveText(/^No matches for “zzz” so far\. Checked /)
    const searchOlder = page.getByRole('button', { name: 'Search older days' }), more = page.getByRole('button', { name: 'Search more of these days' })
    await expect(searchOlder.or(more).first()).toBeVisible()
    const before = daysRead(requests).length
    await searchOlder.click()
    await expect.poll(() => daysRead(requests).length).toBeGreaterThan(before)
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(search).toHaveValue('')
    await expect(search).toBeFocused()
    await expect(cards(page, yesterday)).toHaveCount(3)
    // With a match, only its day shows, and that day still reads as it did.
    await search.fill('Fixture02')
    await expect(cards(page, yesterday)).toHaveCount(1)
    await expect(page.locator('.mr-search-none')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Clear search' })).toHaveCount(0)
  })

  for (const [width, low, high] of [[600, 170, 200], [768, 215, 245], [820, 230, 262]] as const) {
    test(`${width}px: a day shows three cards to a row and the page never scrolls sideways`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 })
      await serveMany(page, 8)
      await page.goto('/analytics/moments')
      const box = (await cards(page, yesterday).first().boundingBox())!, third = (await cards(page, yesterday).nth(2).boundingBox())!
      expect(box.width).toBeGreaterThan(low)
      expect(box.width).toBeLessThan(high)
      expect(third.x + third.width).toBeLessThanOrEqual(width)
      expect(await sideways(page)).toBe(0)
    })
  }

  // Audit 7.
  test('at 23:59:30 UTC the days stay readable, and the archive checks again as the day turns', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const tomorrow = addDays(today, 1)
    await page.clock.install({ time: new Date(`${today}T23:59:30Z`) })
    const checks: string[] = []
    page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/discovery/ranked/availability')) checks.push(request.url()) })
    await serveRiver(page, [], { clock: call => call === 0 ? { asOf: `${today}T23:59:30Z`, serverToday: today } : { asOf: `${tomorrow}T00:00:03Z`, serverToday: tomorrow } })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page.locator('.mr-notice')).toHaveCount(0)
    await page.clock.fastForward(32_000)
    await expect.poll(() => checks.length).toBeGreaterThanOrEqual(2)
    // The new day has no row yet, the days already read are still there, and no error between.
    await expect(page.locator(`[data-mark="${tomorrow}"]`)).toHaveCount(0)
    await expect(page.locator(`.mr-gap[data-mark="${today}"]`)).toHaveText(`${dayLabel(today)} · not archived yet`)
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page.locator('.mr-notice')).toHaveCount(0)
  })

  // Audit 8: unswept, swept with no settled day, and catching up are states, not errors.
  for (const [name, bounds] of [
    ['before its first sweep', { ...archive, from: null, throughExclusive: null, sweptAt: null, freshness: 'stale' }],
    ['swept with no settled day', { ...archive, from: null, throughExclusive: today }],
    ['still settling its first day', { ...archive, from: today, throughExclusive: yesterday }],
  ] as const) {
    test(`an archive ${name} says so, with no error and no time promised`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await serveRiver(page, [], { bounds })
      await page.goto('/analytics/moments')
      await expect(page.locator('.mr-rr [role="status"]')).toHaveText('The big moments from past days aren’t here yet. These streams are ready to read.')
      await expect(page.locator('.mr-notice')).toHaveCount(0)
      await expect(page.locator('.mr').getByRole('button', { name: 'Check again' })).toHaveCount(0)
      await expect(page.locator('.mr')).not.toContainText('didn’t load')
      await expect(page.locator('.mr')).not.toContainText('midnight')
      await expect(liveHeading(page)).toHaveText('Live now')
    })
  }

  test('an archive behind and stale says how far it has settled, and promises no time', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page, [], { bounds: { ...archive, throughExclusive: yesterday, freshness: 'stale', sweptAt: iso(Date.now() - 26 * 3_600_000) } })
    await page.goto('/analytics/moments')
    const sync = page.locator('.mr-sync')
    await expect(sync).toContainText(`Settled through ${dateLong(addDays(yesterday, -1))}.`)
    await expect(sync).toContainText('so it may be behind.')
    await expect(page.locator(`.mr-gap[data-mark="${yesterday}"]`)).toHaveText(`${dayLabel(yesterday)} · not archived yet`)
    await expect(page.locator(`[data-mark="${today}"]`)).toHaveCount(0)
    await expect(sync).not.toContainText('midnight')
    await expect(page.locator('.mr-notice')).toHaveCount(0)
  })

  // Audit 9.
  test('a month that can’t be read keeps “not recorded” apart from no moments, and a retry fills it in', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const quiet = addDays(yesterday, -1)
    let down = true
    await serveRiver(page, [], { fail: url => down && isMonthRead(url) && monthOf(url.searchParams.get('from')!) === monthOf(quiet) })
    await page.goto('/analytics/moments')
    const month = page.locator(`.mr-month[data-mark="${monthOf(quiet)}"]`)
    await expect(month.getByRole('button', { name: 'Try again' })).toBeVisible()
    await day(page, quiet).scrollIntoViewIfNeeded()
    await expect(day(page, quiet).locator('.mr-meta')).toHaveText('Not recorded')
    await expect(day(page, quiet)).toContainText('Nothing was recorded on this day.')
    // The calendar says the day couldn’t load rather than drawing it as empty.
    await pickButton(page).click()
    await calendarBack(page, monthOf(today), monthOf(quiet))
    await expect(picker(page).locator('.mr-pc-empty .mr-sr').filter({ hasText: dayLong(quiet) })).toHaveText(`${dayLong(quiet)}, couldn’t load`)
    await page.keyboard.press('Escape')
    down = false
    await month.getByRole('button', { name: 'Try again' }).click()
    await expect(page.locator(`.mr-gap[data-mark="${quiet}"] .mr-hatch`)).toBeVisible()
    await expect(page.locator(`.mr-gap[data-mark="${quiet}"]`)).toHaveText(`${dayLabel(quiet)} · not recorded`)
  })

  test('a month with nothing recorded says so in the rail and its heading, with no Best row', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const oldest = monthOf(archive.from!)
    await serveRiver(page, [], { unmeasured: [oldest] })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const name = archiveMonthName(oldest)
    const rail = page.locator('.mr-rail .mr-rm-l').filter({ hasText: name })
    await expect(rail).toContainText('–')
    await expect(rail.locator('.mr-sr')).toHaveText('not recorded')
    await expect(page.locator(`.mr-month[data-mark="${oldest}"]`)).toContainText('not recorded')
    await expect(page.getByRole('heading', { name: new RegExp(`^Best of ${name}`) })).toHaveCount(0)
  })

  test('a failed second page keeps the first 20, and Try again goes on without repeats', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    let failed = false
    await serveMany(page, 100, url => {
      if (url.searchParams.get('cursor') !== 'o20' || failed) return false
      failed = true
      return true
    })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(20)
    const row = day(page, yesterday).locator('.mr-row')
    const toEnd = () => row.evaluate(element => { element.scrollLeft = element.scrollWidth })
    await toEnd()
    const end = day(page, yesterday).locator('.mr-card-end[role="status"]')
    await expect(end.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(cards(page, yesterday)).toHaveCount(20)
    await end.getByRole('button', { name: 'Try again' }).click()
    await expect(cards(page, yesterday)).toHaveCount(40)
    await toEnd()
    await expect(cards(page, yesterday)).toHaveCount(60)
    expect(new Set(await cards(page, yesterday).locator('.mr-sub b').allTextContents()).size).toBe(60)
  })

  // Audit 10.
  test('after a jump the row, the rail and the reopened calendar agree, a distant unread day included', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    // Three months back, with days below it so the page can scroll it up under the controls.
    const distant = addDays(archive.from!, 20)
    const requests: URL[] = []
    await serveRiver(page, requests, { pool: () => [...moments(), ...many(3, distant)], delay: url => isDayRead(url) && url.searchParams.get('from') === distant ? 1500 : 0 })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const tick = page.locator('.mr-rail .mr-tk[aria-current="location"]')

    await pickButton(page).click()
    await calendarBack(page, monthOf(today), monthOf(yesterday))
    await picker(page).locator(`button[data-day="${yesterday}"]`).click()
    await expect(tick).toHaveAttribute('aria-label', new RegExp(`^${dayLabel(yesterday)} · `))
    await pickButton(page).click()
    await expect(picker(page).locator(`button[data-day="${yesterday}"]`)).toHaveAttribute('aria-current', 'date')
    await expect(picker(page).locator('[aria-current="date"]')).toHaveCount(1)

    // A distant day nobody has read, whose read is slow: it lands under the controls, with one read.
    await calendarBack(page, monthOf(yesterday), monthOf(distant))
    await picker(page).locator(`button[data-day="${distant}"]`).click()
    await expect(cards(page, distant)).toHaveCount(3)
    await expect.poll(async () => {
      const box = await day(page, distant).boundingBox()
      const top = await stickyBottom(page)
      return box ? Math.round(Math.abs(box.y - top)) : Infinity
    }, { timeout: 6000, message: 'the distant day’s distance from the sticky controls, in px' }).toBeLessThan(48)
    expect(daysRead(requests, distant)).toHaveLength(1)
    await expect(tick).toHaveAttribute('aria-label', new RegExp(`^${dayLabel(distant)} · `))
    await pickButton(page).click()
    await expect(picker(page).getByRole('heading', { level: 2 })).toContainText(archiveMonthName(monthOf(distant)))
    await expect(picker(page).locator(`button[data-day="${distant}"]`)).toHaveAttribute('aria-current', 'date')
  })

  // Audit 12.
  test('History bookmarks, plain and filtered, stay on the river; Latest and moment links stay Latest', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page)
    await page.goto(`/analytics/moments?view=history&sort=volume&day=${yesterday}`)
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page).toHaveURL(new RegExp(`[?&]day=${yesterday}`))
    await expect(page).not.toHaveURL(/[?&](view|sort)=/)
    await expect(page.getByRole('tab')).toHaveCount(0)

    await page.goto('/analytics/moments?view=history&sort=newest')
    await expect(page).toHaveURL(/[?&]order=newest/)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['fixturegamma', 'fixturebeta', 'FixtureAlpha'])

    await page.goto(`/analytics/moments?view=history&day=${yesterday}&category=Just%20Chatting`)
    await expect(page).toHaveURL(/[?&]categoryId=509658/)
    await expect(cards(page, yesterday)).toHaveCount(2)
    await page.goto(`/analytics/moments?view=history&day=${yesterday}&category=UnknownFixtureGame`)
    await expect(page.getByText(/Pick a game to open this bookmark/)).toBeVisible()
    await expect(cards(page, yesterday)).toHaveCount(0)
    await page.getByRole('button', { name: /^All games/ }).click()
    await expect(cards(page, yesterday)).toHaveCount(3)

    await page.goto('/analytics/moments?view=history&categoryMissing=true')
    await expect(page).toHaveURL(/[?&]categoryId=none/)
    await expect(cards(page, yesterday)).toHaveCount(1)

    await page.goto(`/analytics/moments?view=history&day=${yesterday}&pick=dm_${'a'.repeat(32)}`)
    await expect(page.getByRole('dialog', { name: 'Moment: FixtureAlpha' })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page.getByRole('tab')).toHaveCount(0)
    await page.goto('/analytics/moments?view=recent')
    await expect(page.getByRole('tab', { name: 'Latest', exact: true })).toHaveAttribute('aria-selected', 'true')
    await page.goto('/analytics/moments?moment=xqc-s1-420')
    await expect(page.getByRole('tab', { name: 'Latest', exact: true })).toBeVisible()
  })

  // Audit 13.
  test('phone: Order, Saved and Compare are in reach, every target is 44 px, and nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await serveRiver(page)
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const controls = page.locator('.mr-controls-phone')
    await expect(controls.getByRole('group', { name: 'Order' })).toBeVisible()
    await expect(controls.getByRole('link', { name: /^Saved/ })).toBeVisible()
    expect(await smallTargets(page, '.mr-controls-phone')).toEqual([])
    expect(await smallTargets(page, '.mr-mbar')).toEqual([])
    expect(await sideways(page)).toBeLessThanOrEqual(0)

    await controls.getByRole('group', { name: 'Order' }).getByRole('button', { name: 'Newest' }).click()
    await expect(page).toHaveURL(/[?&]order=newest/)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['fixturegamma', 'fixturebeta', 'FixtureAlpha'])

    await page.locator('.mr-mbar').getByRole('button', { name: 'Pick a day' }).click()
    await expect(picker(page)).toBeVisible()
    expect(await smallTargets(page, '.mr-pk')).toEqual([])
    expect(await sideways(page, '.mr-pk')).toBeLessThanOrEqual(0)
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    await page.keyboard.press('Escape')

    const opener = cards(page, yesterday).last()
    await opener.click()
    const alpha = page.getByRole('dialog', { name: 'Moment: FixtureAlpha' })
    await expect(alpha).toBeVisible()
    expect(await smallTargets(page, '.mr-dt')).toEqual([])
    expect(await sideways(page, '.mr-dt')).toBeLessThanOrEqual(0)
    expect(await sideways(page)).toBeLessThanOrEqual(0)
    // Compare, on a whole-site night with another channel in it.
    const compare = alpha.getByRole('button', { name: /^Compare channels at / })
    const choice = alpha.getByRole('group', { name: /^Compare with a channel that peaked at / }).getByRole('button', { name: /fixturebeta/ })
    await compare.click()
    await expect(choice).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(alpha).toBeVisible()
    await expect(choice).toHaveCount(0)
    await expect(compare).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(alpha).toHaveCount(0)
    await expect(opener).toBeFocused()

    await opener.click()
    const close = alpha.getByRole('button', { name: 'Close', exact: true })
    await expect(close).toBeVisible()
    await compare.click()
    await choice.click()
    await expect(alpha.locator('.mac-cmp-fig')).toBeVisible()
    const phoneSize = page.viewportSize()!
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(alpha).toBeVisible()
    await expect(alpha.locator('.mac-cmp-fig')).toHaveCount(0)
    await page.setViewportSize(phoneSize)
    await expect(compare).toBeVisible()
    const box = await close.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(44)
    expect(box?.height).toBeGreaterThanOrEqual(44)
    await close.click()
    await expect(alpha).toHaveCount(0)
    await expect(opener).toBeFocused()
  })

  // Audit 14.
  test('keyboard and screen readers: loading is said, Pick a day is in the controls, unavailable dates say why, focus comes back', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page, [], { delay: url => isDayRead(url) && url.searchParams.get('from') === yesterday ? 1500 : 0 })
    await page.goto('/analytics/moments')
    await expect(day(page, yesterday)).toHaveAttribute('aria-busy', 'true')
    await expect(day(page, yesterday).locator('.mr-sr')).toHaveText('Loading this day’s moments…')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(day(page, yesterday)).not.toHaveAttribute('aria-busy', 'true')
    await expect(cards(page, yesterday).first()).toHaveAttribute('aria-label', /, top emote KEKW, /)

    // Pick a day sits in the controls row, just before Saved, so it comes early in keyboard order (A2, 5 Dec).
    await page.locator('.mr-controls .mr-saved').focus()
    await page.keyboard.press('Shift+Tab')
    const skip = page.locator('.mr-controls').getByRole('button', { name: 'Pick a day' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(picker(page)).toBeVisible()
    if (!(await picker(page).locator('.mr-pc-none').count())) await calendarBack(page, monthOf(today), monthStart(monthOf(today), 1).slice(0, 7))
    await expect(picker(page).locator('.mr-pc-none .mr-sr').first()).toHaveText(/, not recorded$/)
    const tree = await picker(page).locator('.mr-pk-grid').ariaSnapshot()
    expect(tree).not.toMatch(/^\s*- text: "?[\d\s]+"?$/m)
    await page.keyboard.press('Escape')
    await expect(picker(page)).toBeHidden()
    await expect(skip).toBeFocused()
  })

  // Audit 15.
  test('a sparse four-month archive with slow month reads reads only days with moments, and a return reads nothing', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const requests: URL[] = []
    await serveRiver(page, requests, { delay: url => isMonthRead(url) ? 650 : 0 })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const counts = () => ({ days: daysRead(requests).length, months: monthsRead(requests).length, all: requests.length })
    const load = counts()
    expect(load.days).toBe(1)
    await page.locator('.mr-rail .mr-rm-l').last().click()
    await expect(page.locator(`.mr-gap[data-mark="${addDays(archive.from!, 1)}"]`)).toBeVisible()
    await page.waitForTimeout(1000)
    const jump = counts()
    expect(jump.days).toBe(1)
    expect(jump.months).toBeLessThanOrEqual(4)
    // A key press lets go of the jump's hold, as a person's scroll does; then back to the top.
    await page.keyboard.press('Home')
    await page.evaluate(() => window.scrollTo(0, 0))
    // The month's best is first under its heading; the newest day follows it.
    await expect(page.locator('.mr-day-best').first()).toBeInViewport()
    await cards(page, yesterday).first().scrollIntoViewIfNeeded()
    await expect(cards(page, yesterday).first()).toBeInViewport()
    await page.waitForTimeout(1200)
    const back = counts()
    console.log(`Moments reads: load ${JSON.stringify(load)}, jump ${JSON.stringify(jump)}, return ${JSON.stringify(back)}`)
    expect(back.all).toBe(jump.all)
  })
})

// Audit 11: a card's time is the viewer's clock, with the local date and zone when they differ from the row's UTC day.
test.describe('the Day river in Phoenix', () => {
  test.use({ timezoneId: 'America/Phoenix' })

  test('a 00:05 UTC peak says its local weekday on the card, its date and zone in its name', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const early = Date.parse(`${yesterday}T00:05:00Z`), later = Date.parse(`${yesterday}T11:00:00Z`)
    await serveRiver(page, [], { pool: () => moments().map(item => item.login === 'fixturealpha' ? { ...item, at: early } : item) })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const local = await page.evaluate(([at, beta]) => {
      const time = (ms: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms)
      return {
        short: new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', ''),
        weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(at),
        long: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(at).replace(',', ''),
        zone: new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(at).find(part => part.type === 'timeZoneName')?.value ?? '',
        time: time(at), beta: time(beta),
      }
    }, [early, later] as const)
    // Thursday evening in Phoenix for a Friday 00:05 UTC peak: the day before the row's.
    expect(local.zone).toBe('MST')
    expect(local.short).toContain(` ${Number(addDays(yesterday, -1).slice(8))} `)
    const alpha = cards(page, yesterday).first()
    await expect(alpha.locator('.mr-time')).toHaveText(`${local.weekday} ${local.time}`)
    expect(await alpha.getAttribute('aria-label')).toMatch(new RegExp(`, ${local.long}, ${local.time.replace(/\s/g, '\\s')} MST$`))
    // Beta's local day is the row's: its plain time.
    await expect(cards(page, yesterday).nth(1).locator('.mr-time')).toHaveText(local.beta)
  })

  test('a day row says its date is UTC, the page says when that day runs here, and rail ticks are 24px tall', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 })
    await serveRiver(page, [])
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday).first()).toBeVisible()
    await expect(page.locator(`#mr-${yesterday} h3`)).toHaveText(/UTC$/)
    await expect(page.locator('.mr-zone')).toHaveText(/^Dates here are UTC days, 5:00\sPM to 5:00\sPM your time\. Each card shows your time\.$/)
    // One target for each day of yesterday's month the archive has reached, newest first, by its date and what it holds.
    // On the first of a month the rail opens on the new month, so open the one before.
    const month = page.locator('.mr-rail .mr-rm').filter({ has: page.getByRole('button', { name: new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(Date.parse(yesterday)) }) })
    if (monthOf(yesterday) !== monthOf(today)) await month.locator('.mr-rm-l').click()
    const ticks = month.locator('.mr-tk')
    const dates = Array.from({ length: Number(yesterday.slice(8)) }, (_, index) => addDays(yesterday, -index))
    await expect(ticks).toHaveCount(dates.length)
    // Each is a button that works, not a mark that looks like one.
    await expect(month.locator('button.mr-tk:enabled')).toHaveCount(dates.length)
    for (const [index, date] of dates.entries()) {
      const label = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(date)).replace(',', '')
      await expect(ticks.nth(index)).toHaveAccessibleName(new RegExp(`^${label} · ([\\d,]+ moments|not recorded)$`))
    }
    const boxes = await ticks.evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { width: box.width, height: box.height, top: box.top } }))
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(24)
      expect(box.width).toBeGreaterThanOrEqual(24)
    }
    // Each tick's own 24 px: none overlaps the next.
    const tops = boxes.map(box => box.top).sort((a, b) => a - b)
    for (let i = 1; i < tops.length; i += 1) expect(tops[i]! - tops[i - 1]!).toBeGreaterThanOrEqual(24 - 0.01)
    // And from the keyboard it goes to its own day.
    const target = dates[1] ?? dates[0]!
    const chosen = ticks.nth(dates.indexOf(target))
    if (dates[1]) await expect(chosen).not.toHaveAttribute('aria-current', 'location')
    await chosen.focus()
    await page.keyboard.press('Enter')
    await expect(chosen).toHaveAttribute('aria-current', 'location')
    // A day with moments is a section, one without is a single line: both carry the day's mark, and land near the top.
    await expect.poll(() => page.locator(`#mr-${target}`).evaluate(node => node.getBoundingClientRect().top)).toBeLessThan(260)
    expect(await page.locator(`#mr-${target}`).evaluate(node => node.getBoundingClientRect().top)).toBeGreaterThan(0)
  })
})
