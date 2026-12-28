import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import {
  assertExactlyOnePulseRoot,
  assertGameDividersSpanPlot,
  assertNoPulseVodDiscoverWarnings,
  assertNoUncaughtErrors,
  assertPulseShadowContains,
  pulseShadowText,
  selectChartRangeOption,
  waitForPulseRoot,
} from '../helpers/assertions.ts'
import { readExtensionStorage } from '../helpers/extensionContext.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

/** UX-1 / LIFE-1: a failed load ends in the outage card with Try now, never an endless loader. */
async function assertOutageCardWithRetry(page: Page): Promise<void> {
  await expect.poll(() => pulseShadowText(page)).toContain('StreamPulse isn’t answering')
  const text = await pulseShadowText(page)
  expect(text).not.toContain('Loading Pulse')
  // Hosted viewers get viewer copy: no stack question, no API URL, no raw code.
  expect(text).not.toMatch(/stack running|api\.streampulse\.stream|internal_fixture_error|extension_api_/)
  await expect(page.getByRole('button', { name: 'Try now', exact: true }).first()).toBeVisible()
}

/** UX-2: a VOD the backend answered is a replay status, not an outage. */
async function assertReplayStatusWithoutOutage(page: Page, statusCopy: string): Promise<void> {
  await assertPulseShadowContains(page, new RegExp(statusCopy))
  const text = await pulseShadowText(page)
  expect(text).not.toContain('StreamPulse isn’t answering')
  expect(text).not.toContain('stack running')
  expect(text).not.toContain('Loading Pulse')
  const headerPill = page.locator('#streamclone-pulse-root header.pulse-personal-banner :is(h2, .pulse-brand-link) + span[aria-label]')
  await expect(headerPill).toBeVisible()
  await expect(headerPill).not.toHaveAttribute('aria-label', 'Unavailable')
  await expect(headerPill).not.toHaveAttribute('aria-label', 'Loading')
}

function parseClock(value: string): number {
  const parts = value.split(':').map(Number)
  if (parts.some(part => !Number.isFinite(part))) return 0
  if (parts.length === 3) return parts[0] * 3_600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return parts[0] ?? 0
}

function readRailWindow(value: string | null): { start: number; end: number } | null {
  const match = value?.match(/Viewing minutes\s+([0-9:]+)\s*[–-]\s*([0-9:]+)\s+of/)
  if (!match) return null
  return { start: parseClock(match[1]), end: parseClock(match[2]) }
}

