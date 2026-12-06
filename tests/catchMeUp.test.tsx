// @vitest-environment jsdom
// The Catch me up script, which the recap no longer mounts (Replay uses live's
// blocks). Its worker injection and build stay until they are retired.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk, type ChunkScripting } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { peakMinute } from '../src/content/catchMeUpStory.ts'
import type { CatchMeUpModel } from '../src/shared/catchMeUpContract.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { contentScriptModules } from './helpers/contentGraph.ts'

// The worker injects every on-request script through one helper (src/background/injectChunk.ts).
const injectCatchMeUp = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'CATCH_ME_UP_SCRIPT')
const CATCH_ME_UP_SCRIPT_FILE = HOSTED_CHUNK_FILES.CATCH_ME_UP_SCRIPT

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tab = { id: 42 } as chrome.tabs.Tab

function model(fields: Partial<CatchMeUpModel> = {}): CatchMeUpModel {
  return {
    rollups: [],
    durationSeconds: 3 * 3600,
    peakChatPerMin: 480,
    summary: { vodId: null, title: null, games: [] },
    ...fields,
  }
}

const cover = 'https://static-cdn.jtvnw.net/cf_vods/abc/thumb/thumb0-640x360.jpg'

/** The frames script, answering Twitch's cover and title of a VOD with `pictures`. */
function framesWith(pictures: { title?: string | null; cover?: string | null } | null) {
  const vod = vi.fn(async () => (pictures ? { sheets: [], cols: 0, rows: 0, count: 0, interval: 0, ...pictures } : null))
  globalThis.__pulseMomentFrames = { start: vi.fn(), keep: vi.fn(), mount: vi.fn(() => () => undefined), vod: vod as never }
  return vod
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) await Promise.resolve()
}

describe('Catch me up story', () => {
  it('finds the minute with the most chat, the first of a tie', () => {
    const rollups = Array.from({ length: 120 }, (_, minute) => ({ offsetSeconds: minute * 60, chatCount: minute === 70 || minute === 90 ? 50 : 5 }))
    expect(peakMinute(rollups, 7200)).toEqual({ offsetSeconds: 70 * 60, chatCount: 50 })
    expect(peakMinute([{ offsetSeconds: 60, chatCount: 0 }], 120)).toBeNull()
    expect(peakMinute([], 7200)).toBeNull()
  })

  it('names no peak minute when the minutes cover only part of the stream', () => {
    const minutes = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => ({ offsetSeconds: (from + index) * 60, chatCount: 10 + index }))
    // The first four hours of a 5h10m stream, as a capped history can hold.
    expect(peakMinute(minutes(0, 239), 18_598)).toBeNull()
    // The last hour only, as a live window holds.
    expect(peakMinute(minutes(180, 240), 14_400)).toBeNull()
    expect(peakMinute(minutes(1, 239), 14_400)).toEqual({ offsetSeconds: 238 * 60, chatCount: 247 })
  })
})

