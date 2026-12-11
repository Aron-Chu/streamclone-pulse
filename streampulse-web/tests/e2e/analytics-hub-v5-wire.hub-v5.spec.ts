import { expect, test, type Page } from '@playwright/test'
import { installHubUxMock } from './helpers/hubUxMock'
import { switchOn } from './helpers/momentWatchMock'

// The Hub's live wire, in a build with VITE_PUBLIC_HUB_WIRE on: one list of moments and channels picking up beside
// the activity graph (under it below 1200 px), in place of Top moments today and Picking up now. A row the last
// reply did not list arrives: at 3× or more it opens and its emote drops onto the newest bar; at 6× or more a
// moment also shows the 8 s line over the plot. The mock's two moments carry measured comparisons; a later reply
// adds one at 6.5× its usual chat. Every name is the mock's.

const wireOn = switchOn('VITE_PUBLIC_HUB_WIRE')
const stripOn = wireOn && switchOn('VITE_PUBLIC_EMOTES_PAGE')

const WIRE = '#wire'
const ROWS = `${WIRE} .hw-row`
const CARD = '[data-hub-bar-card]'

type Reply = { activity: { points: Array<{ t: number }> }; livePulseMoments: Array<Record<string, unknown>> }

/** Opens the Hub on the mock, then serves its first reply again from here, so a test can add to it between polls. */
/** `folded` leaves the wire folded into its tab, as a first visit does from 1200 px; otherwise it was left open. */
async function openHub(page: Page, width: number, { folded = false } = {}) {
  if (!folded) await page.addInitScript(() => window.localStorage.setItem('sp.hub.wireOpen', '1'))
  await page.context().route(/^https:\/\/api\.streampulse\.stream\//, route => route.fulfill({ status: 404, json: {} }))
  // the mock's moments are 2 and 4 minutes in, which the list leaves out (TOP_START_MIN): serve them an hour in
  await installHubUxMock(page, { withComparisons: true, bucketEmoteDetail: true, momentOffsets: [3600, 3600] })
  await page.setViewportSize({ width, height: 900 })
  const first = page.waitForResponse(response => /\/v1\/public\/hub\?/.test(response.url()))
  await page.goto('/analytics')
  const reply = (await (await first).json()) as Reply
  await page.route(/\/v1\/public\/hub(\?.*)?$/, route => route.fulfill({ json: reply }))
  await page.reload()
  if (folded) await expect(page.locator(ROWS).first()).toBeAttached()
  else await expect(page.locator(ROWS).first()).toBeVisible()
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

  test('from 1200 px the graph takes the full width and the wire hangs on its side as a tab (call 49); under it below', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440, { folded: true })
    await expect(page.locator('#top-moments, #latest')).toHaveCount(0)
    const tab = page.locator('[data-hub-wire-tab]')
    await expect(tab).toBeVisible()
    await expect(tab).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator(WIRE)).toBeHidden()
    const full = (await page.locator('#activity').boundingBox())!
    const side = (await tab.boundingBox())!
    expect(side.x).toBeGreaterThanOrEqual(full.x + full.width - 1)
    expect(full.width).toBeGreaterThan(1440 - 48 - 44 - 12 - 2)

    // the tab opens it beside the graph, with focus on its Hide; Hide folds it back and the browser keeps that
    await tab.click()
    await expect(page.getByRole('heading', { level: 2, name: 'Live wire' })).toBeVisible()
    await expect(page.locator('[data-hub-wire-hide]')).toBeFocused()
    await expect(page.locator(`${WIRE} .hw-asof`)).toHaveText(/^as of /)
    await expect(page.locator(`${WIRE} .hw-row`)).not.toHaveText([/just now/])
    const graph = (await page.locator('#activity').boundingBox())!
    const wire = (await page.locator(WIRE).boundingBox())!
    expect(wire.x).toBeGreaterThanOrEqual(graph.x + graph.width - 1)
    expect(await page.evaluate(() => window.localStorage.getItem('sp.hub.wireOpen'))).toBe('1')
    await page.locator('[data-hub-wire-hide]').click()
    await expect(page.locator(WIRE)).toBeHidden()
    await expect(tab).toBeFocused()
    expect(await page.evaluate(() => window.localStorage.getItem('sp.hub.wireOpen'))).toBe('0')

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(tab).toBeHidden()
    await expect.poll(async () => {
      const g = (await page.locator('#activity').boundingBox())!
      const w = (await page.locator(WIRE).boundingBox())!
      return w.y >= g.y + g.height - 1
    }).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  })

  test('filters, marks the bar of the row pointed at, and a row opens that bar’s card', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440)
    const all = await page.locator(ROWS).count()
    await page.locator(`${WIRE} .hw-seg`).getByRole('button', { name: 'Moments' }).click()
    await expect(page.locator(`${ROWS}[data-type="pick"]`)).toHaveCount(0)
    await page.locator(`${WIRE} .hw-seg`).getByRole('button', { name: 'All' }).click()
    await expect(page.locator(ROWS)).toHaveCount(all)

    const row = page.locator(`${ROWS}[data-type="mom"] .hw-rowb`).first()
    await row.hover()
    await expect(page.locator('[data-hub-wire-bar]')).toBeVisible()
    await page.mouse.move(0, 0)
    await expect(page.locator('[data-hub-wire-bar]')).toHaveCount(0)

    await row.click()
    await expect(page.locator(CARD)).toHaveAttribute('data-hub-bar-card', 'open')
  })

  test('a later reply’s 6.5× moment arrives once, then settles; Pause holds and counts it', async ({ page }) => {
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
    await expect(page.locator('[data-hub-wire-big]')).toContainText('channel3')
    await expect(page.locator('[data-hub-wire-big]')).toContainText('6.5×')

    // eight seconds on, the row, the mark and the line have settled
    await page.clock.runFor(9_000)
    await expect(page.locator(`${ROWS}.hw-fresh`)).toHaveCount(0)
    await expect(page.locator('[data-hub-wire-event]')).toHaveCount(0)
    await expect(page.locator('[data-hub-wire-big]')).toHaveCount(0)

    // a poll that lists nothing new brings nothing in
    await page.clock.fastForward(60_000)
    await expect(page.locator(`${ROWS}.hw-fresh`)).toHaveCount(0)

    // paused, a new row waits and is counted (its own emotes: a minute two channels counted the same emotes in
    // is one row, so a copy of channel3's would join channel3's row)
    const pause = page.locator('[data-hub-wire-pause]')
    await pause.click()
    reply.livePulseMoments.push({ ...bigMoment(reply), publicMomentId: 'public-wire-held', login: 'channel4', displayName: 'channel4', streamId: 's-wire-held', topEmotes: [] })
    await page.clock.fastForward(60_000)
    await expect(pause).toHaveText('Resume · 1 new')
    await expect(page.locator(`${ROWS}[data-wire-id*="channel4"], ${ROWS}[data-wire-id*="wire-held"]`)).toHaveCount(0)
    await pause.click()
    await expect(pause).toHaveText('Pause')
  })

  test('with the emote strip on, the Top emotes row steps out: the strip ranks the emotes with pictures', async ({ page }) => {
    test.skip(!stripOn, 'needs VITE_PUBLIC_EMOTES_PAGE on too')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHub(page, 1440)
    await expect(page.locator('[data-hub-emote-strip]')).toBeVisible()
    await expect(page.locator('.hv5-emr')).toHaveCount(0)
  })
})