test.describe('extension mocked states', () => {
  test('live ready shows Pulse overlay with tracked live content', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertExactlyOnePulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Pulse|Chat tracked|Just Chatting|fixturechan/i)
    assertNoUncaughtErrors(evidence)
    assertNoPulseVodDiscoverWarnings(evidence)
  })

  test('switching to Chat restores Twitch input and hands focus to it', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: { sidebarTab: 'pulse', defaultChartWindowMigratedToRecentV2: true },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const chatTab = extension.page.getByRole('tab', { name: 'Chat', exact: true })
    const pulseTab = extension.page.getByRole('tab', { name: 'Pulse', exact: true })
    const composer = extension.page.locator('[data-a-target="chat-input"] textarea')
    await expect(chatTab).toBeVisible()
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await chatTab.click()
      await expect(composer).toBeFocused({ timeout: 5_000 })
      await expect(pulseTab).toHaveAttribute('aria-selected', 'false')

      await pulseTab.click()
      await expect(pulseTab).toHaveAttribute('aria-selected', 'true')
      await expect(composer).not.toBeFocused()
      // Switching the body must not discard the activation's Full source or
      // leave the user looking at a blank/recent fallback chart.
      await assertPulseShadowContains(extension.page, /Full stream|Available coverage|Range/i)
    }
    assertNoUncaughtErrors(evidence)
  })

  test('a channel Pulse does not chart opens on Chat without saving it, and Pulse says why', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { sidebarTab: 'pulse' } })
    const fixture = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-live-ready.json', import.meta.url), 'utf8'))
    await extension.context.route(
      'https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*',
      async route => {
        if (new URL(route.request().url()).pathname.endsWith('/fixturechan')) {
          await route.fulfill({ json: { ...fixture, rosterEligible: false } })
        } else {
          await route.fallback()
        }
      },
    )
    await openTwitchChannel(extension.page)

    const chatTab = extension.page.getByRole('tab', { name: 'Chat', exact: true })
    const pulseTab = extension.page.getByRole('tab', { name: 'Pulse', exact: true })
    const panel = extension.page.locator('#streamclone-pulse-root')
    const savedTab = async () => (await readExtensionStorage(extension.serviceWorker, ['sidebarTab'])).sidebarTab
    // The saved tab is Pulse, so only the off-list answer can put Chat on screen.
    await expect(chatTab).toHaveAttribute('aria-selected', 'true')
    await expect(panel).toBeHidden()
    expect(await savedTab()).toBe('pulse')

    // Pulse still opens on a click, to one card that says why, with the way back.
    await pulseTab.click()
    await expect(pulseTab).toHaveAttribute('aria-selected', 'true')
    await assertPulseShadowContains(extension.page, /Not charted\s*StreamPulse only charts Twitch’s busiest channels\./)
    await extension.page.getByRole('button', { name: 'Back to chat', exact: true }).click()
    await expect(chatTab).toHaveAttribute('aria-selected', 'true')
    await expect(panel).toBeHidden()
    expect(await savedTab()).toBe('pulse')
    assertNoUncaughtErrors(evidence)
  })

  test('live ready game dividers span viewers through emote lane', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /League of Legends|Just Chatting/i)
    await assertGameDividersSpanPlot(extension.page)
    assertNoUncaughtErrors(evidence)
  })

  test('live ready chart range change stays free of storage/SVG console noise', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        defaultChartWindow: 'full',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Range|Full|30|Games played|Pulse/i)

    await selectChartRangeOption(extension.page, '30 min')

    // Give hydration + resize a beat, then assert no storage/context/SVG noise.
    await extension.page.waitForTimeout(750)
    assertNoUncaughtErrors(evidence)
  })

  test('chart range can move through every preset and return from one hour to full stream', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        defaultChartWindow: 'full',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const expectedRanges = [
      ['15 min', 900],
      ['30 min', 1800],
      ['1 hour', 3600],
      ['2 hours', 7200],
      ['4 hours', 14400],
      ['Full stream', null],
      ['1 hour', 3600],
      ['Full stream', null],
    ] as const
    const trigger = extension.page.getByRole('combobox', { name: 'Chart time range' })
    const viewport = extension.page.locator('[data-chart-viewport-controls="true"]')
    const chart = extension.page.locator('svg[data-testid="pulse-overview-chart"]')
    // The chart's own drawn window, which the rail used to echo.
    const chartWindow = async () => ({
      start: Number(await chart.getAttribute('data-chart-viewport-start')),
      end: Number(await chart.getAttribute('data-chart-viewport-end')),
    })

    for (const [label, expectedDuration] of expectedRanges) {
      await selectChartRangeOption(extension.page, label)
      await expect(trigger).toContainText(label)
      const span = expectedDuration == null ? 3660 : Math.min(expectedDuration, 3660)
      await expect.poll(async () => {
        const window = await chartWindow()
        return window.end - window.start
      }).toBe(span)
      // O1 has no resting rail: it shows only for part of the stream, and then echoes the chart.
      if (span >= 3660) {
        await expect(viewport).toHaveCount(0)
      } else {
        await expect(viewport).toBeVisible()
        const window = readRailWindow(await viewport.locator('[data-chart-rail]').getAttribute('aria-valuetext'))
        expect(window ? window.end - window.start : 0).toBe(span)
      }
    }

    const readStart = async () => (await chartWindow()).start
    const fullStart = await readStart()
    await selectChartRangeOption(extension.page, '1 hour')
    // The selected label commits before the viewport preset effect. Observe the
    // rail geometry, as above, rather than reading the preceding render once.
    await expect.poll(readStart).toBeGreaterThan(fullStart)
    await selectChartRangeOption(extension.page, 'Full stream')
    await expect.poll(readStart).toBe(fullStart)
  })

  test('chart range supports keyboard selection and restores trigger focus', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        defaultChartWindow: 'full',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const trigger = extension.page.getByRole('combobox', { name: 'Chart time range' })
    await expect(trigger).toBeVisible()
    await trigger.focus()
    await trigger.press('ArrowDown')
    const fullStreamOption = extension.page.getByRole('option', { name: 'Full stream', exact: true })
    await expect(fullStreamOption).toBeVisible()
    const firstListbox = await extension.page.getByRole('listbox').boundingBox()
    const firstViewport = extension.page.viewportSize()
    expect(firstListbox).not.toBeNull()
    expect(firstListbox!.x).toBeGreaterThanOrEqual(0)
    expect(firstListbox!.y).toBeGreaterThanOrEqual(0)
    expect(firstListbox!.x + firstListbox!.width).toBeLessThanOrEqual(firstViewport!.width)
    expect(firstListbox!.y + firstListbox!.height).toBeLessThanOrEqual(firstViewport!.height)
    await trigger.press('Home')
    await trigger.press('ArrowDown')
    await trigger.press('Enter')

    await expect(trigger).toContainText('30 min')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()

    await extension.page.locator('#streamclone-pulse-root .pulse-shell').evaluate(element => {
      element.scrollTop = element.scrollHeight
    })
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    const scrolledListbox = await extension.page.getByRole('listbox').boundingBox()
    const scrolledViewport = extension.page.viewportSize()
    expect(scrolledListbox).not.toBeNull()
    expect(scrolledListbox!.x).toBeGreaterThanOrEqual(0)
    expect(scrolledListbox!.y).toBeGreaterThanOrEqual(0)
    expect(scrolledListbox!.x + scrolledListbox!.width).toBeLessThanOrEqual(scrolledViewport!.width)
    expect(scrolledListbox!.y + scrolledListbox!.height).toBeLessThanOrEqual(scrolledViewport!.height)
    await trigger.press('Escape')
  })

  test('chart range closes when keyboard focus leaves the control', async ({
    extension,
    prepare,
  }) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const trigger = extension.page.getByRole('combobox', { name: 'Chart time range' })
    await trigger.focus()
    await trigger.press('ArrowDown')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await trigger.press('Tab')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).not.toBeFocused()
  })

  test('overlay settings keep session state inline and hand off to the secure page', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'sidebar',
        overlayMode: 'expanded',
        sidebarTab: 'pulse',
        defaultChartWindow: 'full',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await extension.page.getByRole('button', { name: 'Open settings' }).click()
    // Everyday controls stay in Twitch, in the Settings window; complete history
    // and administrative controls live on the StreamPulse page.
    const settings = extension.page.locator('[data-overlay-settings-panel="true"]')
    await expect(settings).toBeVisible()
    await expect(settings.locator('[data-api-status]')).toBeVisible()
    // Backend sampler health lives on the StreamPulse page, not in the window.
    await expect(settings.locator('[data-sampler-status]')).toHaveCount(0)
    await expect(settings.getByText('Remember recently opened channels')).toHaveCount(0)
    await expect(settings.locator('[data-settings-section]')).toHaveCount(0)
    await expect(settings.locator('input[type="password"]')).toHaveCount(0)

    // Accent, placement and the dock switch are on Panel, where the window opens.
    const volt = settings.getByRole('radio', { name: 'Volt', exact: true })
    await expect(volt).toHaveAttribute('aria-checked', 'false')
    await volt.click()
    await expect(volt).toHaveAttribute('aria-checked', 'true')
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, ['themePreference'])
      return stored.themePreference
    }).toBe('volt')
    await expect.poll(() => extension.page.evaluate(() => document.documentElement.getAttribute('data-pulse-accent'))).toBe('volt')

    const dock = settings.getByRole('checkbox', { name: /Keep Pulse visible when chat closes/ })
    await dock.click()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, ['chatClosedPulseDockEnabled'])
      return stored.chatClosedPulseDockEnabled
    }).toBe(true)

    await settings.getByRole('radio', { name: 'Floating right', exact: true }).click()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, ['overlayPlacement'])
      return stored.overlayPlacement
    }).toBe('right')

    // Controls in every section persist immediately.
    await settings.getByRole('tab', { name: 'While you watch' }).click()
    const autoUpdate = settings.getByRole('checkbox', { name: /Refresh live data automatically|Auto-update/ })
    await autoUpdate.click()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, ['autoUpdateEnabled'])
      return stored.autoUpdateEnabled
    }).toBe(false)

    // Updates & help shows only the current release; All release notes opens the StreamPulse page.
    await settings.getByRole('tab', { name: 'Updates & help' }).click()
    await expect(settings.locator('[data-sw-row="whatsNew"]')).toHaveCount(1)
    const settingsHost = extension.context.waitForEvent('page')
    await settings.getByRole('button', { name: /All release notes/ }).click()
    const hostPage = await settingsHost
    await hostPage.waitForLoadState('domcontentloaded')
    await expect(hostPage).toHaveURL(new RegExp(`/options/index\\.html#updates$`))
    // The page is the Settings window, open on Updates & help, where every release note works in place.
    const hostTabs = hostPage.getByRole('tablist', { name: 'Settings sections' })
    const hostSection = (name: string) => hostPage.getByRole('tabpanel', { name, exact: true })
    await expect(hostPage.locator('.pulse-sw[data-sw-surface="page"]')).toBeVisible()
    await expect(hostSection('Updates & help')).toBeVisible()
    await expect(hostPage.getByRole('tabpanel')).toHaveCount(1)
    await expect(hostPage.getByRole('heading', { level: 1, name: 'StreamPulse settings', exact: true })).toBeVisible()
    await expect(hostPage.getByRole('navigation', { name: 'Settings sections' })).toBeVisible()
    await expect(hostTabs.locator('[aria-selected="true"]')).toHaveCount(1)
    await expect(hostTabs.getByRole('tab', { name: 'Updates & help', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(hostPage.locator('.pulse-changelog-release')).toHaveCount(11)
    await expect(hostPage.locator('.pulse-changelog-release .pulse-changelog-version')).toHaveText(['v0.3.4', 'v0.3.3', 'v0.3.2', 'v0.3.1', 'v0.3.0', 'v0.2.8', 'v0.2.7', 'v0.2.6', 'v0.2.1', 'v0.1.1', 'v0.1.0'])
    // The installed version shows once, on the version card: none in the bar, none in What's new.
    await expect(hostPage.locator('[data-sw-row="version"]')).toHaveCount(1)
    await expect(hostPage.locator('[data-sw-row="version"] strong')).toHaveText(/^StreamPulse \d/)
    await expect(hostPage.locator('.pulse-sw-bar')).not.toContainText(/\d+\.\d+\.\d+/)
    await expect(hostPage.locator('[data-sw-row="whatsNew"] .pulse-changelog-version')).toHaveCount(0)

    // The complete page owns the superset, and shared storage changes are reflected
    // by the Settings window already open on Twitch without reloading either surface.
    await hostTabs.getByRole('tab', { name: 'While you watch', exact: true }).click()
    await expect(hostPage.getByText('Refresh live data automatically', { exact: true })).toBeVisible()
    await hostTabs.getByRole('tab', { name: 'Panel', exact: true }).click()
    await expect(hostPage).toHaveURL(new RegExp(`/options/index\\.html#pulse$`))
    await expect(hostSection('Panel')).toBeVisible()
    // Chart range is a live chart control, not a persisted full-settings
    // preference. Keep the secure settings hand-off focused on settings-owned
    // controls so this test does not regress when chart state changes.
    await expect(hostPage.getByText('Default chart range', { exact: true })).toHaveCount(0)
    await expect(hostPage.getByRole('radiogroup', { name: 'Accent', exact: true })).toBeVisible()
    await expect(hostPage.getByRole('radiogroup', { name: 'Placement', exact: true })).toBeVisible()
    await expect(hostPage.getByText('Keep Pulse visible when chat closes', { exact: true })).toBeVisible()
    await hostPage.getByRole('radio', { name: /Azure/ }).click()
    // The window shows one section at a time: back on Panel, it has the new accent.
    await extension.page.bringToFront()
    await settings.getByRole('tab', { name: 'Panel' }).click()
    await expect(settings.getByRole('radio', { name: 'Azure', exact: true })).toHaveAttribute('aria-checked', 'true')
    await hostPage.bringToFront()

    await hostTabs.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
    await expect(hostPage).toHaveURL(new RegExp(`/options/index\\.html#privacy$`))
    await expect(hostPage.getByText(/Cache recently viewed channel data|Remember recently opened channels/)).toBeVisible()
    await expect(hostPage.locator('input[type="password"]')).toHaveCount(0)
    await hostPage.close()
  })

  test('most reacted sort accepts pointer selection', async ({ extension, prepare }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'sidebar',
        overlayMode: 'expanded',
        sidebarTab: 'pulse',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const trigger = extension.page.getByRole('combobox', { name: 'Sort top moments' })
    await trigger.scrollIntoViewIfNeeded()
    await expect(trigger).toBeVisible()
    await trigger.click()
    await extension.page.getByRole('option', { name: 'Chat activity', exact: true }).click()

    // The closed trigger shows the short word, so the title line stays one line.
    await expect(trigger).toContainText('Chat')
    await expect(trigger).not.toContainText('Strongest')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  test('mini hide keeps placement and exposes a reopenable pill', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'right',
        overlayMode: 'mini',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await expect(extension.page.locator('#streamclone-pulse-root')).toHaveAttribute('data-streampulse-styles', 'loaded')

    const miniDock = extension.page.getByRole('region', { name: 'StreamPulse mini dock' })
    await expect(miniDock).toBeVisible()
    await expect(miniDock.getByRole('button', { name: 'Expand Pulse panel' })).toBeVisible()
    // One card: no settings gear and no second expand icon.
    await expect(miniDock.getByRole('button', { name: 'Open settings' })).toHaveCount(0)
    await expect(miniDock.getByRole('button', { name: 'Expand panel' })).toHaveCount(0)
    await miniDock.getByRole('button', { name: 'Hide overlay' }).click()

    const openPill = extension.page.getByRole('button', { name: 'Open Pulse panel' })
    await expect(openPill).toBeVisible()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, [
        'overlayPlacement',
        'overlayMode',
      ])
      return `${stored.overlayPlacement}:${stored.overlayMode}`
    }).toBe('right:collapsed')

    await openPill.click()
    await expect(extension.page.getByRole('combobox', { name: 'Chart time range' })).toBeVisible()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, [
        'overlayPlacement',
        'overlayMode',
      ])
      return `${stored.overlayPlacement}:${stored.overlayMode}`
    }).toBe('right:expanded')
  })

  test('mini dock reaches settings through the open panel and returns to Pulse', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'right',
        overlayMode: 'mini',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    const miniDock = extension.page.getByRole('region', { name: 'StreamPulse mini dock' })
    // The card opens Pulse; Settings is the open panel's Settings bar.
    await miniDock.getByRole('button', { name: 'Expand Pulse panel' }).click()
    await extension.page.getByRole('button', { name: 'Open settings', exact: true }).click()
    const settings = extension.page.locator('[data-overlay-settings-panel="true"]')
    await expect(settings).toBeVisible()
    // The window opens over Twitch, on Panel; the panel stays as it was behind it.
    // An animation the page cancels (its element was drawn again) is over too.
    await settings.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).map(animation => animation.finished)))
    const settingsShell = extension.page.locator('#streamclone-pulse-root section[aria-label="StreamPulse overlay"]')
    await expect(settingsShell).toBeAttached()
    // No Supporter ad, and so no scripted motion to mask.
    await expect(settings.locator('.pulse-supporter-stage, img')).toHaveCount(0)
    await expect(settings).toHaveScreenshot('overlay-settings-panel.png', {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.04,
    })
    await extension.page.keyboard.press('Escape')
    await expect(settings).toBeHidden()
    await expect(extension.page.getByRole('combobox', { name: 'Chart time range' })).toBeVisible()
  })

  // UX-3: inline 100% sizes used to stretch the fixed floating shell to the
  // whole viewport, so Hide drew a page-sized ellipse that took player clicks.
  for (const placement of ['right', 'bottom'] as const) {
    test(`${placement} dock Mini bar and Hide pill stay small and leave the page clickable`, async ({
      extension,
      prepare,
    }) => {
      await prepare({
        scenario: 'live-ready',
        twitchKind: 'live',
        storage: {
          overlayPlacement: placement,
          overlayMode: 'mini',
          defaultChartWindowMigratedToRecentV2: true,
        },
      })
      await openTwitchChannel(extension.page)
      await waitForPulseRoot(extension.page)
      await expect(extension.page.locator('#streamclone-pulse-root')).toHaveAttribute('data-streampulse-styles', 'loaded')
      const viewport = extension.page.viewportSize()!

      const miniShell = extension.page.locator('#streamclone-pulse-root section[aria-label="StreamPulse mini overlay"]')
      await expect(miniShell).toBeVisible()
      const mini = (await miniShell.boundingBox())!
      expect(mini.height).toBeLessThanOrEqual(80)
      expect(mini.width).toBeLessThanOrEqual(870)
      // Right: one card that fits Twitch's 340 px chat column. Bottom: hugs its content.
      expect(mini.width).toBeLessThanOrEqual(placement === 'right' ? 324 : 440)
      expect(mini.x).toBeGreaterThanOrEqual(0)
      expect(mini.x + mini.width).toBeLessThanOrEqual(viewport.width)
      expect(mini.y + mini.height).toBeLessThanOrEqual(viewport.height)
      const miniDock = extension.page.getByRole('region', { name: 'StreamPulse mini dock' })
      await expect(miniDock.getByRole('button', { name: 'Open settings' })).toHaveCount(0)
      for (const name of ['Expand Pulse panel', 'Hide overlay']) {
        const control = (await miniDock.getByRole('button', { name }).boundingBox())!
        expect(control.x, `${name} sits inside the mini bar`).toBeGreaterThanOrEqual(mini.x - 1)
        expect(control.x + control.width, `${name} sits inside the mini bar`).toBeLessThanOrEqual(mini.x + mini.width + 1)
        expect(control.y, `${name} sits inside the mini bar`).toBeGreaterThanOrEqual(mini.y - 1)
        expect(control.y + control.height, `${name} sits inside the mini bar`).toBeLessThanOrEqual(mini.y + mini.height + 1)
      }

      await miniDock.getByRole('button', { name: 'Hide overlay' }).click()
      const pillShell = extension.page.locator('#streamclone-pulse-root section[aria-label="StreamPulse collapsed"]')
      const assertSmallPill = async () => {
        await expect(pillShell).toBeVisible()
        await expect(extension.page.getByRole('button', { name: 'Open Pulse panel' })).toBeVisible()
        await expect(async () => {
          const pill = (await pillShell.boundingBox())!
          expect(pill.width).toBeLessThan(320)
          expect(pill.height).toBeLessThan(120)
          expect(pill.x).toBeGreaterThanOrEqual(0)
          expect(pill.x + pill.width).toBeLessThanOrEqual(viewport.width)
          expect(pill.y).toBeGreaterThan(viewport.height / 2)
          expect(pill.y + pill.height).toBeLessThanOrEqual(viewport.height)
          if (placement === 'bottom') {
            // Centred over the video, which stops where Twitch chat starts.
            const player = await extension.page.evaluate(() => {
              const rect = document.querySelector('#player')!.getBoundingClientRect()
              return { left: rect.left, right: rect.right }
            })
            expect(Math.abs(pill.x + pill.width / 2 - (player.left + player.right) / 2)).toBeLessThanOrEqual(4)
          }
        }).toPass({ timeout: 5_000 })
        // The middle of the page (player and chat) must stay Twitch's to click.
        const centreOwner = await extension.page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.id ?? '',
          [viewport.width / 2, viewport.height / 2],
        )
        expect(centreOwner).not.toBe('streamclone-pulse-root')
      }
      await assertSmallPill()

      // The stored collapsed mode comes back on reload and must still be a pill.
      await expect.poll(async () => {
        const stored = await readExtensionStorage(extension.serviceWorker, ['overlayMode'])
        return stored.overlayMode
      }).toBe('collapsed')
      await openTwitchChannel(extension.page)
      await waitForPulseRoot(extension.page)
      await assertSmallPill()
    })
  }

  test('packaged internal host mounts the shared workspace with stable keyboard order', async ({
    extension,
    prepare,
  }, testInfo) => {
    await prepare({ scenario: 'live-ready', twitchKind: 'live' })
    const host = await extension.context.newPage()
    await host.setViewportSize({ width: 1000, height: 720 })
    await host.goto(`chrome-extension://${extension.extensionId}/options/index.html#pulse`)

    const workspace = host.locator('[data-settings-workspace="true"]')
    await expect(workspace).toBeVisible()
    await expect(host).toHaveURL(new RegExp(`/options/index\\.html#pulse$`))
    // The page is the Settings window, one section at a time.
    const section = (name: string) => workspace.getByRole('tabpanel', { name, exact: true })
    await expect(section('Panel')).toBeVisible()
    await expect(workspace.getByRole('tabpanel')).toHaveCount(1)
    await expect(workspace.locator('[data-developer-tools="true"]')).toHaveCount(0)
    const skipLink = host.getByRole('link', { name: 'Skip to settings' })
    await expect(skipLink).toBeVisible()
    // Exactly one h1 on the page, owned by the window's bar.
    await expect(host.locator('h1')).toHaveCount(1)
    await expect(host.locator('h1')).toHaveText('StreamPulse settings')
    await expect(host.locator('main#settings-content')).toHaveCount(1)

    // Designed page order: skip link first, then the bar, the section list, then the
    // content. The skip link exists precisely so keyboard users can bypass the list.
    const sectionNav = host.getByRole('navigation', { name: 'Settings sections' })
    const tabs = host.getByRole('tablist', { name: 'Settings sections' })
    await expect(sectionNav).toBeVisible()
    await expect(tabs.getByRole('tab', { name: 'Panel', exact: true })).toHaveAttribute('aria-selected', 'true')
    await expect(tabs.locator('[aria-selected="true"]')).toHaveCount(1)
    await host.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await host.keyboard.press('Tab')
    await expect(skipLink).toBeFocused()
    // Focused, the skip link slides into view with a visible ring.
    await expect(skipLink).toBeInViewport()
    await expect(skipLink).toHaveCSS('outline-style', 'solid')
    await expect(skipLink).toHaveCSS('outline-width', '2px')
    // The bar's Test comes before the section list: its search, then the open section's tab.
    await host.keyboard.press('Tab')
    await expect(workspace.locator('.pulse-sw-bar').getByRole('button', { name: 'Test connection', exact: true })).toBeFocused()
    await host.keyboard.press('Tab')
    await expect(sectionNav.getByRole('searchbox', { name: 'Search settings' })).toBeFocused()
    await host.keyboard.press('Tab')
    await expect(tabs.getByRole('tab', { name: 'Panel', exact: true })).toBeFocused()

    await skipLink.focus()
    await skipLink.press('Enter')
    await expect(host.locator('main#settings-content')).toBeFocused()
    await host.keyboard.press('Tab')
    await expect(section('Panel').getByRole('combobox', { name: 'Language', exact: true })).toBeFocused()

    await tabs.getByRole('tab', { name: 'Updates & help', exact: true }).click()
    await expect(host).toHaveURL(new RegExp(`/options/index\\.html#updates$`))
    await expect(section('Updates & help')).toBeVisible()
    await expect(workspace.getByRole('tabpanel')).toHaveCount(1)
    const releases = workspace.locator('.pulse-changelog-release')
    await expect(releases).toHaveCount(11)
    await expect(releases.locator('.pulse-changelog-version')).toHaveText(['v0.3.4', 'v0.3.3', 'v0.3.2', 'v0.3.1', 'v0.3.0', 'v0.2.8', 'v0.2.7', 'v0.2.6', 'v0.2.1', 'v0.1.1', 'v0.1.0'])
    const latestRelease = releases.nth(0)
    const olderRelease = releases.filter({ hasText: 'v0.2.8' })
    // What's new leads with this version's three highlights, above every release note.
    const whatsNew = workspace.locator('[data-sw-row="whatsNew"]')
    await expect(whatsNew).toBeVisible()
    await expect(whatsNew.locator('li')).toHaveCount(3)
    for (let index = 0; index < 10; index += 1) await expect(releases.nth(index)).toHaveAttribute('data-changelog-open', 'false')
    expect((await whatsNew.boundingBox())!.y).toBeLessThan((await latestRelease.boundingBox())!.y)
    // A release's notes unfold from its own row.
    // New, Improved and Fixed fold; Changed and Known limitations stay open.
    await latestRelease.locator('.pulse-changelog-toggle').click()
    await expect(latestRelease).toHaveAttribute('data-changelog-open', 'true')
    await expect(olderRelease).toHaveAttribute('data-changelog-open', 'false')
    await expect(latestRelease.locator('details.pulse-changelog-category summary h3')).toHaveText(['New', 'Changed', 'Improved', 'Fixed', 'Known limitations'])
    // The 0.3.1 release exercises all five categories, including a fixed item.
    const fullRelease = releases.filter({ hasText: 'v0.3.1' })
    await fullRelease.locator('.pulse-changelog-toggle').click()
    const groups = fullRelease.locator('details.pulse-changelog-category')
    await expect(groups.locator('summary h3')).toHaveText(['New', 'Changed', 'Improved', 'Fixed', 'Known limitations'])
    expect(await groups.evaluateAll(details => details.map(group => (group as HTMLDetailsElement).open))).toEqual([false, true, false, false, true])
    await expect(fullRelease.locator('[data-release-category="fixed"] .pulse-changelog-count')).toHaveText('1')
    await fullRelease.locator('[data-release-category="fixed"] summary').click()
    await expect(fullRelease.locator('[data-release-category="fixed"] li').first()).toBeVisible()
    await fullRelease.locator('[data-release-category="fixed"] summary').click()
    await expect(fullRelease.locator('[data-release-category="fixed"] li').first()).toBeHidden()
    const olderToggle = olderRelease.getByRole('button')
    await expect(olderToggle).toHaveAttribute('aria-expanded', 'false')
    const olderReveal = olderRelease.locator('.pulse-changelog-reveal')
    await expect(olderToggle).toHaveAttribute('aria-controls', await olderReveal.getAttribute('id') ?? '')
    await expect(olderReveal).toHaveAttribute('aria-hidden', 'true')
    await expect(olderReveal).toHaveCSS('visibility', 'hidden')
    const revealTransition = await olderReveal.evaluate(element => getComputedStyle(element).transitionDuration)
    expect(revealTransition).not.toBe('0s')
    await olderToggle.click()
    await expect(olderToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(olderRelease).toHaveAttribute('data-changelog-open', 'true')
    await expect(olderReveal).toHaveAttribute('aria-hidden', 'false')
    await expect(olderReveal).toHaveCSS('visibility', 'visible')
    const historicalGroups = olderRelease.locator('details.pulse-changelog-category')
    await expect(historicalGroups.locator('summary h3')).toHaveText(['Fixed', 'Known limitations'])
    expect(await historicalGroups.evaluateAll(details => details.map(group => (group as HTMLDetailsElement).open))).toEqual([false, true])
    await olderToggle.click()
    await expect(olderRelease).toHaveAttribute('data-changelog-open', 'false')
    await host.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(async () => olderReveal.evaluate(element => Number.parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThan(0.001)
    await host.emulateMedia({ reducedMotion: 'no-preference' })

    // Soft, like the emote-picker set: the test still fails on any mismatch, but one
    // run records the actual PNG of all three settings-page captures, so a baseline
    // refresh never has to stop at the first stale one.
    // Pin the scroll to the end first. Closing the older release's reveal shrinks
    // the page, and two CI tries of one head stopped about 290 px apart.
    await workspace.locator('.pulse-sw-page').evaluate(element => { element.scrollTop = element.scrollHeight })
    await expect.soft(host.locator('.pulse-host')).toHaveScreenshot('full-settings-changelog-v028.png', {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.04,
    })

    // Retain the actual dated page for cross-platform release-baseline review,
    // including when a small date change falls within the visual tolerance.
    await host.locator('.pulse-host').screenshot({
      path: testInfo.outputPath('full-settings-changelog-current.png'),
      animations: 'disabled',
      caret: 'hide',
    })

    // Visual coverage for the complete page and its narrow layout.
    await tabs.getByRole('tab', { name: 'Panel', exact: true }).click()
    // Wide pages keep the section list beside the section.
    expect(await sectionNav.evaluate(element => getComputedStyle(element).flexDirection)).toBe('column')
    // A browser with no account cannot tell whether sales are open, so the page carries no Supporter ad
    // (and nothing moves on the page to mask): the Account & Supporter tab is the way in.
    const supporterAd = host.locator('[data-settings-host-banner="supporter"], .pulse-settings-supporter-row, .pulse-supporter-pile')
    await expect(supporterAd).toHaveCount(0)
    await expect.soft(host.locator('.pulse-host')).toHaveScreenshot('settings-host-page.png', {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.04,
    })
    await host.setViewportSize({ width: 620, height: 820 })
    // Narrow pages put the section list in a row above the section.
    await expect.poll(() => sectionNav.evaluate(element => getComputedStyle(element).flexDirection)).toBe('row')
    await expect(supporterAd).toHaveCount(0)
    await expect.soft(host.locator('.pulse-host')).toHaveScreenshot('settings-host-page-narrow.png', {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.04,
    })
    await host.setViewportSize({ width: 1000, height: 720 })

    // Browser history restores both the hash and the focused section.
    await tabs.getByRole('tab', { name: 'Privacy & data', exact: true }).click()
    await expect(section('Privacy & data')).toBeVisible()
    await host.goBack()
    await expect(host).toHaveURL(new RegExp(`#pulse$`))
    await expect(section('Panel')).toBeVisible()
    await host.goForward()
    await expect(host).toHaveURL(new RegExp(`#privacy$`))
    await expect(section('Privacy & data')).toBeVisible()

    // Development tools exist only behind the development-only section.
    await tabs.getByRole('tab', { name: 'Developer', exact: true }).click()
    await expect(workspace.locator('[data-developer-tools="true"]')).toBeVisible()

    // The window fits the page, and the open section scrolls inside it.
    await expect.poll(() => workspace.getByRole('tabpanel').evaluate(element => getComputedStyle(element).overflowY)).toBe('auto')
    expect(await host.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true)
    await host.close()
  })

  test('legacy hidden placement migrates to a collapsed sidebar pill', async ({
    extension,
    prepare,
  }) => {
    await prepare({
      scenario: 'live-ready',
      twitchKind: 'live',
      storage: {
        overlayPlacement: 'hidden',
        overlayMode: 'expanded',
        sidebarTab: 'pulse',
        defaultChartWindowMigratedToRecentV2: true,
      },
    })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)

    await expect(extension.page.getByRole('button', { name: 'Open Pulse panel' })).toBeVisible()
    await expect.poll(async () => {
      const stored = await readExtensionStorage(extension.serviceWorker, [
        'overlayPlacement',
        'overlayMode',
      ])
      return `${stored.overlayPlacement}:${stored.overlayMode}`
    }).toBe('sidebar:collapsed')
    // TWI-7: the snapped pill covers only the bottom of the column, so the
    // sidebar chrome hides apply but native chat messages stay readable.
    await expect(extension.page.locator('#streamclone-pulse-sidebar-hide')).toHaveCount(1)
    await expect(extension.page.locator('[data-test-selector="chat-scrollable-area"]')).toHaveCSS('visibility', 'visible')
    // The expanded panel fills the column, so messages are hidden again.
    await extension.page.getByRole('button', { name: 'Open Pulse panel' }).click()
    await expect(extension.page.locator('[data-test-selector="chat-scrollable-area"]')).toHaveCSS('visibility', 'hidden')
  })

  test('live partial / warming tier shows the warm-up card in plain words', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'live-partial', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    // Hosted + warming tier: chat is being read, so the channel gets the live
    // view, with Warming in Top moments' spot (board :16411, 2C). This
    // fixture's refresh fails once; the overlay keeps the last coverage tier
    // across that failure (mount.tsx), so Warming stays and never drops to a
    // not-charted card. No pipeline words either way.
    await assertPulseShadowContains(extension.page, /Top moments2 min to go.*Opens after 5 minutes of chat\./)
    const shadowText = await pulseShadowText(extension.page)
    expect(shadowText).not.toMatch(/Not charted|Not tracked live/)
    expect(shadowText).not.toMatch(/\bIRC\b|rollups are/)
    assertNoUncaughtErrors(evidence)
  })

  test('Helix unavailable is visible without crashing the overlay', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'helix-off', twitchKind: 'live' })
    // UX-5: the Full-window refresh answers with a body the worker rejects
    // (extension_api_invalid_pulse_payload), so a refresh failure is on screen.
    await extension.context.route(
      'https://api.streampulse.stream/v1/extension/pulse/streams/**',
      route => route.fulfill({ json: {} }),
    )
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Helix|Pulse|fixturechan/i)
    // Refresh failures read as viewer copy, never as raw worker codes. Wait
    // for the banner: a one-shot read right after mount sees only the loader.
    await expect(extension.page.locator('#streamclone-pulse-root .pulse-refresh-error'))
      .toContainText('Live updates paused')
    expect(await pulseShadowText(extension.page)).not.toMatch(/extension_api_|pulse_stream_|pulse_login_/)
    assertNoUncaughtErrors(evidence)
  })

  test('offline channel renders offline / recap path', async ({ extension, prepare, evidence }) => {
    await prepare({ scenario: 'offline', twitchKind: 'offline' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /offline|Recap|Past|fixturechan/i)
    assertNoUncaughtErrors(evidence)
  })

  test('VOD ready mounts Replay Pulse', async ({ extension, prepare, evidence }) => {
    await prepare({ scenario: 'vod-ready', twitchKind: 'vod' })
    await openTwitchVod(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /Replay|VOD|ready|Pulse|Chat spike/i)
    assertNoUncaughtErrors(evidence)
  })

  test('VOD syncing shows syncing status', async ({ extension, prepare, evidence }) => {
    await prepare({ scenario: 'vod-syncing', twitchKind: 'vod' })
    await openTwitchVod(extension.page)
    await waitForPulseRoot(extension.page)
    await assertPulseShadowContains(extension.page, /sync|Syncing|Replay|Pulse/i)
    await assertReplayStatusWithoutOutage(extension.page, 'Replay Pulse is syncing this VOD')
    assertNoUncaughtErrors(evidence)
  })

  test('VOD with no indexed replay shows the missing status, not an outage', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'vod-missing', twitchKind: 'vod' })
    await openTwitchVod(extension.page)
    await waitForPulseRoot(extension.page)
    await assertReplayStatusWithoutOutage(extension.page, 'No replay analytics have been indexed for this VOD yet.')
    assertNoUncaughtErrors(evidence)
  })

  test('API 500 does not leave uncaught page exceptions', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'api-500', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertExactlyOnePulseRoot(extension.page)
    await assertOutageCardWithRetry(extension.page)
    expect(evidence.pageErrors).toEqual([])
  })

  test('a hosted outage in the sidebar offers Back to chat, unsaved, instead of Open settings', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'api-500', twitchKind: 'live', storage: { sidebarTab: 'pulse' } })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertOutageCardWithRetry(extension.page)

    // Settings can't fix a hosted outage; the way out is back to chat, as on
    // the Not charted card, and it doesn't rewrite the reader's saved tab.
    const panel = extension.page.locator('#streamclone-pulse-root')
    const card = panel.locator('.pulse-error-block')
    const chatTab = extension.page.getByRole('tab', { name: 'Chat', exact: true })
    const savedTab = async () => (await readExtensionStorage(extension.serviceWorker, ['sidebarTab'])).sidebarTab
    await expect(card.getByRole('button', { name: 'Open settings', exact: true })).toHaveCount(0)
    await card.getByRole('button', { name: 'Back to chat', exact: true }).click()
    await expect(chatTab).toHaveAttribute('aria-selected', 'true')
    await expect(panel).toBeHidden()
    expect(await savedTab()).toBe('pulse')
    expect(evidence.pageErrors).toEqual([])
  })

  test('a hosted outage in the floating panel shows Try now alone, at its own width', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'api-500', twitchKind: 'live', storage: { overlayPlacement: 'right' } })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await expect(extension.page.locator('#streamclone-pulse-root')).toHaveAttribute('data-streampulse-styles', 'loaded')
    await assertOutageCardWithRetry(extension.page)

    // No Chat tab to go back to, and Settings can't fix a hosted outage, so
    // Try now stands alone, at its natural width like the board's (:16411, 1B).
    const footer = extension.page.locator('#streamclone-pulse-root .pulse-error-block .pulse-footer-actions')
    await expect(footer.getByRole('button')).toHaveCount(1)
    await expect(footer.getByRole('button')).toHaveText('Try now')
    // Both rectangles must come from the same entrance-animation frame.
    const widths = await footer.evaluate(el => ({ row: el.getBoundingClientRect().width, retry: el.querySelector('button')!.getBoundingClientRect().width }))
    expect(widths.retry).toBeLessThan(widths.row / 2)
    expect(evidence.pageErrors).toEqual([])
  })

  test('API timeout does not leave uncaught page exceptions', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'timeout', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertOutageCardWithRetry(extension.page)
    expect(evidence.pageErrors).toEqual([])
  })

  test('malformed JSON response does not leave uncaught page exceptions', async ({
    extension,
    prepare,
    evidence,
  }) => {
    await prepare({ scenario: 'malformed', twitchKind: 'live' })
    await openTwitchChannel(extension.page)
    await waitForPulseRoot(extension.page)
    await assertOutageCardWithRetry(extension.page)
    expect(evidence.pageErrors).toEqual([])
  })
})
