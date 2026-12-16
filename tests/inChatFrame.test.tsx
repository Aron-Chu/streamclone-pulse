// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHAT_BADGES_STYLE_ID } from '../src/content/chatBadgeDom.ts'
import { CHAT_BADGE_CONSENT_COPY, CHAT_BADGE_COPY, IN_CHAT_COPY, SupporterChatBadgeControls, type SeenInChatLook } from '../src/options/SupporterChatBadgeControls.tsx'
import type { ChatBadgeSnapshot } from '../src/shared/chatBadges.ts'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import { DEFAULT_SUPPORTER_PAINT } from '../src/shared/supporterPaint.ts'
import { InChatFrame } from '../src/windowFrame/InChatFramePage.tsx'
import { frameFullyInView, VISIBILITY_DELAY_MS, VISIBLE_FOR_MS, watchFrameVisibility } from '../src/windowFrame/visibilityGuard.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A stand-in for the browser's IntersectionObserver v2: each test says what it reports. */
class FakeObserver {
  static made: FakeObserver[] = []
  static next: Partial<IntersectionObserverEntry & { isVisible: boolean }> | null = { isVisible: true, intersectionRatio: 1 }
  observed: Element[] = []
  disconnected = false
  constructor(public report: IntersectionObserverCallback, public options: IntersectionObserverInit & { trackVisibility?: boolean; delay?: number }) {
    FakeObserver.made.push(this)
  }
  observe(target: Element) {
    this.observed.push(target)
    // A new observer reports once straight away, as the browser's does.
    const entry = FakeObserver.next
    if (entry) queueMicrotask(() => this.send(entry))
  }
  send(entry: Partial<IntersectionObserverEntry & { isVisible: boolean }>) {
    if (!this.disconnected) this.report([entry as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
  disconnect() { this.disconnected = true }
}

function stubObserver() {
  FakeObserver.made = []
  FakeObserver.next = { isVisible: true, intersectionRatio: 1 }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); document.body.innerHTML = '' })

describe('the In chat visibility guard (IntersectionObserver v2)', () => {
  it('asks the browser for v2 visibility, at least 100 ms apart, over the whole page', async () => {
    stubObserver()
    expect(await frameFullyInView()).toBe(true)
    const [observer] = FakeObserver.made
    expect(observer.options.trackVisibility).toBe(true)
    expect(observer.options.delay).toBeGreaterThanOrEqual(100)
    expect(VISIBILITY_DELAY_MS).toBeGreaterThanOrEqual(100)
    expect(observer.options.threshold).toEqual([0.99, 1])
    expect(observer.observed).toEqual([document.documentElement])
    expect(observer.disconnected).toBe(true)
  })

  it('refuses a covered, see-through or partly hidden page, and a browser without v2', async () => {
    stubObserver()
    for (const entry of [{ isVisible: false, intersectionRatio: 1 }, { intersectionRatio: 1 }, { isVisible: true, intersectionRatio: 0.9 }]) {
      FakeObserver.next = entry
      expect(await frameFullyInView(), JSON.stringify(entry)).toBe(false)
    }
    vi.stubGlobal('IntersectionObserver', undefined)
    expect(await frameFullyInView()).toBe(false)
    vi.stubGlobal('IntersectionObserver', class { constructor() { throw new TypeError('delay') } })
    expect(await frameFullyInView()).toBe(false)
  })

  it('refuses when the browser never reports in time (a frame that is not drawn)', async () => {
    vi.useFakeTimers()
    stubObserver()
    FakeObserver.next = null
    const answer = frameFullyInView(document.documentElement, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await answer).toBe(false)
    expect(FakeObserver.made[0].disconnected).toBe(true)
  })

  it('at a press, needs the page reported in view without a break for the last half second, then again just after', async () => {
    stubObserver()
    let now = 1000
    const watch = watchFrameVisibility(document.documentElement, () => now)
    await flush()
    // Reported in view only just now: a decoy could have gone just before the press.
    expect(await watch.inView()).toBe(false)
    now += VISIBLE_FOR_MS
    expect(await watch.inView()).toBe(true)
    // A report of a cover resets the clock, even after the cover goes again.
    const [watcher] = FakeObserver.made
    watcher.send({ isVisible: false, intersectionRatio: 1 })
    expect(await watch.inView()).toBe(false)
    watcher.send({ isVisible: true, intersectionRatio: 1 })
    now += VISIBLE_FOR_MS - 1
    expect(await watch.inView()).toBe(false)
    now += 1
    expect(await watch.inView()).toBe(true)
    // In view before the press, covered in the fresh report after it: refused.
    FakeObserver.next = { isVisible: false, intersectionRatio: 1 }
    expect(await watch.inView()).toBe(false)
    watch.stop()
    expect(watcher.disconnected).toBe(true)
  })

  it('a browser without v2 never confirms a press', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    let now = 0
    const watch = watchFrameVisibility(document.documentElement, () => now)
    now += 10_000
    expect(await watch.inView()).toBe(false)
    watch.stop()
  })
})

