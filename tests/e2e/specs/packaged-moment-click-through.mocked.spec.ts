import type { CDPSession } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EXTENSION_DIST_DIR } from '../helpers/extensionContext.ts'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

/**
 * Store builds attach a closed shadow root, which hides the pressed control
 * from document listeners. The chart's outside-press check used to read every
 * press in the panel as "outside", so pressing the next Top Moments row closed
 * the card and the click never selected it. DevTools reads the closed tree
 * here only to observe; the mouse drives the real event path.
 */
interface DomNode { nodeId: number; backendNodeId: number; nodeName: string; nodeValue?: string; attributes?: string[]; children?: DomNode[]; shadowRoots?: DomNode[]; shadowRootType?: string }
const attr = (node: DomNode, name: string) => { const i = node.attributes?.indexOf(name) ?? -1; return i >= 0 ? node.attributes?.[i + 1] : undefined }
const flatten = (node: DomNode): DomNode[] => [node, ...[...(node.children ?? []), ...(node.shadowRoots ?? [])].flatMap(flatten)]
const hasClass = (node: DomNode, name: string) => (attr(node, 'class') ?? '').split(/\s+/).includes(name)
/** A moment's row: the live list's, or a replay's one Top moments list. */
const isRow = (node: DomNode) => hasClass(node, 'pulse-moment-row-button') || hasClass(node, 'prb-li')
const textOf = (node: DomNode) => flatten(node).map(each => each.nodeValue ?? '').join('')

async function tree(cdp: CDPSession): Promise<DomNode[]> {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
  return flatten(root)
}

async function centerOf(cdp: CDPSession, node: DomNode, scroll = true): Promise<{ x: number; y: number }> {
  if (scroll) await cdp.send('DOM.scrollIntoViewIfNeeded', { nodeId: node.nodeId })
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: node.nodeId })
  const [x1, y1, x2, y2, x3, y3, x4, y4] = model.border
  return { x: (x1 + x2 + x3 + x4) / 4, y: (y1 + y2 + y3 + y4) / 4 }
}

test('pressing the next Top Moments row keeps the card and selects that row', async ({ extension, prepare }) => {
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  // Eight moments: Top Moments lists five, and the other three once unfolded.
  const offline = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-offline.json', import.meta.url), 'utf8'))
  const topMoments = Array.from({ length: 8 }, (_, index) => ({ ...offline.recap.topMoments[0], offsetSeconds: 1800 + index * 1200, score: 92 - index * 4 }))
  await extension.context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/fixturechan')) {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...offline, recap: { ...offline.recap, topMoments } }) })
    } else {
      await route.fallback()
    }
  })
  await extension.page.setViewportSize({ width: 1440, height: 900 })
  const page = extension.page
  await openTwitchChannel(page)
  const cdp = await extension.context.newCDPSession(page)
  const button = async (pattern: RegExp) => (await tree(cdp)).find(node => node.nodeName === 'BUTTON' && pattern.test(textOf(node)))
  await expect.poll(async () => Boolean(await button(/^Show \d+ more moments/))).toBe(true)
  // The list can exist before sidebar styles and late sections are mounted.
  // Stabilise only the Show more setup. Never wait between the two row picks.
  await expect.poll(async () => (await tree(cdp)).some(node => attr(node, 'id') === 'streamclone-pulse-root'
    && attr(node, 'data-streampulse-styles') === 'loaded' && attr(node, 'data-pulse-ready') !== undefined)).toBe(true)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  let more = await centerOf(cdp, (await button(/^Show \d+ more moments/))!)
  await expect.poll(async () => {
    const previous = more
    more = await centerOf(cdp, (await button(/^Show \d+ more moments/))!)
    return more.x === previous.x && more.y === previous.y
  }).toBe(true)
  await page.mouse.click(more.x, more.y)
  await expect.poll(async () => (await tree(cdp)).filter(isRow).length).toBeGreaterThan(5)
  const host = (await tree(cdp)).find(node => attr(node, 'id') === 'streamclone-pulse-root' && node.shadowRoots?.length)!
  const target = JSON.parse(readFileSync(join(EXTENSION_DIST_DIR, 'extension-target.json'), 'utf8')).target
  expect(host.shadowRoots?.[0].shadowRootType).toBe(target === 'development' ? 'open' : 'closed')

  const rows = async () => (await tree(cdp)).filter(isRow)
  // The Top Moments card's label: "Selected moment at …" once a row is picked.
  const label = async () => {
    const card = (await tree(cdp)).find(node => attr(node, 'data-selected-moment-card') === 'true')
    return card ? attr(card, 'aria-label') ?? null : null
  }

  const first = await centerOf(cdp, (await rows())[0]!)
  const closed = await centerOf(cdp, (await rows())[1]!, false)
  await page.mouse.click(first.x, first.y)
  await expect.poll(label).toMatch(/^Selected moment at /)
  const firstLabel = await label()

  // Measure the next row once the card above it has finished opening. Two
  // readings can match before the slide starts or between its frames, so the
  // row must have moved down and then stayed put for half a second.
  await page.waitForTimeout(400)
  let second = await centerOf(cdp, (await rows())[1]!)
  let still = Date.now()
  await expect.poll(async () => {
    const now = await centerOf(cdp, (await rows())[1]!, false)
    if (Math.abs(now.y - second.y) >= 0.5 || now.y < closed.y + 40) still = Date.now()
    second = now
    return Date.now() - still
  }, { intervals: [50] }).toBeGreaterThan(500)
  // A real press lasts a moment. Before the fix the card began closing on
  // pointerdown, the rows moved under the held pointer and the click was lost.
  // Observe only before and after: DevTools reads during the press would
  // change its timing.
  await page.mouse.move(second.x, second.y)
  await page.mouse.down()
  await page.waitForTimeout(120)
  await page.mouse.up()
  await expect.poll(async () => attr((await rows())[1]!, 'aria-pressed')).toBe('true')
  await expect.poll(label).not.toBe(firstLabel)
  expect(await label()).toMatch(/^Selected moment at /)
  expect(extension.context.pages()).toHaveLength(1)
  expect((await tree(cdp)).some(node => hasClass(node, 'pulse-bar-clip') || hasClass(node, 'pulse-snip'))).toBe(false)
})

