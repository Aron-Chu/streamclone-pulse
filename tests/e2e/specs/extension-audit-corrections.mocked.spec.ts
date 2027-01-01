import { readFileSync, writeFileSync } from 'node:fs'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'
import { loadTwitchInter } from '../helpers/twitchInter.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'

// Real built extension on the existing intercepted Twitch/API fixtures only.
// No live Twitch, provider call or existing profile reload is used.
test('bottom dock stays inside video/chat/nav bounds, including a sub-280 interval and no video', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'live-ready', twitchKind: 'live', storage: { overlayPlacement: 'bottom', overlayMode: 'expanded', defaultChartWindowMigratedToRecentV2: true } })
  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const shell = page.locator('#streamclone-pulse-root .placement-bottom')
  const matrix = [
    { width: 1024, left: 0, right: 684, chat: 684, nav: 0 },
    { width: 1280, left: 50, right: 940, chat: 940, nav: 50 },
    { width: 1440, left: 240, right: 1100, chat: 1100, nav: 240 },
    { width: 1920, left: 240, right: 1580, chat: 1580, nav: 240 },
    { width: 1440, left: 0, right: 1440, chat: 1100, nav: 0 },
    { width: 1280, left: 50, right: 1280, chat: null, nav: 50 },
    { width: 640, left: 50, right: 300, chat: 300, nav: 50 },
    { width: 1440, left: 240, right: 1100, chat: 1100, nav: 240, zeroVideo: true },
    { width: 640, left: 50, right: 300, chat: 300, nav: 50, noVideo: true },
  ]
  const measured = []
  for (const entry of matrix) {
    await page.setViewportSize({ width: entry.width, height: 1000 })
    await page.evaluate(entry => {
      const player = document.querySelector<HTMLElement>('#player')!
      player.style.cssText = `position:fixed;left:${entry.left}px;top:0;width:${entry.right-entry.left}px;height:600px;flex:none`
      if (entry.noVideo) player.querySelectorAll('video').forEach(video => video.remove())
      if (entry.zeroVideo) player.querySelectorAll('video').forEach(video => { video.style.display = 'none' })
      const chat = document.querySelector<HTMLElement>('.channel-root__right-column')!
      chat.style.cssText = entry.chat === null ? 'display:none' : `position:fixed;left:${entry.chat}px;top:0;width:${entry.width-entry.chat}px;min-width:0;height:100vh`
      const nav = document.querySelector<HTMLElement>('.side-nav') ?? document.body.appendChild(document.createElement('aside'))
      nav.className = 'side-nav'
      nav.style.cssText = `position:fixed;left:0;top:0;width:${entry.nav}px;height:100vh`
    }, entry)
    await expect.poll(async () => {
      const rect = await shell.boundingBox()
      return Boolean(rect && rect.x >= entry.left - 0.5 && rect.x + rect.width <= Math.min(entry.right, entry.chat ?? entry.right) + 0.5)
    }).toBe(true)
    const box = await shell.boundingBox()
    if (entry.zeroVideo) expect(box!.width).toBeGreaterThanOrEqual(827)
    measured.push({ ...entry, box })
  }
  await page.screenshot({ path: info.outputPath('dock-narrow-no-video.png'), animations: 'disabled' })
  const boundsPath = info.outputPath('dock-bounds.json')
  writeFileSync(boundsPath, JSON.stringify(measured, null, 2))
  await info.attach('dock-bounds', { path: boundsPath, contentType: 'application/json' })
})

async function expectSharedRing(locator: import('@playwright/test').Locator) {
  await locator.page().keyboard.press('Tab')
  await locator.focus()
  await expect.poll(() => locator.evaluate(el => {
    const style = getComputedStyle(el)
    const rgb = style.getPropertyValue('--pulse-accent-light-rgb').match(/\d+/g)?.join(', ') ?? '255, 255, 255'
    return { width: style.outlineWidth, style: style.outlineStyle, offset: style.outlineOffset, accent: style.outlineColor === `rgba(${rgb}, 0.95)` }
  })).toEqual({ width: '2px', style: 'solid', offset: '2px', accent: true })
}