const LOOK: SeenInChatLook = { finish: 'halo', paint: DEFAULT_SUPPORTER_PAINT, tenure: '6m' }
const member = (chatBadge: ChatBadgeSnapshot): SupporterEntitlement =>
  ({ state: 'ready', status: 'active', supportPeriods: 7, features: ['supporter.banner.v1', 'supporter.finish.v1'], accountKind: 'installation', chatBadge }) as SupporterEntitlement

function stubWorker(replies: Record<string, unknown> = {}) {
  const sendMessage = vi.fn(async (message: { type: string; action?: string }) => {
    const key = `${message.type}:${message.action ?? ''}`
    if (key in replies) return replies[key]
    if (key === 'SUPPORTER_CHAT_BADGE:status') return { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: true, keysPinned: true }
    if (key === 'SUPPORTER_CHAT_BADGE:on') return { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: true, own: 'on', login: 'my_login' }
    if (key === 'SUPPORTER_CHAT_BADGE:off') return { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: true, own: 'off', login: 'my_login' }
    return undefined
  })
  vi.stubGlobal('chrome', {
    runtime: { id: 'test', sendMessage, getURL: (path: string) => `chrome-extension://test/${path}` },
    storage: { onChanged: { addListener: () => undefined, removeListener: () => undefined } },
  })
  return sendMessage
}

async function render(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(node))
  const button = (name: string) => [...host.querySelectorAll('button')].find(element => element.textContent === name)
  return {
    host,
    text: () => host.textContent ?? '',
    button,
    click: async (name: string) => { const target = button(name); if (!target) throw new Error(`no button ${name}`); await act(async () => target.click()) },
    cleanup: () => { act(() => root.unmount()); host.remove() },
  }
}

const sent = (sendMessage: ReturnType<typeof stubWorker>, action: string) =>
  sendMessage.mock.calls.filter(([message]) => message.type === 'SUPPORTER_CHAT_BADGE' && message.action === action).length

describe('Seen in chat in the In chat tab', () => {
  it('shows open under its own name, with no fold and no second preview', async () => {
    stubWorker()
    const framed = { inView: vi.fn(async () => true), openPage: vi.fn() }
    const view = await render(<SupporterChatBadgeControls entitlement={member({ available: true, state: 'off', login: 'my_login' })} look={LOOK} framed={framed} />)
    try {
      expect(view.host.querySelector('.pulse-chat-badge-fold-title')).toBeNull()
      expect(view.host.querySelector('[aria-expanded]')).toBeNull()
      expect(view.host.querySelector('[data-chat-badge-preview]')).toBeNull()
      expect(view.text()).toContain(IN_CHAT_COPY.title)
      expect(view.host.querySelector('.pulse-supporter-tag')?.textContent).toBe('Public · Off')
      expect(view.text()).toContain(IN_CHAT_COPY.check)
      expect(view.button(CHAT_BADGE_COPY.review)).toBeTruthy()
    } finally { view.cleanup() }
  })

  it('refuses to turn on when the browser cannot confirm the page in view, sends nothing, and offers the StreamPulse page', async () => {
    const sendMessage = stubWorker()
    const framed = { inView: vi.fn(async () => false), openPage: vi.fn() }
    const view = await render(<SupporterChatBadgeControls entitlement={member({ available: true, state: 'off', login: 'my_login' })} look={LOOK} framed={framed} />)
    try {
      await view.click(CHAT_BADGE_COPY.review)
      await view.click(CHAT_BADGE_CONSENT_COPY.accept)
      expect(framed.inView).toHaveBeenCalledTimes(1)
      expect(sent(sendMessage, 'on')).toBe(0)
      expect(view.host.querySelector('[role="alert"]')?.textContent).toBe(IN_CHAT_COPY.refused)
      expect(view.host.querySelector('.pulse-supporter-tag')?.textContent).toBe('Public · Off')
      await view.click(IN_CHAT_COPY.openPage)
      expect(framed.openPage).toHaveBeenCalledTimes(1)
      // A guard that throws refuses too.
      framed.inView.mockRejectedValueOnce(new Error('gone'))
      await view.click(CHAT_BADGE_CONSENT_COPY.accept)
      expect(sent(sendMessage, 'on')).toBe(0)
    } finally { view.cleanup() }
  })

  it('turns on once the browser confirms it, and turns off with no check', async () => {
    const sendMessage = stubWorker()
    const framed = { inView: vi.fn(async () => true), openPage: vi.fn() }
    const view = await render(<SupporterChatBadgeControls entitlement={member({ available: true, state: 'off', login: 'my_login' })} look={LOOK} framed={framed} />)
    try {
      await view.click(CHAT_BADGE_COPY.review)
      await view.click(CHAT_BADGE_CONSENT_COPY.accept)
      expect(framed.inView).toHaveBeenCalledTimes(1)
      expect(sent(sendMessage, 'on')).toBe(1)
      expect(view.host.querySelector('.pulse-supporter-tag')?.textContent).toBe('Public · Pending')
      expect(view.button(IN_CHAT_COPY.openPage)).toBeUndefined()
      await view.click(CHAT_BADGE_COPY.turnOff)
      expect(sent(sendMessage, 'off')).toBe(1)
      expect(framed.inView).toHaveBeenCalledTimes(1)
    } finally { view.cleanup() }
  })

  it('on the StreamPulse page, turning on asks for no check', async () => {
    const sendMessage = stubWorker()
    const view = await render(<SupporterChatBadgeControls entitlement={member({ available: true, state: 'off', login: 'my_login' })} look={LOOK} />)
    try {
      expect(view.text()).not.toContain(IN_CHAT_COPY.check)
      await view.click(CHAT_BADGE_COPY.review)
      await view.click(CHAT_BADGE_CONSENT_COPY.accept)
      expect(sent(sendMessage, 'on')).toBe(1)
    } finally { view.cleanup() }
  })
})