for (const from of ['channel', 'replay', 'slow replay'] as const) {
test('Clip via VOD from ' + from + ' waits for the selected time and opens one editor, never on a normal replay visit', async ({ extension, prepare }) => {
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const { page, context } = extension
  const offline = JSON.parse(readFileSync(new URL('../fixtures/api/pulse-offline.json', import.meta.url), 'utf8'))
  offline.recap.topMoments = [{ ...offline.recap.topMoments[0], offsetSeconds: 1800 }]
  await context.route('https://api.streampulse.stream/v1/extension/pulse/channels/fixturechan*', route =>
    new URL(route.request().url()).pathname.endsWith('/fixturechan') ? route.fulfill({ json: offline }) : route.fallback())
  await page.setViewportSize({ width: 1440, height: 1800 })
  if (from !== 'channel') {
    await context.route('https://api.streampulse.stream/v1/extension/pulse/vods/**', route => route.fulfill({ json: {
      mode: 'vod', vodId: '2806037629', channelLogin: 'fixturechan', channelDisplayName: 'fixturechan', title: 'Sample replay',
      streamId: 'stream-fixture-prev', startedAt: '2026-07-10T12:00:00.000Z', durationSeconds: 3600,
      coverageStatus: 'ready', coverageMessage: 'Replay ready', fullAnalyticsUrl: 'https://streampulse.stream/analytics',
      timeline: { bucketSeconds: 60, points: Array.from({ length: 60 }, (_, i) => ({
        offsetSeconds: i * 60, chatPerMin: 15, emotesPerMin: i === 30 ? 120 : 5, viewers: 500,
      })) },
      topMoments: [{ offsetSeconds: 1800, label: 'Emote burst', reason: 'emote burst', score: 92, chatPerMin: 45, emotesPerMin: 120 }],
    } }))
    await openTwitchVod(page)
  } else await openTwitchChannel(page)
  const cdp = await context.newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const slow = from === 'slow replay'
  if (slow) {
    // A slow compositor can expose Clip's box long before the card reveals it.
    await cdp.send('Animation.enable')
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 })
  }
  await expect.poll(async () => (await tree(cdp)).some(n => attr(n, 'id') === 'streamclone-pulse-root'
    && attr(n, 'data-streampulse-styles') === 'loaded' && attr(n, 'data-pulse-ready') !== undefined)).toBe(true)
  const buttonCenter = async (name: string, is = (n: DomNode) => hasClass(n, name)) => {
    let previous: { x: number; y: number } | undefined
    await expect.poll(async () => {
      // Clip also has a pending span. A stationary button can still be behind
      // the card's clip path, where a real press would hit the reserve.
      const button = (await tree(cdp)).find(n => n.nodeName === 'BUTTON' && is(n))
      if (!button || attr(button, 'aria-disabled') === 'true' || attr(button, 'disabled') !== undefined) return false
      const point = await centerOf(cdp, button, !previous)
      const last = previous
      previous = point
      if (!last || Math.max(Math.abs(last.x - point.x), Math.abs(last.y - point.y)) >= 0.5) return false
      // The button fades in separately. Even a transparent button can receive a click.
      const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId: button.nodeId })
      if (computedStyle.some(style => style.name === 'opacity' && style.value === '0')) return false
      const hit = await cdp.send('DOM.getNodeForLocation', { x: Math.floor(point.x), y: Math.floor(point.y) })
      return flatten(button).some(node => node.backendNodeId === hit.backendNodeId)
    }, { message: `Waiting for ${name} to receive a mouse click`, intervals: [75] }).toBe(true)
    return previous!
  }
  const row = await buttonCenter('a moment row', isRow)
  await page.mouse.click(row.x, row.y)
  // Give Playwright a target before first navigation. Otherwise tabs.create
  // can reach the real host before the fixture route attaches.
  await extension.serviceWorker.evaluate(() => {
    const create = chrome.tabs.create.bind(chrome.tabs)
    chrome.tabs.create = (async (properties: chrome.tabs.CreateProperties) => {
      const tab = await create({ url: 'about:blank' })
      await new Promise(resolve => setTimeout(resolve, 500))
      return chrome.tabs.update(tab.id!, { url: properties.url })
    }) as typeof chrome.tabs.create
  })
  // An unrelated script can keep the document loading while the player runs.
  // If the handoff waits for idle, playback may already have passed the target.
  let release = () => {}
  const blocked = new Promise<void>(resolve => { release = resolve })
  if (slow) await context.route('https://www.twitch.tv/fixture-late.js', async route => {
    await blocked
    await route.fulfill({ contentType: 'text/javascript', body: '' })
  })
  await context.route('https://www.twitch.tv/videos/**', route => route.fulfill({
    contentType: 'text/html', body: '<div class="video-player"><video id="vod-video" width="640" height="360"></video></div>'
      + (slow ? '<script src="/fixture-late.js"></script>' : ''),
  }))
  const clip = await buttonCenter('pulse-sel-clip')
  const [replay] = await Promise.all([
    context.waitForEvent('page', { timeout: 9000 }),
    page.mouse.click(clip.x, clip.y),
  ])
  await expect(replay).toHaveURL('https://www.twitch.tv/videos/2806037629?t=30m0s')
  // Use the extension's isolated world for media properties. Page-world
  // getters on HTMLVideoElement are invisible to real content scripts.
  const player = async () => {
    await expect(replay.locator('#vod-video')).toHaveCount(1)
    await extension.serviceWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.twitch.tv/videos/2806037629?t=30m0s' })
      if (!tab?.id) throw new Error('Fixture tab missing')
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'ISOLATED', injectImmediately: true, func: () => {
        const v = document.querySelector<HTMLVideoElement>('#vod-video')!
        v.parentElement!.classList.add('video-player')
        Object.defineProperties(v, {
          duration: { get: () => 4500 }, readyState: { get: () => 4 }, currentTime: { get: () => Number(v.dataset.at || 0) },
        })
        const stale = document.createElement('button')
        stale.hidden = true
        stale.setAttribute('data-a-target', 'player-clip-button')
        stale.onclick = () => { v.dataset.presses = 'stale' }
        const unrelated = document.createElement('button')
        unrelated.setAttribute('aria-label', 'Clip settings')
        unrelated.onclick = () => { v.dataset.presses = 'wrong' }
        const collapsed = stale.cloneNode() as HTMLButtonElement
        collapsed.hidden = false
        collapsed.style.cssText = 'width:30px;height:0;padding:0;min-height:0;border:0;overflow:hidden'
        collapsed.onclick = () => { v.dataset.presses = 'collapsed' }
        v.parentElement!.append(stale, unrelated, collapsed)
        const button = document.createElement('button')
        button.setAttribute('aria-label', 'Clip (alt+x)')
        button.textContent = 'Clip'
        button.disabled = true
        button.onclick = () => {
          v.dataset.presses = (v.dataset.presses || '') + v.currentTime + ','
          const dialog = document.createElement('div')
          dialog.className = 'react-draggable'
          dialog.style.cssText = 'position:absolute;left:10px;top:20px;width:400px;height:250px'
          const title = document.createElement('input')
          title.placeholder = 'Add a title (required)'
          dialog.append(title)
          if (v.hasAttribute('data-late-editor')) setTimeout(() => document.body.append(dialog), 5500)
          else document.body.append(dialog)
        }
        v.parentElement!.append(button)
      } })
    })
  }
  await player()
  const clicks = () => replay.locator('#vod-video').getAttribute('data-presses')
  await replay.waitForTimeout(800)
  expect(await clicks()).toBeNull()
  await replay.locator('#vod-video').evaluate(v => v.setAttribute('data-at', '1800'))
  try {
    await expect(replay.getByRole('status').filter({ hasText: '0:30:00' })).toBeAttached({ timeout: 5000 })
    if (slow) expect(await replay.evaluate(() => document.readyState)).toBe('loading')
  } finally {
    release()
  }
  // Hold the real control disabled until the handoff has observed the correct time.
  await replay.waitForTimeout(450)
  if (slow) await replay.locator('#vod-video').evaluate(v => v.setAttribute('data-late-editor', ''))
  expect(await clicks()).toBeNull()
  await replay.getByRole('button', { name: 'Clip (alt+x)' }).evaluate(el => { (el as HTMLButtonElement).disabled = false })
  await expect.poll(clicks).toBe('1800,')
  const editor = replay.locator('.react-draggable')
  await expect(editor).toHaveAttribute('popover', 'manual')
  await expect.poll(() => editor.evaluate(el => {
    const b = el.getBoundingClientRect()
    return Math.max(Math.abs(b.x + b.width / 2 - innerWidth / 2), Math.abs(b.y + b.height / 2 - innerHeight / 2))
  })).toBeLessThanOrEqual(1)
  expect(await clicks()).toBe('1800,')
  await replay.reload()
  await player()
  await replay.getByRole('button', { name: 'Clip (alt+x)' }).evaluate(el => { (el as HTMLButtonElement).disabled = false })
  await replay.locator('#vod-video').evaluate(v => v.setAttribute('data-at', '1800'))
  await replay.waitForTimeout(850)
  expect(await clicks()).toBeNull()
  await expect(editor).toHaveCount(0)
})
}