test('one accent ring reaches shadow controls and owned settings/library roots; game cards keep their border exception', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse', defaultChartWindowMigratedToRecentV2: true } })
  const page = extension.page
  await openTwitchVod(page)
  await waitForPulseRoot(page)
  await expectSharedRing(page.locator('#streamclone-pulse-root .pulse-chart-expand-btn').first())
  const chart = page.locator('#streamclone-pulse-root [data-testid="pulse-overview-chart"]').first()
  await expect(chart).toBeVisible()
  expect(await chart.evaluate(svg => {
    const line = svg.querySelector('[data-chart-viewer-line]')!
    const tag = svg.querySelector('[data-chart-viewer-lane-label]')!
    return { after: Boolean(line.compareDocumentPosition(tag) & Node.DOCUMENT_POSITION_FOLLOWING), fill: getComputedStyle(tag.querySelector('rect')!).fill }
  })).toEqual({ after: true, fill: 'rgb(8, 15, 24)' })
  const game = page.locator('#streamclone-pulse-root .pulse-games-card').first()
  if (await game.count()) {
    await game.focus()
    await expect(game).toHaveClass(/pulse-games-card-active/)
    expect(await game.evaluate(el => getComputedStyle(el).outlineStyle)).toBe('none')
    expect(await game.evaluate(el => getComputedStyle(el).borderColor)).toContain('0.95')
  }
  await page.goto(`chrome-extension://${extension.extensionId}/options/index.html`)
  await expectSharedRing(page.locator('.pulse-sw [role="tab"]').first())
  await page.getByRole('tab', { name: 'My Moments', exact: true }).click()
  await expectSharedRing(page.locator('.pl-library button').first())
  await page.screenshot({ path: info.outputPath('library-focus.png'), animations: 'disabled' })
  const foreign = await page.evaluateHandle(() => {
    const button = document.body.appendChild(document.createElement('button'))
    button.textContent = 'Foreign fixture control'
    return button
  })
  await foreign.evaluate(button => button.focus())
  expect(await foreign.evaluate(button => getComputedStyle(button).outlineColor)).not.toMatch(/0\.95\)$/)
  await foreign.dispose()
})

test('narrow selected actions retain full names and keep the moment list steady', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse', defaultChartWindowMigratedToRecentV2: true } })
  const page = extension.page
  await page.setViewportSize({ width: 1000, height: 1800 })
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const root = page.locator('#streamclone-pulse-root')
  const rows = root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)')
  await rows.first().click()
  const card = root.locator('[data-top-moment-card="selected"]')
  await expect(card).toBeVisible()
  // A genuinely narrower native chat column drives the actual host layout;
  // no chart coordinates or application placement attributes are rewritten.
  await page.locator('.channel-root__right-column').evaluate(el => { (el as HTMLElement).style.cssText = 'width:260px;min-width:260px;position:fixed;right:0;top:0;height:100vh' })
  await page.locator('[data-test-selector="chat-room-component-layout"]').evaluate(el => { (el as HTMLElement).style.minWidth = '0' })
  const link = card.getByRole('button', { name: 'Open in the Hub', exact: true })
  await expect.poll(() => link.evaluate(el => {
    const text = el.querySelector<HTMLElement>('.pulse-sel-link-text')!
    const range = document.createRange()
    range.selectNodeContents(text)
    const glyphs = range.getBoundingClientRect(), bounds = text.getBoundingClientRect()
    return text.scrollWidth <= text.clientWidth + 1 && glyphs.left >= bounds.left - 1 && glyphs.right <= bounds.right + 1
  })).toBe(true)
  await page.waitForTimeout(700)
  const before = await rows.first().boundingBox()
  if (await rows.count() > 1) {
    await rows.nth(1).click()
    await page.waitForTimeout(500)
    const after = await rows.first().boundingBox()
    expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1)
  }
  await card.screenshot({ path: info.outputPath('narrow-action-card.png'), animations: 'disabled' })
})

