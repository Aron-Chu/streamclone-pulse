// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { LivePollPhase } from '../src/content/livePoll.ts'
import { openTally, tallyMoments, useNewMoments } from '../src/ui/newMoments.ts'
import { getNewMomentsMark, setNewMomentsMark, type NewMomentsMark } from '../src/shared/storage.ts'
import { CollapsedPill } from '../src/ui/CollapsedPill.tsx'
import { shadowStyles } from '../src/ui/theme.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * "2 new" on the pill and the Mini dock: moments Pulse saw on a live channel
 * since it was last open, from the points the live poll already fetched.
 */

function at(offsetSeconds: number): LiveHeatPoint {
  return {
    minuteTs: new Date(Date.UTC(2026, 10, 22, 12) + offsetSeconds * 1000).toISOString(),
    offsetSeconds,
    score: 50,
    estimated: false,
    reason: 'chat_spike',
    reasonLabel: 'Chat spike',
    chatCount: 10,
    emoteCount: 1,
    topEmotes: [],
    collecting: false,
  }
}

describe('counting moments', () => {
  it('counts each moment after the last open once, however many polls list it', () => {
    const tally = openTally([at(3600)], 3600)
    expect(tally.count).toBe(0)
    expect(tallyMoments(tally, [at(3600), at(3780)])).toBe(1)
    expect(tallyMoments(tally, [at(3600), at(3780)])).toBe(1)
    expect(tallyMoments(tally, [at(3780), at(3600), at(3960)])).toBe(2)
  })

  it('does not count a refined peak again when its minute moves', () => {
    const tally = openTally([at(3600)], 3600)
    expect(tallyMoments(tally, [at(3600), at(3780)])).toBe(1)
    // The same moment, refined a minute later, then again: still one.
    expect(tallyMoments(tally, [at(3600), at(3840)])).toBe(1)
    expect(tallyMoments(tally, [at(3600), at(3900)])).toBe(1)
    // A peak more than the panel's 90 s match away is its own moment.
    expect(tallyMoments(tally, [at(3600), at(3900), at(4020)])).toBe(2)
  })

  it('does not count a moment from before the last open that shows up late', () => {
    const tally = openTally([at(3600)], 3700)
    expect(tallyMoments(tally, [at(1200), at(3600), at(3690)])).toBe(0)
    expect(tallyMoments(tally, [at(1200), at(3600), at(3900)])).toBe(1)
  })
})

type Store = Record<string, unknown>
let stored: Store
let writes: Store[]

function stubChrome(): void {
  const local = {
    get: vi.fn(async (key: string) => (key in stored ? { [key]: structuredClone(stored[key]) } : {})),
    set: vi.fn(async (items: Store) => { writes.push(structuredClone(items)); Object.assign(stored, structuredClone(items)) }),
  }
  vi.stubGlobal('chrome', { runtime: { id: 'test' }, storage: { local } })
}

function mark(login: string): NewMomentsMark | undefined {
  return (stored.pulseNewMoments as Record<string, NewMomentsMark> | undefined)?.[login]
}

function fakePoll(phase: LivePollPhase = 'scheduled') {
  let snapshot = { phase }
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => snapshot as never,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set(next: LivePollPhase) { snapshot = { phase: next }; act(() => listeners.forEach(listener => listener())) },
  }
}

type HookArgs = Parameters<typeof useNewMoments>[0]

function Harness(props: HookArgs) {
  const count = useNewMoments(props)
  return <output>{count === null ? 'none' : String(count)}</output>
}

