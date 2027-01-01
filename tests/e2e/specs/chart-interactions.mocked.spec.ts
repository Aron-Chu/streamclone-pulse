import { test, expect } from '../helpers/testFixtures.ts'
import type { EvidenceCollectors } from '../helpers/evidence.ts'
import type { MockApiController } from '../helpers/mockApi.ts'
import type { TestInfo } from '@playwright/test'
import {
  assertExactlyOnePulseRoot,
  assertNoUncaughtErrors,
  PULSE_ROOT_ID,
  waitForPulseRoot,
} from '../helpers/assertions.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/** A local stand-in for the fixture's one emote picture, so its host is never asked. */
const EMOTE_PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

interface ChartProbe {
  svg: { x: number; y: number; width: number; height: number } | null
  lockedIndex: string | null
  previewIndex: string | null
  hoverIndex: string | null
  activeOffset: string | null
  viewportStart: string | null
  viewportEnd: string | null
  pageScrollY: number
}

async function probeChart(page: import('@playwright/test').Page): Promise<ChartProbe> {
  return page.evaluate(rootId => {
    const host = document.getElementById(rootId)
    const root = host?.shadowRoot
    if (!root) {
      return {
        svg: null,
        lockedIndex: null,
        previewIndex: null,
        hoverIndex: null,
        activeOffset: null,
        viewportStart: null,
        viewportEnd: null,
        pageScrollY: window.scrollY,
      }
    }
    const svg = root.querySelector('svg[data-testid="pulse-overview-chart"]')
    if (!svg) {
      return {
        svg: null,
        lockedIndex: null,
        previewIndex: null,
        hoverIndex: null,
        activeOffset: null,
        viewportStart: null,
        viewportEnd: null,
        pageScrollY: window.scrollY,
      }
    }
    const rect = svg.getBoundingClientRect()
    return {
      svg: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      lockedIndex: svg.getAttribute('data-chart-locked-index'),
      previewIndex: svg.getAttribute('data-chart-preview-index'),
      hoverIndex: svg.getAttribute('data-chart-hover-index'),
      activeOffset: svg.getAttribute('data-chart-active-offset'),
      viewportStart: svg.getAttribute('data-chart-viewport-start'),
      viewportEnd: svg.getAttribute('data-chart-viewport-end'),
      pageScrollY: window.scrollY,
    }
  }, PULSE_ROOT_ID)
}

function viewportSpan(probe: ChartProbe): number {
  return Number(probe.viewportEnd ?? 0) - Number(probe.viewportStart ?? 0)
}

function pulseChannelRequests(api: MockApiController) {
  return api.requests().filter(request =>
    /\/v1\/extension\/pulse\/channels\/[^/]+(?:\?|$)/.test(request.url()),
  )
}

function pulseRequestWindow(url: string): 'recent' | 'full' {
  return new URL(url).searchParams.get('window') === 'full' ? 'full' : 'recent'
}

async function attachChartNetworkEvidence(
  testInfo: TestInfo,
  api: MockApiController,
  evidence: EvidenceCollectors,
  observedUrls: string[],
): Promise<void> {
  const pulseRequests = pulseChannelRequests(api).map(request => ({
    method: request.method(),
    url: request.url(),
  }))
  await testInfo.attach('chart-network.json', {
    body: JSON.stringify({
      observedUrls,
      pulseRequests,
      pulseWindows: pulseRequests.map(request => pulseRequestWindow(request.url)),
      pageConsole: evidence.pageConsole,
      serviceWorkerConsole: evidence.serviceWorkerConsole,
      pageErrors: evidence.pageErrors,
      failedRequests: evidence.failedRequests,
    }, null, 2),
    contentType: 'application/json',
  })
}