// Read both widths in one animation frame: comparing rectangles obtained on
// different frames can mistake the unchanged entrance scale for partial width.
test('floating outage Try now keeps its own width during and after the entrance animation', async ({ extension, prepare }, info) => {
  await prepare({ scenario: 'api-500', storage: { overlayPlacement: 'right' } })
  const page = extension.page
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  const footer = page.locator('#streamclone-pulse-root .pulse-error-block .pulse-footer-actions')
  await expect(footer.getByRole('button', { name: 'Try now', exact: true })).toBeVisible()
  const frames = await footer.evaluate(async el => {
    const shell = el.closest('.pulse-shell')!
    const button = el.querySelector('button')!
    const samples = []
    for (let i = 0; i < 25; i++) {
      samples.push({ row: el.getBoundingClientRect().width, button: button.getBoundingClientRect().width, transform: getComputedStyle(shell).transform, running: shell.getAnimations().some(animation => animation.playState === 'running') })
      await new Promise(requestAnimationFrame)
    }
    return samples
  })
  const framePath = info.outputPath('same-frame-widths.json')
  writeFileSync(framePath, JSON.stringify(frames, null, 2))
  await info.attach('same-frame-widths', { path: framePath, contentType: 'application/json' })
  await expect.poll(() => footer.evaluate(el => el.closest('.pulse-shell')!.getAnimations().every(animation => animation.playState !== 'running'))).toBe(true)
  const row = await footer.boundingBox(), button = await footer.getByRole('button', { name: 'Try now', exact: true }).boundingBox()
  // Natural width, as on the board (:16411, 1B): the same share of the row in every frame, never a jump.
  const share = button!.width / row!.width
  expect(share).toBeLessThan(0.5)
  for (const sample of frames) expect(Math.abs(sample.button / sample.row - share)).toBeLessThanOrEqual(0.01)
})

for (const width of [260, 218]) for (const images of ['loaded', 'refused'] as const) {
  test(`action wrapping reserves the initial card height for 0/1/3 emotes at ${width}px (${images} images)`, async ({ extension, prepare }, info) => {
    await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse', defaultChartWindowMigratedToRecentV2: true } })
    const live = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-live-ready.json', import.meta.url), 'utf8'))
    const [three] = live.peaks
    const peaks = [
      { ...three, offsetSeconds: 3240, score: 95, topEmotes: [] },
      { ...three, offsetSeconds: 3420, score: 80, topEmotes: three.topEmotes.slice(0, 1) },
      three,
    ]
    const rollups = Array.from({ length: 12 }, (_, index) => ({ ...live.rollups[0], offsetSeconds: 2940 + index * 60 }))
    await extension.context.route('https://static-cdn.jtvnw.net/**', route => images === 'refused' ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="56"/>' }))
    await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', route => new URL(route.request().url()).pathname.endsWith('/fixturechan')
      ? route.fulfill({ json: { ...live, peaks, rollups, games: live.games.map((game: { gameName: string }) => game.gameName === 'League of Legends' ? { ...game, categoryId: '21779' } : game) } })
      : route.fallback())
    const page = extension.page
    await page.setViewportSize({ width: 1000, height: 2200 })
    await openTwitchChannel(page)
    await waitForPulseRoot(page)
    await page.locator('.channel-root__right-column').evaluate((el, width) => { (el as HTMLElement).style.cssText = `width:${width}px;min-width:${width}px;position:fixed;right:0;top:0;height:100vh` }, width)
    await page.locator('[data-test-selector="chat-room-component-layout"]').evaluate(el => { (el as HTMLElement).style.minWidth = '0' })
    const root = page.locator('#streamclone-pulse-root'), rows = root.locator(':is(.pulse-moment-row-button, [data-recap-cover] .prb-li)'), card = root.locator('[data-top-moment-card="selected"]')
    await expect(root.locator('.placement-sidebar')).toHaveCSS('width', `${width}px`)
    await rows.first().click()
    await expect(card.locator('[data-moment-inspector-emote-row]')).toHaveCount(0)
    await expect.poll(() => card.evaluate(el => el.getAnimations({ subtree: true }).every(animation => animation.playState !== 'running'))).toBe(true)
    const layouts: unknown[] = []
    const recordLayout = async (count: number) => {
      for (const label of ['Jump in player', 'Save', 'Open in the Hub']) {
        const action = card.getByRole('button', { name: label, exact: label !== 'Save' })
        await expect(action).toBeVisible()
        expect(await action.evaluate(button => {
          const text = document.createRange(); text.selectNodeContents(button)
          const glyphs = text.getBoundingClientRect(), bounds = button.getBoundingClientRect()
          return glyphs.left >= bounds.left - 1 && glyphs.right <= bounds.right + 1 && glyphs.top >= bounds.top - 1 && glyphs.bottom <= bounds.bottom + 1
        })).toBe(true)
      }
      // The note's line sits under every button, wrapped or not (board A).
      expect(await card.evaluate(el => {
        const note = el.querySelector('.pulse-sel-note')?.getBoundingClientRect()
        // An empty note keeps no line on the minute card (C1): nothing to sit under.
        if (!note?.height) return true
        return [...el.querySelectorAll('.pulse-sel-actions > button')].every(button => button.getBoundingClientRect().bottom <= note.top + 1)
      })).toBe(true)
      layouts.push(await card.evaluate((el, count) => ({ count, nodes: [el, ...el.querySelectorAll('[data-moment-reserve], .pulse-sel, .pulse-sel-header, .pulse-sel-detail, .pulse-sel-game, .pulse-sel-activity, .pulse-sel-list, .pulse-sel-actions, .pulse-sel-actions > *')].map(node => {
        const r = node.getBoundingClientRect(), s = getComputedStyle(node)
        return { cls: node.className, width:r.width, height:r.height, y:r.y, font:s.font, lineHeight:s.lineHeight, gap:s.gap, padding:s.padding, margin:s.margin, text:node.classList.contains('pulse-sel-actions') ? node.textContent : undefined }
      }) }), count))
      writeFileSync(info.outputPath('card-layouts.json'), JSON.stringify(layouts, null, 2))
    }
    // Clip's place in the row is held while its replay is looked up. At 218px that
    // wraps the row, so measure the card once the lookup has answered.
    await expect(card.getByText('Checking for a replay…')).toHaveCount(0)
    await recordLayout(0)
    const before = await card.boundingBox(), firstRow = await rows.first().boundingBox()
    for (const [index, count] of [[1, 3], [2, 1], [0, 0]] as const) {
      await rows.nth(index).click()
      await expect(card.locator('[data-moment-inspector-emote-row]')).toHaveCount(count)
      await recordLayout(count)
      // With pictures refused, chat's top emote stands in while the picture is
      // looked for and leaves when its own image fails too; the slot settles
      // back within a frame or two, so measure the settled card.
      await expect.poll(async () => Math.abs((await card.boundingBox())!.height - before!.height)).toBeLessThanOrEqual(1)
      const nextRow = await rows.first().boundingBox()
      expect(Math.abs(nextRow!.y - firstRow!.y)).toBeLessThanOrEqual(1)
    }
    await card.screenshot({ path: info.outputPath('reserved-card.png'), animations: 'disabled' })
  })
}

