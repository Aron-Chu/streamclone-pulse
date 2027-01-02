import { expect, test, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'
import { switchOn } from './helpers/momentWatchMock'

// The Hub's live wire, in a build with VITE_PUBLIC_HUB_WIRE on: down the right from 1320 px and right under the
// page's top below that, in place of Top moments today and Picking up now. The channel furthest above its usual chat
// leads, three more follow, then the latest spikes. A spike the last reply did not list arrives: at 3× or more its
// emote drops onto the graph's newest bar; at 6× or more a line also stands over the plot for 8 s. While the pointer
// or the keyboard is in it, nothing moves and a button counts what came in. The mock's two moments carry measured
// comparisons; a later reply adds one at 6.5× its usual chat. Every name is the mock's.

const wireOn = switchOn('VITE_PUBLIC_HUB_WIRE')
const stripOn = wireOn && switchOn('VITE_PUBLIC_EMOTES_PAGE')

const WIRE = '#wire'
const ROWS = `${WIRE} [data-wire-id]`
const SPIKES = `${ROWS}[data-type="mom"]`
const CARD = '[data-hub-bar-card]'

type Reply = { activity: { points: Array<{ t: number }> }; livePulseMoments: Array<Record<string, unknown>> }

/** Opens the Hub on the mock, then serves its first reply again from here, so a test can add to it between polls. */
async function openHub(page: Page, width: number) {
  await page.context().route(/^https:\/\/api\.streampulse\.stream\//, route => route.fulfill({ status: 404, json: {} }))
  // the mock's moments are 2 and 4 minutes in, which the list leaves out (TOP_START_MIN): serve them an hour in
  await installHubUxMock(page, { withComparisons: true, bucketEmoteDetail: true, momentOffsets: [3600, 3600] })
  await page.setViewportSize({ width, height: 900 })
  const first = page.waitForResponse(response => /\/v1\/public\/hub\?/.test(response.url()))
  await page.goto('/analytics')
  const reply = (await (await first).json()) as Reply
  await page.route(/\/v1\/public\/hub(\?.*)?$/, route => route.fulfill({ json: reply }))
  await page.reload()
  await expect(page.locator(ROWS).first()).toBeVisible()
  return reply
}

/** A moment the mock never served, at the newest bar, its chat 6.5× its own earlier average. */
function bigMoment(reply: Reply) {
  const at = reply.activity.points[reply.activity.points.length - 1]!.t
  const metric = (current: number, baseline: number) => ({
    state: 'ready', currentPerMin: current, baselinePerMin: baseline, multiplier: current / baseline, absoluteDeltaPerMin: current - baseline,
    currentMeasuredMinutes: 1, currentExpectedMinutes: 1, baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100,
  })
  return {
    ...reply.livePulseMoments[0],
    publicMomentId: 'public-wire-big',
    login: 'channel3',
    displayName: 'channel3',
    streamId: 's-wire-big',
    offsetSeconds: 1800,
    at,
    // a chat moment whose own counts match its comparison (counts that disagree get no ×)
    label: 'Chat spike',
    kind: 'chat_spike',
    chatPerMin: 520,
    emotesPerMin: 40,
    comparison: {
      baselineKind: 'current_stream_measured_average_before_event', eventAt: at,
      baselineWindow: { start: at - 30 * 60_000, end: at, expectedMinutes: 30, measuredMinutes: 30, coveragePct: 100 },
      chat: metric(520, 80), emotes: metric(40, 40),
      evidence: { ircBound: true, eventRollupAvailable: true, baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100 },
    },
  }
}

test.describe('Hub live wire', () => {
  // To run these, build and run with VITE_PUBLIC_HUB_WIRE=1 exported.
  test.skip(!wireOn, 'needs a build with VITE_PUBLIC_HUB_WIRE on')

  test('stands beside the graph and stays in view on a desktop, and comes before it on a narrow page', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440)
    await expect(page.locator('#top-moments, #latest')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Live wire' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Latest spikes' })).toBeVisible()
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!
    const graph = await box('#activity')
    expect((await box(WIRE)).x).toBeGreaterThanOrEqual(graph.x + graph.width - 1)
    // scrolled to the channels, the wire is still there, and fits the window
    await page.locator('#channels').scrollIntoViewIfNeeded()
    await expect.poll(async () => {
      const wire = await box(WIRE)
      return wire.y >= 0 && wire.y < 200 && wire.y + wire.height <= 900
    }).toBe(true)
    for (const width of [1100, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect.poll(async () => {
        const wire = await box(WIRE)
        return wire.y + wire.height <= (await box('#activity')).y + 1
      }, { message: `${width}px` }).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    }
  })

  test('filters, marks the bar of the row pointed at, and a row opens its moment', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440)
    const all = await page.locator(ROWS).count()
    const seg = page.locator(`${WIRE} .hw-seg`)
    await seg.getByRole('button', { name: 'Spikes' }).click()
    await expect(page.locator(`${ROWS}[data-type="pick"]`)).toHaveCount(0)
    await seg.getByRole('button', { name: 'Picking up' }).click()
    await expect(page.locator(SPIKES)).toHaveCount(0)
    await seg.getByRole('button', { name: 'All' }).click()
    await expect(page.locator(ROWS)).toHaveCount(all)

    const row = page.locator(SPIKES).first().getByRole('link')
    await row.hover()
    await expect(page.locator('[data-hub-wire-bar]')).toBeVisible()
    await page.mouse.move(0, 0)
    await expect(page.locator('[data-hub-wire-bar]')).toHaveCount(0)

    await row.click()
    await expect(page).toHaveURL(/\/analytics\/moments\?/)
  })

  test('a later reply’s 6.5× spike arrives once, then settles; under the pointer the list holds still and counts it', async ({ page }) => {
    await page.clock.install()
    const reply = await openHub(page, 1440)
    await expect(page.locator(`${ROWS}.hw-fresh`)).toHaveCount(0)
    await expect(page.locator('[data-hub-wire-big]')).toHaveCount(0)

    // The 24h hub polls every 45 s (±15 %): run the page clock past the next poll.
    reply.livePulseMoments.push(bigMoment(reply))
    await page.clock.fastForward(60_000)
    const fresh = page.locator(`${ROWS}.hw-fresh`)
    await expect(fresh).toHaveCount(1)
    await expect(fresh).toHaveAttribute('data-wire-id', /channel3|wire-big/)
    await expect(page.locator('[data-hub-wire-event].hw-go')).toHaveCount(1)
    const big = page.locator('[data-hub-wire-big]')
    await expect(big).toContainText('channel3')
    await expect(big).toContainText('6.5×')

    // eight seconds on, the row, the mark and the line have settled
    await page.clock.runFor(9_000)
    await expect(page.locator(`${ROWS}.hw-fresh`)).toHaveCount(0)
    await expect(page.locator('[data-hub-wire-event]')).toHaveCount(0)
    await expect(big).toHaveCount(0)

    // a poll that lists nothing new brings nothing in
    await page.clock.fastForward(60_000)
    await expect(page.locator(`${ROWS}.hw-fresh`)).toHaveCount(0)

    // under the pointer, a new spike waits and is counted (its own emotes: a minute two channels counted the same
    // emotes in is one row, so a copy of channel3's would join channel3's row)
    await page.getByRole('heading', { level: 2, name: 'Live wire' }).hover()
    // which row is first, and where it sits on the screen
    const firstRow = () => page.locator(SPIKES).first().evaluate((li: HTMLElement) => ({ id: li.dataset.wireId, top: li.getBoundingClientRect().top }))
    const before = await firstRow()
    reply.livePulseMoments.push({ ...bigMoment(reply), publicMomentId: 'public-wire-held', login: 'channel4', displayName: 'channel4', streamId: 's-wire-held', topEmotes: [] })
    await page.clock.fastForward(60_000)
    const held = page.locator(`${ROWS}[data-wire-id*="channel4"], ${ROWS}[data-wire-id*="wire-held"]`)
    const show = page.locator('[data-hub-wire-new]')
    await expect(show).toHaveText('1 new spike')
    // the button takes no room: the held rows stay where they are
    expect(await firstRow()).toEqual(before)
    await expect(held).toHaveCount(0)
    await show.click()
    await expect(held).toHaveCount(1)
    await expect(show).toHaveCount(0)
  })

  test('the line over the graph opens that bar’s card', async ({ page }) => {
    await page.clock.install()
    const reply = await openHub(page, 1440)
    await page.locator('#activity').scrollIntoViewIfNeeded()
    reply.livePulseMoments.push(bigMoment(reply))
    await page.clock.fastForward(60_000)
    await page.locator('[data-hub-wire-big]').click()
    await expect(page.locator(CARD)).toHaveAttribute('data-hub-bar-card', 'open')
  })

  test('with the emote strip on, the Top emotes row steps out: the strip ranks the emotes with pictures', async ({ page }) => {
    test.skip(!stripOn, 'needs VITE_PUBLIC_EMOTES_PAGE on too')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440)
    await expect(page.locator('[data-hub-emote-strip]')).toBeVisible()
    await expect(page.locator('.hv5-emr')).toHaveCount(0)
  })
})