test.describe('chart preview/lock interactions', () => {
  test('click locks a bucket, second click releases, Escape releases', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertExactlyOnePulseRoot(extension.page)

    // Wait for the chart to mount with data.
    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    // Press the middle of the graph where it is now. The panel settles about 3 px
    // sideways just after the chart mounts, and a pick scrolls it up until the
    // card clears the bottom bar, so measure once it stops or the press can land
    // on a neighbouring bucket or below the graph.
    const pressMiddle = async () => {
      let last = ''
      await expect
        .poll(
          async () => {
            const svg = (await probeChart(extension.page)).svg
            const place = svg ? `${svg.x},${svg.y}` : ''
            const settled = place !== '' && place === last
            last = place
            return settled
          },
          { timeout: 5_000, intervals: [150] },
        )
        .toBe(true)
      const box = (await probeChart(extension.page)).svg!
      await extension.page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
    }

    // Click → lock appears.
    await pressMiddle()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()
    const locked = await probeChart(extension.page)
    expect(locked.lockedIndex).toBeTruthy()
    expect(locked.activeOffset).toBeTruthy()

    // Second click on the same bucket releases the lock.
    await pressMiddle()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()

    // Click again to lock, then Escape releases it.
    await pressMiddle()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()
    await extension.page.keyboard.press('Escape')
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()

    expect((await probeChart(extension.page)).pageScrollY).toBe(0)
    assertNoUncaughtErrors(evidence)
  })

  test('clicking outside the chart clears the committed moment', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    const box = (await probeChart(extension.page)).svg!
    await extension.page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()

    // The coverage line is outside the chart boundary but remains a normal
    // clickable surface. Its pointerdown must release the pin.
    await extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-coverage-hint] .pulse-cov-t`).click()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()
    assertNoUncaughtErrors(evidence)
  })

  test('chart zoom performs on the first click after a moment is pinned', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    // Zoom buttons appear once the chart is zoomed: zoom from the keyboard first,
    // then pin a moment and check the very next button click still zooms.
    const scrubber = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
    await scrubber.focus()
    await scrubber.press('=')
    const zoomIn = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-zoom-in]`)
    await expect(zoomIn).toBeVisible()

    const box = (await probeChart(extension.page)).svg!
    await extension.page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()

    const pinnedBefore = await probeChart(extension.page)
    const spanBefore = viewportSpan(pinnedBefore)
    await expect(zoomIn).toBeVisible()
    await expect(zoomIn).toBeEnabled()
    await zoomIn.click()

    await expect
      .poll(async () => viewportSpan(await probeChart(extension.page)), { timeout: 5_000 })
      .toBeLessThan(spanBefore)
    await expect
      .poll(async () => (await probeChart(extension.page)).activeOffset, { timeout: 5_000 })
      .toBe(pinnedBefore.activeOffset)
    assertNoUncaughtErrors(evidence)
  })

  test('recap charts expose the same bounded rail and outside-click clearing', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'vod-ready', twitchKind: 'vod' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-viewport-controls]`),
    ).toBeVisible()
    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    await expect(chart).toBeVisible()
    await expect(chart.locator('path[data-chart-series="chat"][data-chart-path-state="overview"]')).toHaveCount(1)
    await expect(chart.locator('path[data-chart-series="chat"][data-chart-path-state="detail"]')).toHaveCount(1)
    const games = extension.page.locator(`#${PULSE_ROOT_ID} [data-games-played="true"]`)
    await expect(games).toBeVisible()
    expect((await games.boundingBox())?.y ?? Infinity).toBeLessThan((await chart.boundingBox())?.y ?? -Infinity)

    // The recap's summary sits above the chart; a raw click needs it in view.
    await chart.scrollIntoViewIfNeeded()
    const box = await chart.boundingBox()
    expect(box).not.toBeNull()
    await extension.page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5)
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()

    // Games Played is outside the chart interaction boundary and exercises the
    // real document-level clear path through the extension shadow root.
    // Its game chips are chart controls, so the press lands on its label.
    await games.locator('[data-games-played-label]').click()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-rail]`)).toBeVisible()
    assertNoUncaughtErrors(evidence)
  })

  test('clearing the chart also clears the coupled Most Reacted selection', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const mostReactedRow = extension.page.locator(`#${PULSE_ROOT_ID} :is(.pulse-moment-row-button, [data-recap-cover] .prb-li)`).first()
    await expect(mostReactedRow).toBeVisible()
    await mostReactedRow.click()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [aria-label^="Selected moment at"]`)).toHaveCount(1)
    await expect(mostReactedRow).toHaveAttribute('aria-pressed', 'true')

    await extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-coverage-hint] .pulse-cov-t`).click()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [aria-label^="Selected moment at"]`)).toHaveCount(0)
    await expect(mostReactedRow).toHaveAttribute('aria-pressed', 'false')
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()
    assertNoUncaughtErrors(evidence)
  })

  test('hover previews a bucket and Enter commits it as the lock', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()
    const box = (await probeChart(extension.page)).svg!
    const quarterX = box.x + box.width * 0.25
    const midY = box.y + box.height * 0.5

    // Hover previews without locking.
    await extension.page.mouse.move(quarterX, midY)
    await expect
      .poll(async () => (await probeChart(extension.page)).previewIndex, { timeout: 5_000 })
      .not.toBeNull()
    expect((await probeChart(extension.page)).lockedIndex).toBeNull()
    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-readout="true"][data-chart-readout-state="preview"]`),
    ).toContainText(/At \d/)

    // Keyboard events go to the focused element; hover alone never focuses
    // anything, so focus the scrubber explicitly before committing.
    await extension.page
      .locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
      .focus()
    await extension.page.keyboard.press('Enter')
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()
    const committed = await probeChart(extension.page)
    expect(committed.previewIndex).toBeNull()
    expect(committed.activeOffset).toBeTruthy()

    assertNoUncaughtErrors(evidence)
  })

  test('keyboard chart navigation clamps at visible samples and Escape clears it', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const scrubber = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
    await expect(scrubber).toBeVisible()
    await scrubber.focus()

    await scrubber.press('Home')
    await expect
      .poll(async () => (await probeChart(extension.page)).previewIndex, { timeout: 5_000 })
      .toBe('0')

    await scrubber.press('End')
    const pointCountAttribute = await extension.page
      .locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
      .getAttribute('data-chart-point-count')
    const pointCount = Number(pointCountAttribute ?? 0)
    await expect
      .poll(async () => (await probeChart(extension.page)).previewIndex, { timeout: 5_000 })
      .toBe(String(Math.max(0, pointCount - 1)))

    await scrubber.press('ArrowLeft')
    await expect
      .poll(async () => (await probeChart(extension.page)).previewIndex, { timeout: 5_000 })
      .toBe(String(Math.max(0, pointCount - 2)))

    await scrubber.press('Escape')
    await expect.poll(async () => (await probeChart(extension.page)).previewIndex, { timeout: 5_000 }).toBeNull()
    await expect(scrubber).toBeFocused()
    assertNoUncaughtErrors(evidence)
  })

  test('keyboard focus rings the plot and moment markers; a mouse click shows no ring', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    const scrubber = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
    const markers = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-moment-marker="true"]`)
    // The plot and the markers are controls, so the chart is a group: role="img"
    // would hide them from assistive tech.
    await expect(chart).toHaveAttribute('role', 'group')
    await extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-moment-toggle="true"]`).click()
    await expect(markers).toHaveCount(1)

    const ring = (target: typeof scrubber) => target.evaluate(element => {
      const style = getComputedStyle(element)
      return { focusVisible: element.matches(':focus-visible'), stroke: style.stroke, outlineStyle: style.outlineStyle }
    })

    // Mouse: clicking the plot (away from the marker) leaves no focus on it, so the next key lights no ring.
    await scrubber.click({ position: { x: 12, y: 12 } })
    await expect(scrubber).not.toBeFocused()
    expect(await ring(scrubber)).toMatchObject({ focusVisible: false, stroke: 'none' })

    // Keyboard: from the plot, Tab on to the moment marker, then Shift+Tab back to the plot.
    await scrubber.focus()
    await extension.page.keyboard.press('Tab')
    await expect(markers.first()).toBeFocused()
    expect(await ring(markers.first())).toMatchObject({ focusVisible: true, outlineStyle: 'solid' })
    await extension.page.keyboard.press('Shift+Tab')
    await expect(scrubber).toBeFocused()
    const plotRing = await ring(scrubber)
    expect(plotRing.focusVisible).toBe(true)
    expect(plotRing.stroke).not.toBe('none')
    assertNoUncaughtErrors(evidence)
  })

  test('a locked moment keeps its exact offset while keyboard zoom changes the viewport', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()
    const box = (await probeChart(extension.page)).svg!
    const midX = box.x + box.width * 0.5
    const midY = box.y + box.height * 0.5

    await extension.page.mouse.click(midX, midY)
    await expect
      .poll(async () => (await probeChart(extension.page)).activeOffset, { timeout: 5_000 })
      .not.toBeNull()
    const locked = await probeChart(extension.page)
    expect(locked.lockedIndex).not.toBeNull()
    expect(locked.activeOffset).not.toBeNull()

    await extension.page
      .locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
      .focus()
    const spanBefore = viewportSpan(locked)
    await extension.page.keyboard.press('=')
    await expect
      .poll(async () => viewportSpan(await probeChart(extension.page)), { timeout: 5_000 })
      .toBeLessThan(spanBefore)

    const zoomed = await probeChart(extension.page)
    expect(zoomed.activeOffset).toBe(locked.activeOffset)
    expect(zoomed.lockedIndex).not.toBeNull()
    assertNoUncaughtErrors(evidence)
  })

  test('wheel over the chart zooms without scrolling the page', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    await extension.page.evaluate(() => {
      document.documentElement.style.minHeight = '2400px'
      document.body.style.minHeight = '2400px'
      window.scrollTo(0, 80)
    })
    await expect
      .poll(async () => (await probeChart(extension.page)).pageScrollY, { timeout: 5_000 })
      .toBeGreaterThan(0)

    await extension.page.evaluate(rootId => {
      const svg = document.getElementById(rootId)?.shadowRoot?.querySelector('svg[data-testid="pulse-overview-chart"]')
      svg?.scrollIntoView({ block: 'center', inline: 'nearest' })
    }, PULSE_ROOT_ID)
    // Scroll events fire at the next rendering step, where the docked panel follows the page
    // in the same painted frame. Read the chart's box after that frame, as a viewer sees it.
    await extension.page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))

    const before = await probeChart(extension.page)
    expect(before.svg!.y + before.svg!.height).toBeGreaterThan(0)
    expect(before.svg!.y).toBeLessThan(900)
    const box = before.svg!
    const midX = box.x + box.width * 0.6
    const midY = box.y + box.height * 0.5

    const spanOf = async (): Promise<number> =>
      (await extension.page.evaluate(rootId => {
        const root = document.getElementById(rootId)?.shadowRoot
        const svg = root?.querySelector('svg[data-testid="pulse-overview-chart"]')
        if (!svg) return null
        const start = Number(svg.getAttribute('data-chart-viewport-start') ?? '0')
        const end = Number(svg.getAttribute('data-chart-viewport-end') ?? '0')
        return end - start
      }, PULSE_ROOT_ID)) ?? 0
    const spanBefore = await spanOf()

    await extension.page.mouse.move(midX, midY)
    await extension.page.mouse.wheel(0, -240)
    await extension.page.waitForTimeout(300)

    const after = await probeChart(extension.page)
    // The wheel gesture never scrolls the underlying Twitch page…
    expect(after.pageScrollY).toBe(before.pageScrollY)
    // …and the native non-passive handler collapsed the plotted viewport (zoom).
    expect(await spanOf()).toBeLessThan(spanBefore)

    assertNoUncaughtErrors(evidence)
  })

  // 2 Dec (Aron: the zoom bar waited for the wheel to stop): the zoom row follows a wheel tick
  // at once, while the chart is still easing toward that view; when it lands the two agree.
  test('the zoom row follows a wheel tick before the chart lands', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    const seen = await extension.page.evaluate(async rootId => {
      const root = document.getElementById(rootId)!.shadowRoot!
      const svg = root.querySelector('svg[data-testid="pulse-overview-chart"]')!
      const read = () => ({
        label: root.querySelector('[data-chart-visible-range="true"]')?.textContent ?? null,
        drawn: `${svg.getAttribute('data-chart-viewport-start')}-${svg.getAttribute('data-chart-viewport-end')}`,
      })
      const markers = root.querySelector('[data-chart-moment-markers]') != null
      const before = read()
      const box = svg.getBoundingClientRect()
      svg.dispatchEvent(new WheelEvent('wheel', {
        deltaY: -240,
        clientX: box.left + box.width * 0.6,
        clientY: box.top + box.height / 2,
        bubbles: true,
        cancelable: true,
        composed: true,
      }))
      await new Promise(resolve => requestAnimationFrame(() => resolve(null)))
      const tick = read()
      await new Promise(resolve => setTimeout(resolve, 450))
      return { markers, before, tick, landed: read() }
    }, PULSE_ROOT_ID)

    // Moment markers redraw each frame instead (their faces never stretch); this scenario has none.
    expect(seen.markers).toBe(false)
    // One frame in: the chart has not redrawn, but the row already says where it is headed…
    expect(seen.tick.drawn).toBe(seen.before.drawn)
    expect(seen.tick.label).toMatch(/^Viewing /)
    expect(seen.tick.label).not.toBe(seen.before.label)
    // …and once the zoom lands, the chart has moved and the row still agrees with it.
    expect(seen.landed.drawn).not.toBe(seen.before.drawn)
    expect(seen.landed.label).toBe(seen.tick.label)
    assertNoUncaughtErrors(evidence)
  })

  test('dragging the zoom thumb pans the visible range without changing its span', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const scrubber = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
    await expect(scrubber).toBeVisible()
    await scrubber.focus()
    await scrubber.press('=')

    const before = await probeChart(extension.page)
    const thumb = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-rail-thumb]`)
    await expect(thumb).toBeVisible()
    await thumb.scrollIntoViewIfNeeded()
    // A nonempty box can still be clipped during the first 200 ms. Confirm
    // the intended target is under the pointer before testing the real drag.
    const thumbBox = await thumb.boundingBox()
    expect(thumbBox).not.toBeNull()
    expect(await thumb.evaluate(el => {
      const r = el.getBoundingClientRect()
      const root = el.getRootNode() as ShadowRoot
      return el.contains(root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })).toBe(true)

    await extension.page.mouse.move(thumbBox!.x + thumbBox!.width / 2, thumbBox!.y + thumbBox!.height / 2)
    await extension.page.mouse.down()
    await extension.page.mouse.move(
      thumbBox!.x + thumbBox!.width / 2 + 42,
      thumbBox!.y + thumbBox!.height / 2,
      { steps: 4 },
    )
    await extension.page.mouse.up()

    await expect
      .poll(async () => (await probeChart(extension.page)).viewportStart, { timeout: 5_000 })
      .not.toBe(before.viewportStart)
    const after = await probeChart(extension.page)
    expect(viewportSpan(after)).toBeCloseTo(viewportSpan(before), 0)
    assertNoUncaughtErrors(evidence)
  })

  test('selected overlays have no automatic marker rail and zoom controls appear after zooming', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-emote-picker', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertExactlyOnePulseRoot(extension.page)

    await expect
      .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
      .not.toBeNull()

    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-emote-marker]`),
    ).toHaveCount(0)
    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-emote-marker-rail]`),
    ).toHaveCount(0)

    const scrubber = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
    await scrubber.focus()
    await expect(scrubber).toBeFocused()
    expect(await scrubber.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('none')
    await scrubber.press('=')
    await expect(
      extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-viewport-controls]`),
    ).toBeVisible()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-zoom-in]`)).toBeVisible()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-zoom-out]`)).toBeVisible()
    await expect(extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-zoom-reset]`)).toBeVisible()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()

    assertNoUncaughtErrors(evidence)
  })

  test('hiding moment markers preserves selection until explicitly cleared', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const toggle = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-moment-toggle="true"]`)
    const markers = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-moment-marker="true"]`)
    await expect(toggle).toBeVisible()
    await expect(toggle).toBeEnabled()
    await expect(markers).toHaveCount(0)

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(markers).toHaveCount(1)
    await expect(markers.first()).toHaveAttribute('data-chart-moment-marker-offset', '3600')
    expect(await markers.first().getAttribute('data-chart-moment-precision')).toBeNull()

    await markers.first().click()
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(markers).toHaveCount(0)
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .not.toBeNull()
    await extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`).focus()
    await extension.page.keyboard.press('Escape')
    await expect
      .poll(async () => (await probeChart(extension.page)).lockedIndex, { timeout: 5_000 })
      .toBeNull()
    assertNoUncaughtErrors(evidence)
  })

  test('keeps the range above the plot, Games Played between them, and opens settings from the bottom bar', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const games = extension.page.locator(`#${PULSE_ROOT_ID} [data-games-played="true"]`)
    const range = extension.page.locator(`#${PULSE_ROOT_ID} [data-chart-range-controls]`)
    const chart = extension.page.locator(`#${PULSE_ROOT_ID} svg[data-testid="pulse-overview-chart"]`)
    await expect(range).toBeVisible()
    await expect(games).toBeVisible()
    await expect(chart).toBeVisible()
    const rangeBox = await range.boundingBox()
    const gamesBox = await games.boundingBox()
    const chartBox = await chart.boundingBox()
    // The games sit between the range row and the chart's key, where they were before
    // (Aron, 1 Dec): a Games played line over one row of box-art tiles (C3).
    expect(rangeBox?.y ?? Infinity).toBeLessThan(gamesBox?.y ?? -Infinity)
    expect(gamesBox?.y ?? Infinity).toBeLessThan(chartBox?.y ?? -Infinity)
    expect(gamesBox?.height ?? Infinity).toBeLessThanOrEqual(100)

    const settings = extension.page.locator(`#${PULSE_ROOT_ID} [data-pulse-settings-entry="bottom-bar"]`)
    await expect(settings).toBeVisible()
    await expect(settings).toHaveAttribute('aria-label', 'Open settings')
    // The gear in the pinned bottom bar: a 36 px square, like its Discord and Hub neighbours.
    expect((await settings.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36)
    await settings.focus()
    await settings.press('Enter')
    await expect(extension.page.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()
    await expect(extension.page.getByRole('combobox', { name: 'Default chart range' })).toHaveCount(0)
    assertNoUncaughtErrors(evidence)
  })

  test('chart interactions keep recurring channel polls recent and use no forbidden origins', async ({
    extension,
    prepare,
    api,
    evidence,
  }, testInfo) => {
    const observedUrls: string[] = []
    const onRequest = (request: import('@playwright/test').Request) => {
      observedUrls.push(`${request.method()} ${request.url()}`)
    }
    extension.context.on('request', onRequest)
    await extension.context.route('https://static-cdn.jtvnw.net/emoticons/v2/25/**', route => route.fulfill({ contentType: 'image/png', body: EMOTE_PICTURE }))

    try {
      await prepare({ scenario: 'live-ready', twitchKind: 'live' })
      // The fixture uses remote emote URLs. Fulfil those images locally so a
      // DNS failure cannot hide a console error from the chart interaction.
      await extension.context.route('https://static-cdn.jtvnw.net/emoticons/**', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" />',
      }))
      await openTwitchChannel(extension.page)
      await waitForPulseRoot(extension.page)

      await expect
        .poll(() => pulseChannelRequests(api).length, { timeout: 20_000 })
        .toBeGreaterThan(0)
      const requestCountBeforeInteraction = api.pulseChannelRequestCount()
      await expect
        .poll(async () => (await probeChart(extension.page)).svg, { timeout: 20_000 })
        .not.toBeNull()
      const box = (await probeChart(extension.page)).svg!
      await extension.page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5)
      await extension.page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.5)
      await extension.page
        .locator(`#${PULSE_ROOT_ID} [data-chart-scrubber="true"]`)
        .focus()
      await extension.page.keyboard.press('Escape')
      await extension.page.waitForTimeout(300)

      expect(api.pulseChannelRequestCount()).toBe(requestCountBeforeInteraction)
      const channelWindows = pulseChannelRequests(api).map(request => pulseRequestWindow(request.url()))
      expect(channelWindows).not.toContain('full')
      expect(channelWindows).toContain('recent')
      expect(evidence.pageConsole.filter(line => /\[error\]/i.test(line))).toEqual([])
      expect([...observedUrls, ...pulseChannelRequests(api).map(request => request.url())]
        .filter(url => /:8090/.test(url))).toEqual([])
      assertNoUncaughtErrors(evidence)
    } finally {
      extension.context.off('request', onRequest)
      await attachChartNetworkEvidence(testInfo, api, evidence, observedUrls)
    }
  })
})