test('replay keeps the target, legend, reaction counts, hover and actions usable in narrow sidebars', async ({ extension, prepare }) => {
  const { context, page } = extension
  await prepare({ scenario: 'vod-ready', twitchKind: 'vod', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const topEmotes = Array.from({ length: 7 }, (_, i) => ({
    name: 'Wave' + i, count: 36 - i, id: String(101 + i), provider: 'twitch',
    imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/' + (101 + i) + '/default/dark/1.0',
  }))
  await context.route('https://static-cdn.jtvnw.net/emoticons/v2/**', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#00e1d2"/></svg>',
  }))
  await context.route('https://api.streampulse.stream/v1/extension/pulse/vods/**', route => route.fulfill({ json: {
    mode: 'vod', vodId: '2806037629', channelLogin: 'fixturechan', channelDisplayName: 'fixturechan', title: 'Sample replay',
    streamId: 'stream-fixture-prev', startedAt: '2026-07-10T12:00:00.000Z', durationSeconds: 10800,
    coverageStatus: 'ready', coverageMessage: 'Replay ready', fullAnalyticsUrl: 'https://streampulse.stream/analytics',
    timeline: { bucketSeconds: 60, points: Array.from({ length: 180 }, (_, i) => ({
      offsetSeconds: i * 60, chatPerMin: 55, emotesPerMin: i === 90 ? 255 : 5, viewers: 500 + i,
      topEmotes: i === 90 ? topEmotes.slice(0, 3) : [],
    })) },
    topMoments: [{ offsetSeconds: 5400, label: 'Emote spike', reason: 'seventv_spike', score: 92, chatPerMin: 55,
      emotesPerMin: 255, topEmotes: topEmotes.slice(0, 6) }],
    games: [{ gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 10800 }], topEmotes,
  } }))
  await page.setViewportSize({ width: 1440, height: 1300 })
  await openTwitchVod(page)
  const cdp = await context.newCDPSession(page)
  const find = async (name: string) => (await tree(cdp)).find(n => hasClass(n, name))
  const rect = async (n: DomNode) => {
    // Later DOM.getDocument snapshots renumber the front-end node ids.
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: n.backendNodeId })
    const [left, top, right, , , bottom] = model.border
    return { left, top, right, bottom }
  }
  await expect.poll(async () => !!await find('pulse-next-t'), { timeout: 16000 }).toBe(true)
  const setWidth = async (px: number) => {
    await page.evaluate(px => {
      const column = document.querySelector<HTMLElement>('.channel-root__right-column')!
      column.style.width = column.style.minWidth = px + 'px'
      column.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')!.style.minWidth = '0'
    }, px)
    await page.waitForTimeout(400)
  }
  const inside = async (outer: DomNode, inner: DomNode) => {
    // A pair of getBoxModel calls can straddle an animation frame. Compare
    // both boxes in one snapshot, including the store build's closed root.
    const { documents: [doc] } = await cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: [] })
    const bounds = (node: DomNode) => {
      const index = doc.nodes.backendNodeId.indexOf(node.backendNodeId)
      const box = doc.layout.nodeIndex.indexOf(index)
      expect(box, 'expected a rendered element').toBeGreaterThanOrEqual(0)
      const [left, top, width, height] = doc.layout.bounds[box]
      return { left, top, right: left + width, bottom: top + height }
    }
    const a = bounds(outer), b = bounds(inner)
    expect(b.left).toBeGreaterThanOrEqual(a.left - 1)
    expect(b.right).toBeLessThanOrEqual(a.right + 1)
    expect(b.top).toBeGreaterThanOrEqual(a.top - 1)
    expect(b.bottom).toBeLessThanOrEqual(a.bottom + 1)
  }
  const widths = [340, 272, 260, 218]
  for (const w of widths) {
    await setWidth(w)
    const next = (await find('pulse-next-t'))!
    expect(textOf(next)).toMatch(/Next moment 1:29:55/)
    await inside(next, flatten(next).find(n => n.nodeName === 'B')!)
    const keys = (await tree(cdp)).filter(n => hasClass(n, 'pulse-lgk'))
    expect(keys).toHaveLength(3)
    for (const key of keys) await inside((await find('pulse-lg-k'))!, key)
    const section = (await tree(cdp)).find(n => hasClass(n, 'pulse-section-card') && flatten(n).some(c => hasClass(c, 'pulse-tm-controls')))!
    await inside(section, (await find('pulse-my-moments-link'))!)
  }
  const row = (await tree(cdp)).find(isRow)!
  const pt = await centerOf(cdp, row)
  await page.mouse.click(pt.x, pt.y)
  await expect.poll(async () => !!await find('pulse-sel-clip')).toBe(true)
  for (const w of widths) {
    await setWidth(w)
    const card = (await find('pulse-sel'))!
    const rows = flatten(card).filter(n => hasClass(n, 'pulse-sel-item'))
    // The card lists the minute's top 3 (held pick, 14 Dec); the minute itself carries 6.
    expect(rows.map(n => attr(n, 'data-emote-name'))).toEqual(topEmotes.slice(0, 3).map(e => e.name))
    for (const row of rows) await inside(card, row)
    for (const name of ['pulse-sel-clip', 'pulse-sel-primary', 'pulse-card-bookmark']) await inside(card, (await find(name))!)
    // The card's own caption: the recap's pictures above it carry the same class.
    const close = await find('pulse-sel-close'), caption = flatten(card).find(n => hasClass(n, 'pmf-chip'))
    if (close && caption) expect((await rect(caption)).right).toBeLessThanOrEqual((await rect(close)).left)
  }
  const wrap = flatten((await find('pulse-sel-item'))!).find(n => hasClass(n, 'pulse-emote-hover-wrap'))!
  const p = await centerOf(cdp, wrap)
  await page.mouse.move(p.x, p.y)
  await expect.poll(async () => (await tree(cdp)).some(n => attr(n, 'data-tooltip-open') === 'true')).toBe(true)
  const tip = (await tree(cdp)).find(n => attr(n, 'data-emote-tooltip') === 'true' && attr(n, 'aria-hidden') === 'false')!
  expect(textOf(tip)).toContain('Wave0')
  expect(textOf(tip)).toContain('36 uses')
})