// A locked minute's Now header is its time and "Back to now", inside the island
// in every layout; a minute with no record says "Not recorded" once, on the figures' line.
// Its words are measured in Inter, the font Twitch gives the panel.
for (const layout of [
  { name: 'sidebar 340', size: { width: 1100, height: 851 }, storage: { overlayPlacement: 'sidebar', overlayMode: 'expanded', sidebarTab: 'pulse' } },
  { name: 'floating below 1024x768', size: { width: 1024, height: 768 }, storage: { overlayPlacement: 'bottom', overlayMode: 'expanded' } },
  { name: 'floating below 1440x900', size: { width: 1440, height: 900 }, storage: { overlayPlacement: 'bottom', overlayMode: 'expanded' } },
] as const) {
  test(`a locked minute keeps Back to now inside the Now island (${layout.name})`, async ({ extension, prepare }, info) => {
    await prepare({ scenario: 'live-ready', storage: { ...layout.storage, defaultChartWindow: 'full', defaultChartWindowMigratedToRecentV2: true } })
    const live = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-live-ready.json', import.meta.url), 'utf8'))
    const duration = 1230
    const minute = (offsetSeconds: number) => ({ offsetSeconds, chatCount: 40, totalEmoteCount: 12, sevenTvEmoteCount: 4, viewerCount: 800, viewerSamples: 1, topEmotes: [] })
    const offsets = Array.from({ length: 21 }, (_, index) => index * 60)
    // Minute 600 has no record: coverage spans it, so it reads as not recorded.
    const payload = {
      ...live,
      startedAt: new Date(Date.now() - duration * 1000).toISOString(),
      currentOffsetSeconds: duration,
      coverageStartOffsetSeconds: 0,
      rollups: offsets.filter(offset => offset >= 1020).map(minute),
      fullRollups: offsets.filter(offset => offset !== 600).map(minute),
      peaks: [],
      games: [{ gameName: 'League of Legends', offsetSeconds: 0, durationSeconds: duration }],
      coverage: { ...live.coverage, coverageStartOffsetSeconds: 0, coverageEndOffsetSeconds: duration },
    }
    await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', route => new URL(route.request().url()).pathname.endsWith('/fixturechan')
      ? route.fulfill({ json: payload })
      : route.fallback())
    const page = extension.page
    await page.setViewportSize(layout.size)
    await openTwitchChannel(page)
    await loadTwitchInter(page)
    await waitForPulseRoot(page)
    const root = page.locator('#streamclone-pulse-root'), chart = root.locator('svg[data-testid="pulse-overview-chart"]').first()
    const island = root.locator('.pulse-now-island'), back = root.locator('.pulse-now-back'), plot = chart.locator('[data-chart-scrubber="true"]').first()
    await expect(chart).toBeVisible()
    if (layout.storage.overlayPlacement === 'sidebar') await expect(root.locator('.placement-sidebar')).toHaveCSS('width', '340px')
    await expect.poll(() => root.locator('.pulse-shell').evaluate(el => el.getAnimations().every(animation => animation.playState !== 'running'))).toBe(true)
    const measure = () => root.evaluate(host => {
      const doc = host.shadowRoot!, edges = (selector: string) => { const r = doc.querySelector(selector)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, height: r.height } }
      const label = doc.querySelector<HTMLElement>('.pulse-now-l')!, back = doc.querySelector<HTMLElement>('.pulse-now-back')!
      return {
        island: edges('.pulse-now-island'), header: edges('.pulse-now-h'), back: edges('.pulse-now-back'), plotHeight: edges('[data-testid="pulse-overview-chart"]').height,
        label: { scrollWidth: label.scrollWidth, clientWidth: label.clientWidth, width: label.getBoundingClientRect().width, font: getComputedStyle(label).fontFamily },
        backWidth: back.getBoundingClientRect().width,
      }
    })
    // Its numbers can still be arriving when the panel has stopped moving.
    const islandStill = () => expect.poll(() => island.evaluate(el => el.getAnimations({ subtree: true }).every(animation => animation.playState !== 'running'))).toBe(true)
    await islandStill()
    const unlocked = await measure()
    const measured: Record<string, unknown> = { unlocked }
    // The last pass runs under reduced motion: no frame after unlocking may show Back to now over the badge.
    for (const [offset, kind] of [['540', 'real'], ['600', 'unrecorded'], ['540', 'reduced-motion']] as const) {
      if (kind === 'reduced-motion') await page.emulateMedia({ reducedMotion: 'reduce' })
      await plot.scrollIntoViewIfNeeded()
      const box = (await plot.boundingBox())!
      const y = box.y + box.height * 0.6
      let x: number | null = null
      for (let step = 0; step <= 200 && x === null; step++) {
        await page.mouse.move(box.x + (box.width * step) / 200, y)
        if (await chart.getAttribute('data-chart-active-offset') === offset) x = box.x + (box.width * step) / 200 + 1
      }
      expect(x, `minute ${offset} reachable on the plot`).not.toBeNull()
      await page.mouse.click(x!, y)
      await page.mouse.move(5, 5)
      await expect(back).toHaveAttribute('data-on', 'true')
      await expect(root.locator('[data-chart-minute-card="true"]')).toBeVisible()
      await islandStill()
      if (layout.storage.overlayPlacement === 'bottom') await expect.poll(async () => Math.abs((await measure()).island.height - unlocked.island.height)).toBeLessThanOrEqual(1)
      const locked = await measure()
      measured[kind] = locked
      expect(locked.back.right, `${kind}: Back to now right edge`).toBeLessThanOrEqual(locked.island.right + 0.5)
      expect(locked.back.left).toBeGreaterThanOrEqual(locked.island.left - 0.5)
      await expect(root.locator('.pulse-now-h')).toHaveText(/^At \d{1,2}:\d{2} [AP]M\s*Back to now$/)
      // The locked time reads in full ("At 11:30 AM", never "At 11:30 …") in every face. The 1024 island is
      // tight (its column's 180 px floor), so the button reads "Now" there; wider islands keep "Back to now".
      // Its name is "Back to now" either way.
      expect(locked.label.scrollWidth, `${kind}: locked time label truncated (${JSON.stringify(locked.label)})`).toBeLessThanOrEqual(locked.label.clientWidth)
      await expect(back).toHaveAccessibleName('Back to now')
      expect(await back.evaluate(button => (button as HTMLElement).innerText.trim()), `${kind}: button text (header ${locked.header.right - locked.header.left} px)`)
        .toBe(layout.size.width === 1024 ? 'Now' : 'Back to now')
      // The island keeps about its own height while the card opens beside it.
      expect(locked.island.height).toBeLessThanOrEqual(unlocked.island.height + 24)
      if (layout.storage.overlayPlacement === 'bottom') {
        expect(locked.plotHeight).toBeGreaterThanOrEqual(160)
        // Floating below, the Now island is exactly as tall locked as unlocked.
        expect(Math.abs(locked.island.height - unlocked.island.height), `${kind}: Now island height locked vs unlocked`).toBeLessThanOrEqual(1)
      }
      // The button stays on one line (it once needed 160.5 px of a 157.8 px island at 1024).
      expect(await back.evaluate(button => {
        const range = document.createRange()
        range.selectNodeContents(button)
        return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size
      }), `${kind}: Back to now lines`).toBe(1)
      const nowText = (await island.innerText()).replace(/\s+/g, ' ')
      expect(nowText.match(/Not recorded/g) ?? []).toHaveLength(kind === 'unrecorded' ? 1 : 0)
      await island.screenshot({ path: info.outputPath(`now-${kind}-locked.png`), animations: 'disabled' })
      // Under reduced motion the button has no transition in either state, so unlocking hides it in the
      // same frame (the global 0.01 ms rule would otherwise leave one frame of it over the badge).
      const transition = () => back.evaluate(button => getComputedStyle(button).transitionProperty)
      if (kind === 'reduced-motion') expect(await transition(), 'reduced motion: locked transition').toBe('none')
      // Every frame right after unlocking: nothing that is still showing covers the feed badge that comes back.
      await root.evaluate(host => {
        const doc = host.shadowRoot!, frames: unknown[] = []
        ;(window as unknown as { fix3Frames: unknown[] }).fix3Frames = frames
        const start = performance.now()
        const tick = () => {
          const button = doc.querySelector('.pulse-now-back')!, badge = doc.querySelector('.pulse-now-badge')
          const style = getComputedStyle(button), b = button.getBoundingClientRect(), g = badge?.getBoundingClientRect()
          frames.push({ shown: style.visibility !== 'hidden' && Number(style.opacity) > 0.01, back: [b.left, b.top, b.right, b.bottom], badge: g && g.width > 0 ? [g.left, g.top, g.right, g.bottom] : null })
          if (performance.now() - start < 500) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await page.keyboard.press('Escape')
      await expect(back).not.toHaveAttribute('data-on', 'true')
      if (kind === 'reduced-motion') expect(await transition(), 'reduced motion: unlocked transition').toBe('none')
      await page.waitForTimeout(600)
      const frames = await page.evaluate(() => (window as unknown as { fix3Frames: Array<{ shown: boolean; back: number[]; badge: number[] | null }> }).fix3Frames)
      const covered = frames.filter(frame => frame.shown && frame.badge
        && frame.back[0]! < frame.badge[2]! - 0.5 && frame.badge[0]! < frame.back[2]! - 0.5
        && frame.back[1]! < frame.badge[3]! - 0.5 && frame.badge[1]! < frame.back[3]! - 0.5)
      expect(frames.some(frame => frame.badge), `${kind}: the feed badge comes back after unlocking`).toBe(true)
      expect(covered, `${kind}: frames where Back to now covers the badge`).toEqual([])
    }
    writeFileSync(info.outputPath('now-island-edges.json'), JSON.stringify(measured, null, 2))
    await info.attach('now-island-edges', { path: info.outputPath('now-island-edges.json'), contentType: 'application/json' })
  })
}

// Floating below keeps Right now beside Stream activity while Right now comes straight
// before it in the saved order, also with Top clips removed (an arranged panel).
for (const size of [{ width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
  test(`floating below keeps Right now beside Stream activity with Top clips removed, locked and unlocked (${size.width}x${size.height})`, async ({ extension, prepare }, info) => {
    await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'bottom', overlayMode: 'expanded', defaultChartWindowMigratedToRecentV2: true } })
    await extension.serviceWorker.evaluate(() => chrome.storage.local.set({ panelLayout: { order: ['now', 'chart', 'moments', 'clips', 'streams'], removed: ['clips'] } }))
    const page = extension.page
    await page.setViewportSize(size)
    await openTwitchChannel(page)
    await loadTwitchInter(page)
    await waitForPulseRoot(page)
    const root = page.locator('#streamclone-pulse-root'), chart = root.locator('svg[data-testid="pulse-overview-chart"]').first()
    await expect(chart).toBeVisible()
    await expect(root.locator('.pulse-workspace[data-arranged=""][data-island-pair]')).toHaveCount(1)
    await expect(root.locator('.pulse-clips-section')).toBeHidden()
    await expect.poll(() => root.locator('.pulse-shell').evaluate(el => el.getAnimations().every(animation => animation.playState !== 'running'))).toBe(true)
    const boxes = () => root.evaluate(host => {
      const doc = host.shadowRoot!, box = (selector: string) => { const r = doc.querySelector(selector)!.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, height: r.height } }
      return { now: box('.pulse-now-island'), chart: box('.pulse-chart-island'), moments: box('.pulse-moments-island') }
    })
    const unlocked = await boxes()
    // Side by side: the same top, Stream activity to the right; Top moments below both.
    expect(Math.abs(unlocked.now.top - unlocked.chart.top)).toBeLessThanOrEqual(1)
    expect(unlocked.chart.left).toBeGreaterThanOrEqual(unlocked.now.right - 1)
    expect(unlocked.moments.top).toBeGreaterThan(unlocked.now.top + unlocked.now.height - 1)
    await page.mouse.move(5, 5)
    await root.locator('.pulse-shell').screenshot({ path: info.outputPath(`floating-${size.width}-clips-removed-unlocked.png`), animations: 'disabled' })
    // Lock a minute: the pair stays side by side and the Now island keeps its height.
    const plot = chart.locator('[data-chart-scrubber="true"]').first()
    await plot.scrollIntoViewIfNeeded()
    const area = (await plot.boundingBox())!
    await page.mouse.click(area.x + area.width * 0.5, area.y + area.height * 0.6)
    await page.mouse.move(5, 5)
    await expect(root.locator('.pulse-now-back')).toHaveAttribute('data-on', 'true')
    await expect.poll(() => root.locator('.pulse-now-island').evaluate(el => el.getAnimations({ subtree: true }).every(animation => animation.playState !== 'running'))).toBe(true)
    const locked = await boxes()
    expect(Math.abs(locked.now.top - locked.chart.top)).toBeLessThanOrEqual(1)
    expect(locked.chart.left).toBeGreaterThanOrEqual(locked.now.right - 1)
    expect(Math.abs(locked.now.height - unlocked.now.height)).toBeLessThanOrEqual(1)
    await root.locator('.pulse-shell').screenshot({ path: info.outputPath(`floating-${size.width}-clips-removed-locked.png`), animations: 'disabled' })
    writeFileSync(info.outputPath('pair-boxes.json'), JSON.stringify({ unlocked, locked }, null, 2))
  })
}