describe('new moments since Pulse was last open', () => {
  let host: HTMLDivElement
  let root: Root
  let poll: ReturnType<typeof fakePoll>
  let props: HookArgs

  beforeEach(() => {
    stored = {}
    writes = []
    stubChrome()
    poll = fakePoll()
    props = {
      login: 'FixtureChan',
      streamId: 'stream-a',
      points: [at(3600)],
      currentOffsetSeconds: 3600,
      active: true,
      open: false,
      autoUpdate: true,
      livePollStore: poll,
    }
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  async function render(next: Partial<HookArgs> = {}): Promise<string> {
    props = { ...props, ...next }
    await act(async () => { root.render(<Harness {...props} />) })
    await flush()
    return host.textContent ?? ''
  }

  /** Let a stored mark load, or a save land. */
  async function flush(): Promise<void> {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  }

  it('starts at nothing new on a channel it has no mark for, saves that, then counts new peaks once', async () => {
    expect(await render()).toBe('0')
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-a', lastSeenOffsetSeconds: 3600 })
    expect(await render({ points: [at(3600), at(3780)], currentOffsetSeconds: 3800 })).toBe('1')
    // A refined peak is the same moment.
    expect(await render({ points: [at(3600), at(3840)], currentOffsetSeconds: 3860 })).toBe('1')
    expect(await render({ points: [at(3600), at(3840), at(3990)], currentOffsetSeconds: 4000 })).toBe('2')
  })

  it('starts over when Pulse opens, and counts again from there after it closes', async () => {
    await render()
    expect(await render({ points: [at(3600), at(3780), at(3960)], currentOffsetSeconds: 4000 })).toBe('2')
    const before = mark('fixturechan')!.lastOpenedAtMs
    expect(await render({ open: true })).toBe('none')
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-a', lastSeenOffsetSeconds: 4000 })
    expect(mark('fixturechan')!.lastOpenedAtMs).toBeGreaterThanOrEqual(before)
    // Polls while open write nothing; closing saves what was last seen.
    const written = writes.length
    expect(await render({ points: [at(3600), at(3780), at(3960)], currentOffsetSeconds: 4010 })).toBe('none')
    expect(writes).toHaveLength(written)
    expect(await render({ open: false })).toBe('0')
    expect(writes).toHaveLength(written + 1)
    expect(mark('fixturechan')!.lastSeenOffsetSeconds).toBe(4010)
    expect(await render({ points: [at(3600), at(3780), at(3960), at(4140)], currentOffsetSeconds: 4150 })).toBe('1')
  })

  it('saves the mark on every open, not just the first, so leaving with Pulse open keeps it', async () => {
    await render()
    await render({ open: true })
    await render({ open: false })
    expect(await render({ points: [at(3600), at(3780)], currentOffsetSeconds: 3800 })).toBe('1')
    expect(await render({ open: true })).toBe('none')
    // Saved on this second open, before any close.
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-a', lastSeenOffsetSeconds: 3800 })

    // The page leaves while Pulse is open; the next visit loads collapsed.
    act(() => root.unmount())
    root = createRoot(host)
    expect(await render({ open: false })).toBe('0')

    // And the plain path: open, close, a new moment, open again, close, reload.
    expect(await render({ points: [at(3600), at(3780), at(3960)], currentOffsetSeconds: 4000 })).toBe('1')
    await render({ open: true })
    await render({ open: false })
    act(() => root.unmount())
    root = createRoot(host)
    expect(await render()).toBe('0')
  })

  it('starts over on a new broadcast', async () => {
    await render()
    expect(await render({ points: [at(3600), at(3780)], currentOffsetSeconds: 3800 })).toBe('1')
    expect(await render({ streamId: 'stream-b', points: [at(120)], currentOffsetSeconds: 200 })).toBe('0')
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-b', lastSeenOffsetSeconds: 200 })
    expect(await render({ points: [at(120), at(400)], currentOffsetSeconds: 420 })).toBe('1')
  })

  it('hides the count after a poll is skipped, until Pulse opens again, and keeps it hidden across a reload', async () => {
    poll = fakePoll('paused')
    // The poll starts paused before its settings load; that is not a skipped poll.
    expect(await render({ livePollStore: poll })).toBe('0')
    poll.set('scheduled')
    expect(await render({ points: [at(3600), at(3780)] })).toBe('1')
    // Tab hidden: the poll goes idle.
    poll.set('idle')
    expect(host.textContent).toBe('none')
    await flush()
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-a', lastSeenOffsetSeconds: null })
    poll.set('scheduled')
    expect(await render({ points: [at(3600), at(3780), at(3960)] })).toBe('none')

    // A reload of the same broadcast stays hidden.
    act(() => root.unmount())
    root = createRoot(host)
    expect(await render()).toBe('none')

    // Opening Pulse brings the count back from zero.
    expect(await render({ open: true })).toBe('none')
    expect(await render({ open: false })).toBe('0')
    expect(mark('fixturechan')!.lastSeenOffsetSeconds).toBe(3960)
  })

  it('treats a retry as still polling', async () => {
    await render()
    poll.set('retrying')
    expect(await render({ points: [at(3600), at(3780)] })).toBe('1')
  })

  it('hides the count while auto-update is off, until Pulse opens again', async () => {
    await render()
    expect(await render({ points: [at(3600), at(3780)] })).toBe('1')
    expect(await render({ autoUpdate: false })).toBe('none')
    expect(mark('fixturechan')!.lastSeenOffsetSeconds).toBeNull()
    expect(await render({ autoUpdate: true, points: [at(3600), at(3780), at(3960)] })).toBe('none')
    await render({ open: true })
    expect(await render({ open: false })).toBe('0')
  })

  it('picks up after a reload from where Pulse was last open on this broadcast', async () => {
    stored.pulseNewMoments = { fixturechan: { streamId: 'stream-a', lastSeenOffsetSeconds: 3600, lastOpenedAtMs: 5 } }
    expect(await render({ points: [at(3000), at(3600), at(3780), at(3960)], currentOffsetSeconds: 4000 })).toBe('2')
    expect(writes).toEqual([])
  })

  it('starts over after a reload onto a different broadcast', async () => {
    stored.pulseNewMoments = { fixturechan: { streamId: 'stream-old', lastSeenOffsetSeconds: 9000, lastOpenedAtMs: 5 } }
    expect(await render({ points: [at(3600), at(3780)], currentOffsetSeconds: 3800 })).toBe('0')
    expect(mark('fixturechan')).toMatchObject({ streamId: 'stream-a', lastSeenOffsetSeconds: 3800 })
  })

  it('shows nothing and stores nothing on a replay, or a live channel Pulse does not chart in full', async () => {
    expect(await render({ active: false, points: [at(3600), at(3780)] })).toBe('none')
    expect(await render({ active: false, points: [at(3600), at(3780), at(3960)] })).toBe('none')
    expect(writes).toEqual([])
    expect(await render({ active: true, streamId: null })).toBe('none')
    expect(writes).toEqual([])
  })

  it('remembers about 50 channels, dropping the one opened longest ago', async () => {
    for (let i = 1; i <= 50; i += 1) {
      await setNewMomentsMark(`chan${i}`, { streamId: `s${i}`, lastSeenOffsetSeconds: i, lastOpenedAtMs: i })
    }
    expect(Object.keys(stored.pulseNewMoments as object)).toHaveLength(50)
    await setNewMomentsMark('chan7', { streamId: 's7', lastSeenOffsetSeconds: 70, lastOpenedAtMs: 70 })
    expect(Object.keys(stored.pulseNewMoments as object)).toHaveLength(50)
    await setNewMomentsMark('newchan', { streamId: 'n', lastSeenOffsetSeconds: null, lastOpenedAtMs: 100 })
    // A private window shares this storage with the normal one, so nothing watched there is saved (audit 2 Dec).
    const chromeApi = (globalThis as unknown as { chrome: { extension?: { inIncognitoContext: boolean } } }).chrome
    chromeApi.extension = { inIncognitoContext: true }
    await setNewMomentsMark('privatechan', { streamId: 'p', lastSeenOffsetSeconds: 1, lastOpenedAtMs: 200 })
    expect(await getNewMomentsMark('privatechan')).toBeNull()
    delete chromeApi.extension
    const kept = Object.keys(stored.pulseNewMoments as object)
    expect(kept).toHaveLength(50)
    expect(kept).not.toContain('chan1')
    expect(kept).toContain('chan7')
    expect(await getNewMomentsMark('newchan')).toEqual({ streamId: 'n', lastSeenOffsetSeconds: null, lastOpenedAtMs: 100 })
    expect(await getNewMomentsMark('chan1')).toBeNull()
  })
})

describe('the collapsed pill', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  function pill(newCount?: number | null): HTMLButtonElement {
    act(() => root.render(<CollapsedPill tracking onOpen={() => undefined} newCount={newCount} />))
    return host.querySelector('button')!
  }

  it('says "Pulse" and a small count, and names the count', () => {
    const button = pill(2)
    expect(button.textContent).toBe('Pulse2 new')
    expect(button.querySelector('.pulse-new-count')?.textContent).toBe('2 new')
    expect(button.getAttribute('aria-label')).toBe('Open Pulse panel, 2 new moments')
    expect(pill(1).getAttribute('aria-label')).toBe('Open Pulse panel, 1 new moment')
  })

  it('shows just "Pulse" with nothing new', () => {
    for (const count of [0, null, undefined]) {
      const button = pill(count)
      expect(button.textContent).toBe('Pulse')
      expect(button.getAttribute('aria-label')).toBe('Open Pulse panel')
    }
  })

  it('has a steady live dot', () => {
    const button = pill(null)
    expect(button.querySelector('i[data-live]')).not.toBeNull()
    const rules = shadowStyles.match(/\.pulse-collapsed-pill > i[^{]*\{[^}]*\}/g) ?? []
    expect(rules).toHaveLength(2)
    expect(rules.join()).not.toContain('animation')
  })
})

describe('motion', () => {
  it('no longer loops the live dot', () => {
    expect(shadowStyles).not.toContain('.pulse-live-dot')
    expect(shadowStyles).not.toContain('live-ping')
    expect(shadowStyles).not.toContain('pulse-status-dot')
    const dotRules = shadowStyles.match(/\.pulse-mini-dot[^{]*\{[^}]*\}/g) ?? []
    expect(dotRules.length).toBeGreaterThan(0)
    for (const rule of dotRules) expect(rule).not.toContain('animation')
  })

  it('rings the whole card on keyboard focus, once, and eases the chip hover', () => {
    expect(shadowStyles).toMatch(/\.pulse-mini-dock:has\(> \.pulse-mini-dock-main:focus-visible\) \{\s*outline: 2px solid [^;]+;\s*outline-offset: -2px;/)
    expect(shadowStyles).toContain('.pulse-mini-dock > .pulse-mini-dock-main:focus-visible { outline: none; }')
    expect(shadowStyles).toMatch(/\.pulse-mini-dock \.pulse-mini-chip \{[^}]*transition: border-color 0\.15s ease, background 0\.15s ease;/)
  })

  it('fades a changed count in once, briefly', () => {
    const rule = shadowStyles.match(/\.pulse-new-count \{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('animation: tab-fade 200ms ease-out;')
    expect(rule).not.toContain('infinite')
  })
})