describe('In chat, Your line', () => {
  it('keeps a private preview without offering sharing when the build has no list keys', async () => {
    stubObserver()
    stubWorker({
      'SUPPORTER_ENTITLEMENT:': { type: 'SUPPORTER_ENTITLEMENT', entitlement: member({ available: true, state: 'off' }) },
      'SUPPORTER_CHAT_BADGE:status': { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: false, keysPinned: false },
    })
    const view = await render(<InChatFrame />)
    try {
      await act(flush)
      expect(view.host.textContent).toContain('Only you can see this preview. Badge sharing is unavailable in this version.')
      expect(view.host.querySelector('.sp-cb-crest')).not.toBeNull()
      expect(view.host.textContent).not.toContain(CHAT_BADGE_COPY.review)
    } finally { view.cleanup() }
  })

  it('draws the sample look with chat\'s own crest for someone who is not a Supporter', async () => {
    stubObserver()
    stubWorker({ 'SUPPORTER_ENTITLEMENT:': { type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'ready', status: 'none', supportPeriods: 0, features: [], accountKind: 'installation' } } })
    const view = await render(<InChatFrame />)
    try {
      await act(flush)
      const lines = [...view.host.querySelectorAll('[data-in-chat-line] > .chat-line__message')]
      expect(lines.map(line => line.getAttribute('data-a-user'))).toEqual(['kestrel_fm', 'mothwing', 'you'])
      expect(lines[2].querySelector('.sp-cb-crest')).not.toBeNull()
      expect(lines[0].querySelector('.sp-cb-crest')).toBeNull()
      expect(view.host.querySelector('.pulse-fx-sample-label')?.textContent).toBe('Sample')
      expect(document.getElementById(CHAT_BADGES_STYLE_ID)?.textContent).toContain('.sp-cb-crest')
    } finally { view.cleanup() }
  })

  it('wears a Supporter\'s own name and plays the name effect the signed list gives them', async () => {
    stubObserver()
    stubWorker({
      'SUPPORTER_ENTITLEMENT:': { type: 'SUPPORTER_ENTITLEMENT', entitlement: member({ available: true, state: 'on', login: 'my_login' }) },
      'SUPPORTER_CHAT_BADGE:status': { type: 'SUPPORTER_CHAT_BADGE', ok: true, listReceived: true, keysPinned: true, effect: 1 },
    })
    const view = await render(<InChatFrame />)
    try {
      await act(flush)
      expect(view.host.textContent).toContain('Preview your StreamPulse badge')
      const mine = view.host.querySelector('[data-in-chat-line] > .chat-line__message[data-a-user="my_login"]')!
      expect(mine.querySelector('.sp-cb-crest')).not.toBeNull()
      const name = mine.querySelector('.chat-author__display-name')!
      expect(name.getAttribute('data-sp-ne')).toBe('1')
      expect(name.hasAttribute('data-sp-ne-go')).toBe(true)
      expect(view.host.querySelector('.pulse-fx-sample-label')).toBeNull()
    } finally { view.cleanup() }
  })
})