for (const size of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
  test(`expanded bottom dock gives useful chart room and keeps Games above Settings at ${size.width}x${size.height}`, async ({ extension, prepare }, info) => {
    await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'bottom', overlayMode: 'expanded', defaultChartWindowMigratedToRecentV2: true } })
    const page = extension.page
    await page.setViewportSize(size)
    // Every picture answers at once from here, so none can arrive mid-measurement.
    await page.context().route(/^https:\/\/(static-cdn\.jtvnw\.net|cdn\.7tv\.app|cdn\.betterttv\.net|cdn\.frankerfacez\.com)\//, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28"><rect width="28" height="28" fill="#6b5cff"/></svg>' }))
    await openTwitchChannel(page)
    await waitForPulseRoot(page)
    const root = page.locator('#streamclone-pulse-root'), chart = root.locator('[data-testid="pulse-overview-chart"]').first(), games = root.locator('.pulse-games-card')
    await expect(root).toHaveAttribute('data-streampulse-styles', 'loaded')
    await expect(chart).toBeVisible()
    await expect(games.first()).toBeVisible()
    await expect.poll(() => root.locator('.pulse-shell').evaluate(el => el.getAnimations().every(animation => animation.playState !== 'running'))).toBe(true)
    const measure = () => root.evaluate(host => {
      const doc = host.shadowRoot!, body = doc.querySelector('.pulse-panel-body')!, shell = doc.querySelector('.pulse-shell')!, chart = doc.querySelector('[data-testid="pulse-overview-chart"]')!, footer = doc.querySelector('.pulse-action-bar')!
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height, top:r.top, bottom:r.bottom, left:r.left, right:r.right } }
      const bodyBox=box(body), chartBox=box(chart), settings=box(footer)
      return { shell:box(shell), body:bodyBox, chart:chartBox, settings, visibleChartHeight:Math.max(0,Math.min(chartBox.bottom,bodyBox.bottom,settings.top)-Math.max(chartBox.top,bodyBox.top)), games:[...doc.querySelectorAll('.pulse-games-card')].map(box), scrollHeight:body.scrollHeight, clientHeight:body.clientHeight, sections:[...doc.querySelectorAll('.pulse-workspace > *, .pulse-section-card > *')].slice(0,24).map(el => ({ tag:el.tagName, cls:el.className, text:el.textContent?.slice(0,45), rect:box(el), gap:getComputedStyle(el).gap, padding:getComputedStyle(el).padding, margin:getComputedStyle(el).margin, flex:getComputedStyle(el).flex })) }
    })
    // Six frames in a row with the same chart and visible area: a settled panel, not one lucky read.
    const samples: Array<{ chart: { top: number; bottom: number; height: number }; body: { top: number; bottom: number }; visibleChartHeight: number }> = []
    await expect.poll(async () => {
      const { chart, body, visibleChartHeight } = await measure()
      samples.push({ chart: { top: chart.top, bottom: chart.bottom, height: chart.height }, body: { top: body.top, bottom: body.bottom }, visibleChartHeight })
      await page.evaluate(() => new Promise(done => requestAnimationFrame(done)))
      const last = samples.slice(-6)
      return last.length === 6 && new Set(last.map(sample => JSON.stringify(sample))).size === 1
    }, { intervals: [0], message: 'the chart and its visible area hold still for six frames' }).toBe(true)
    writeFileSync(info.outputPath('bottom-height-samples.json'), JSON.stringify(samples, null, 2))
    const before = await measure()
    const path = info.outputPath('bottom-height-before-focus.json')
    writeFileSync(path, JSON.stringify(before,null,2))
    await page.screenshot({ path:info.outputPath('expanded-bottom.png'),animations:'disabled' })
    // Chrome lays boxes out in steps of 1/64 px and reports the rectangle as 32-bit
    // floats, so a 160 px chart can read 159.99994. Compare whole layout steps.
    expect(Math.round(before.chart.height * 64)).toBeGreaterThanOrEqual(160 * 64)
    // Initial plot space is bounded by the unchanged content order; the full
    // plot and bottom axis remain reachable by real scrolling and keyboard.
    expect(before.visibleChartHeight).toBeGreaterThanOrEqual(90)
    for (const game of before.games) {
      expect(game.top).toBeGreaterThanOrEqual(before.body.top-1)
      expect(game.bottom).toBeLessThanOrEqual(before.settings.top+1)
    }
    await page.keyboard.press('Tab')
    await games.first().focus()
    await expect(games.first()).toBeFocused()
    const after = await measure()
    writeFileSync(info.outputPath('bottom-height-after-focus.json'),JSON.stringify(after,null,2))
    expect(after.games[0].bottom).toBeLessThanOrEqual(after.settings.top+1)
    // The games tiles sit above the chart's key (C3, Aron 1 Dec); a focused game lights its segment.
    await expect(games.first()).toHaveClass(/pulse-games-card-active/)
    const plot = chart.getByRole('application')
    // The plot comes after the games in reading order, so Tab forward reaches it.
    for (let i=0; i<30 && !(await plot.evaluate(el => el === (el.getRootNode() as ShadowRoot).activeElement)); i++) await page.keyboard.press('Tab')
    await expect(plot).toBeFocused()
    // Down remains native vertical scrolling; Left/Right are chart inspection.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(150)
    const keyboard = await measure()
    writeFileSync(info.outputPath('bottom-height-keyboard-chart.json'),JSON.stringify(keyboard,null,2))
    expect(keyboard.visibleChartHeight).toBeGreaterThanOrEqual(keyboard.chart.height-1)
    const body = root.locator('.pulse-panel-body')
    await body.hover()
    await page.mouse.wheel(0, -900)
    await page.waitForTimeout(150)
    // Wheel down by the chart's own offset from the top of the scrolled body, so content added below it can't move the target.
    const atTop = await measure()
    await page.mouse.wheel(0, Math.max(0, Math.round(atTop.chart.top - atTop.body.top)))
    await page.waitForTimeout(150)
    // Actual wheel input must reach the complete unmodified SVG and bottom axis.
    const scrolled = await measure()
    expect(scrolled.visibleChartHeight).toBeGreaterThanOrEqual(scrolled.chart.height-1)
    await page.screenshot({path:info.outputPath('bottom-full-chart-scrolled.png'),animations:'disabled'})
    writeFileSync(info.outputPath('bottom-height-scrolled.json'),JSON.stringify(scrolled,null,2))
  })
}