describe('Catch me up script', () => {
  it('injects the fixed script into the sender’s tab and frame, in the isolated world', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(await injectCatchMeUp({ executeScript }, { id: 'ext', frameId: 3, tab })).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 42, frameIds: [3] }, world: 'ISOLATED', files: ['content/catch-me-up.js'] })
    expect(CATCH_ME_UP_SCRIPT_FILE).toBe('content/catch-me-up.js')
  })

  it('injects nothing without a tab, and reports a failed injection instead of throwing', async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error('Cannot access contents of the page'))
    expect(await injectCatchMeUp({ executeScript }, { id: 'ext' })).toBe(false)
    expect(executeScript).not.toHaveBeenCalled()
    expect(await injectCatchMeUp({ executeScript }, { id: 'ext', frameId: 0, tab })).toBe(false)
  })

  it('takes no file, tab or frame from the caller', () => {
    expect(parseBackgroundRequest({ type: 'CATCH_ME_UP_SCRIPT' })).toEqual({ type: 'CATCH_ME_UP_SCRIPT' })
    for (const extra of [{ files: ['evil.js'] }, { tabId: 1 }, { frameId: 3 }, { world: 'MAIN' }]) {
      expect(parseBackgroundRequest({ type: 'CATCH_ME_UP_SCRIPT', ...extra })).toBeNull()
    }
    expect(MESSAGE_SENDER_SCOPE.CATCH_ME_UP_SCRIPT).toBe('twitch-any')
  })

  it('the content script no longer reaches the summary', () => {
    const graph = contentScriptModules()
    expect(graph.filter(file => /catchMeUp/.test(file))).toEqual([])
  })

  it('in a build, the Catch me up script is self-contained and twitch.js neither carries nor asks for it', () => {
    const contentBundle = resolve(root, 'dist/content/twitch.js')
    // Unit tests run before `npm run build` in CI; with no build there is nothing to inspect.
    if (!existsSync(contentBundle)) return
    const blockBundle = resolve(root, 'dist/content/catch-me-up.js')
    expect(existsSync(blockBundle), 'dist/content/catch-me-up.js is missing from a build that has twitch.js').toBe(true)
    const content = readFileSync(contentBundle, 'utf8')
    const block = readFileSync(blockBundle, 'utf8')
    for (const marker of ['Select this minute on the chart', 'pcu-sum-cover']) {
      expect(content.includes(marker), `twitch.js must not contain ${marker}`).toBe(false)
      expect(block.includes(marker), `catch-me-up.js must contain ${marker}`).toBe(true)
    }
    expect(content).not.toContain('CATCH_ME_UP_SCRIPT')
    expect(content).not.toContain('Biggest spike')
    expect(block).not.toMatch(/\bimport\s*\(|\bfrom\s*['"]|chunks\//)
  })
})

describe('Catch me up summary', () => {
  beforeAll(async () => {
    await import('../src/content/catchMeUp.ts')
  })
  afterEach(() => {
    globalThis.__pulseMomentFrames = undefined
    document.body.replaceChildren()
  })

  const host = () => {
    const element = document.createElement('div')
    document.body.append(element)
    return element
  }

  it('shows the peak alone when that is all it knows, and draws nothing with nothing to say', () => {
    const element = host()
    const block = globalThis.__pulseCatchMeUp!.mount(element, model(), { minute: vi.fn() })!
    // Minutes that do not cover the stream give the recap's peak, with no minute to select.
    expect(element.querySelector('.pcu-sum')!.textContent).toBe('Peak 480 chat/min')
    expect(element.querySelector('.pcu-sum-link, .pcu-sum-cover')).toBeNull()
    // Only the summary: none of the best three, Watch best or More.
    expect(element.querySelector('.pcu-rank, .pcu-mini, .pcu-tile, .pcu-btn, .pcu-more')).toBeNull()
    block.remove()
    expect(element.childElementCount).toBe(0)

    const empty = host()
    expect(globalThis.__pulseCatchMeUp!.mount(empty, model({ peakChatPerMin: 0 }), { minute: vi.fn() })).toBeNull()
    expect(empty.childElementCount).toBe(0)
  })

  it("sums the stream up with Twitch's cover and title, the games in order and a peak that selects its minute", async () => {
    const vod = framesWith({ title: 'GAMING TIME', cover })
    const rollups = Array.from({ length: 180 }, (_, minute) => ({ offsetSeconds: minute * 60, chatCount: minute === 154 ? 903 : 40 }))
    const summary = { vodId: '2905053845', title: null, games: ['Just Chatting', 'Minecraft'] }
    const minute = vi.fn()
    const element = host()
    const block = globalThis.__pulseCatchMeUp!.mount(element, model({ rollups, durationSeconds: 10_800 + 33, summary }), { minute })!
    expect(vod).toHaveBeenCalledWith({ vodId: '2905053845' })
    // The cover's place is kept while Twitch answers; the title waits for it.
    const place = element.querySelector('.pcu-sum-cover')!
    // The stream's length, a duration, not a point on its clock (K1 is for points), written as
    // the recap header beside it writes it: whole minutes, so 3:00:33 is '3h 0m'.
    expect(place.textContent).toBe('3h 0m')
    expect(element.querySelector<HTMLElement>('.pcu-sum-title')!.hidden).toBe(true)
    await settle()
    expect(place.querySelector('img')!.getAttribute('src')).toBe(cover)
    const title = element.querySelector<HTMLElement>('.pcu-sum-title')!
    expect([title.hidden, title.textContent]).toEqual([false, 'GAMING TIME'])
    expect(element.querySelector('.pcu-sum-games')!.textContent).toBe('Just Chatting → Minecraft')
    const peak = element.querySelector<HTMLButtonElement>('.pcu-sum-link')!
    expect(peak.parentElement!.textContent).toBe('Peak 903 chat/min at 2:34:00')
    peak.click()
    expect(minute).toHaveBeenCalledWith(154 * 60)
    block.remove()
    expect(element.childElementCount).toBe(0)
  })

  it("shows a title the recap knows at once, keeps it over Twitch's, and drops a cover Twitch does not have or cannot load", async () => {
    framesWith({ title: 'Twitch title', cover: null })
    const element = host()
    globalThis.__pulseCatchMeUp!.mount(element, model({ summary: { vodId: '1', title: 'Stream title', games: [] } }), { minute: vi.fn() })
    const title = element.querySelector<HTMLElement>('.pcu-sum-title')!
    expect([title.hidden, title.textContent]).toEqual([false, 'Stream title'])
    await settle()
    expect(title.textContent).toBe('Stream title')
    expect(element.querySelector('.pcu-sum-cover')).toBeNull()

    framesWith({ title: null, cover })
    const broken = host()
    globalThis.__pulseCatchMeUp!.mount(broken, model({ summary: { vodId: '2', title: null, games: [] } }), { minute: vi.fn() })
    await settle()
    broken.querySelector('.pcu-sum-cover img')!.dispatchEvent(new Event('error'))
    expect(broken.querySelector('.pcu-sum-cover')).toBeNull()
  })

  it('asks for no cover with Moment pictures off or no VOD', () => {
    const element = host()
    globalThis.__pulseCatchMeUp!.mount(element, model({ summary: { vodId: '2905053845', title: null, games: ['Just Chatting'] } }), { minute: vi.fn() })
    expect(element.querySelector('.pcu-sum-cover')).toBeNull()
    const vod = framesWith(null)
    globalThis.__pulseCatchMeUp!.mount(host(), model({ summary: { vodId: null, title: null, games: ['Just Chatting'] } }), { minute: vi.fn() })
    expect(vod).not.toHaveBeenCalled()
  })
})
