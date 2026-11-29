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
/** A day row reads twenty at a time; a month (its calendar, Best row and game counts) reads ten. */
const isDayRead = (url: URL) => url.searchParams.get('limit') === '20'
const isMonthRead = (url: URL) => url.searchParams.get('limit') === '10'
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
const smallTargets = (page: Page, selector: string) => page.evaluate(root => [...document.querySelectorAll<HTMLElement>(`${root} :is(button, a[href], input, select)`)]
  .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
  .map(element => ({ element, box: element.getBoundingClientRect() }))
  .filter(({ box }) => box.width < 44 || box.height < 44)
  .map(({ element, box }) => `${element.tagName.toLowerCase()}.${String(element.className).trim().split(/\s+/).join('.')} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}" ${Math.round(box.width)}x${Math.round(box.height)}`), selector)
/** How far `selector` (the page when empty) scrolls sideways. */
const sideways = (page: Page, selector = '') => page.evaluate(value => {
  const element = value ? document.querySelector<HTMLElement>(value) : document.documentElement
  return element ? element.scrollWidth - element.clientWidth : -1
}, selector)

test.describe('the Day river', () => {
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

    // Today is not in the archive yet; yesterday lists its three, biggest first, with the server's count.
    await expect(day(page, today).getByText(/join the archive once the day is over and its streams have ended and settled/)).toBeVisible()
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(cards(page, yesterday).locator('.mr-sub b')).toHaveText(['FixtureAlpha', 'fixturebeta', 'fixturegamma'])
    await expect(day(page, yesterday).locator('.mr-meta')).toHaveText('3 moments · biggest 900 by FixtureAlpha')
    // No client-side ×: the card shows the figure and the game, and the archive's minute line.
    await expect(cards(page, yesterday).first().locator('.mr-n')).toHaveText('900 chat a minute')
    await expect(cards(page, yesterday).first().locator('.mr-line')).toBeVisible()
    await expect(page.locator('.mr-card').getByText(/×/)).toHaveCount(0)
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
    page.on('request', request => { const url = new URL(request.url()); if (url.pathname.endsWith('/minutes')) fallback.push(url) })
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
    await page.evaluate(() => window.scrollBy(0, 120))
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
    // The new day's Today row, the days already read still there, and no error between.
    await expect(day(page, tomorrow).getByRole('heading', { level: 3, name: /^Today/ })).toBeVisible()
    await expect(page.locator(`.mr-gap[data-mark="${today}"]`)).toHaveText(`${dayLabel(today)} · not archived yet`)
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(page.locator('.mr-notice')).toHaveCount(0)
  })

  // Audit 8: unswept, swept with no settled day, and catching up are states, not errors.
  for (const [name, bounds, title] of [
    ['before its first sweep', { ...archive, from: null, throughExclusive: null, sweptAt: null, freshness: 'stale' }, 'The archive hasn’t been built yet.'],
    ['swept with no settled day', { ...archive, from: null, throughExclusive: today }, 'No settled days yet.'],
    ['still settling its first day', { ...archive, from: today, throughExclusive: yesterday }, 'No settled days yet.'],
  ] as const) {
    test(`an archive ${name} says so, with no error and no time promised`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await serveRiver(page, [], { bounds })
      await page.goto('/analytics/moments')
      const notice = page.locator('.mr-notice')
      await expect(notice.getByRole('heading', { name: title })).toBeVisible()
      await expect(notice.getByRole('button', { name: 'Check again' })).toBeVisible()
      await expect(page.locator('.mr')).not.toContainText('couldn’t be checked')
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
    await expect(day(page, today).locator('.mr-note')).toBeVisible()
    await expect(day(page, today)).not.toContainText('midnight')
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
  test('keyboard and screen readers: loading is said, Jump to a day comes early, unavailable dates say why, focus comes back', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await serveRiver(page, [], { delay: url => isDayRead(url) && url.searchParams.get('from') === yesterday ? 1500 : 0 })
    await page.goto('/analytics/moments')
    await expect(day(page, yesterday)).toHaveAttribute('aria-busy', 'true')
    await expect(day(page, yesterday).locator('.mr-sr')).toHaveText('Loading this day’s moments…')
    await expect(cards(page, yesterday)).toHaveCount(3)
    await expect(day(page, yesterday)).not.toHaveAttribute('aria-busy', 'true')
    await expect(cards(page, yesterday).first()).toHaveAttribute('aria-label', /, top emote KEKW, /)

    await page.locator('.mr-controls .mr-saved').focus()
    await page.keyboard.press('Tab')
    const skip = page.getByRole('button', { name: 'Jump to a day' })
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

  test('a 00:05 UTC peak says its local date and zone, on the card and in its name', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const early = Date.parse(`${yesterday}T00:05:00Z`), later = Date.parse(`${yesterday}T11:00:00Z`)
    await serveRiver(page, [], { pool: () => moments().map(item => item.login === 'fixturealpha' ? { ...item, at: early } : item) })
    await page.goto('/analytics/moments')
    await expect(cards(page, yesterday)).toHaveCount(3)
    const local = await page.evaluate(([at, beta]) => {
      const time = (ms: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms)
      return {
        short: new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(',', ''),
        long: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(at).replace(',', ''),
        zone: new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(at).find(part => part.type === 'timeZoneName')?.value ?? '',
        time: time(at), beta: time(beta),
      }
    }, [early, later] as const)
    // Thursday evening in Phoenix for a Friday 00:05 UTC peak: the day before the row's.
    expect(local.zone).toBe('MST')
    expect(local.short).toContain(` ${Number(addDays(yesterday, -1).slice(8))} `)
    const alpha = cards(page, yesterday).first()
    await expect(alpha.locator('.mr-time')).toHaveText(`${local.short} · ${local.time} ${local.zone}`)
    expect(await alpha.getAttribute('aria-label')).toMatch(new RegExp(`, ${local.long}, ${local.time.replace(/\s/g, '\\s')} MST$`))
    // Beta's local day is the row's: its plain time.
    await expect(cards(page, yesterday).nth(1).locator('.mr-time')).toHaveText(local.beta)
  })
})
