// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LibraryMoment } from '../src/ui/library/model.ts'
import type { MyMomentsSnapshot } from '../src/shared/myMoments.ts'
import { MOMENT_ARRIVAL_STORAGE_KEY } from '../src/shared/momentArrival.ts'
import { frameView, WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN, windowFrameHash } from '../src/windowFrame/frameProtocol.ts'
import { WINDOW_FRAME_REFUSED } from '../src/background/windowFrameRules.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../src/shared/momentPictureStore.ts', async importOriginal => {
  const real = await importOriginal<typeof import('../src/shared/momentPictureStore.ts')>()
  return { ...real, momentPictures: new real.MomentPictureStore({ all: async () => [], get: async () => undefined, put: async () => undefined, remove: async () => undefined }) }
})
const { FramedMoments } = await import('../src/windowFrame/FramedMoments.tsx')

describe('the frame’s address', () => {
  it('carries the channel and the view, and reads back only what it wrote', () => {
    expect(windowFrameHash({ login: 'xqc', all: false })).toBe('#this:xqc')
    expect(windowFrameHash({ login: 'xqc', all: true })).toBe('#all:xqc')
    expect(windowFrameHash({ login: null, all: false })).toBe('#all')
    expect(frameView('#this:xqc')).toEqual({ login: 'xqc', all: false })
    expect(frameView('#all:xqc')).toEqual({ login: 'xqc', all: true })
  })
  it('lists every channel for anything else', () => {
    for (const hash of ['', '#all', '#this', '#this:XQC', '#this:a/b', '#this:xqc&x=1', `#this:${'a'.repeat(26)}`]) {
      expect(frameView(hash).all).toBe(true)
    }
    expect(frameView('#this:XQC').login).toBeNull()
  })
})

const DAY = 86_400_000
const now = Date.now()
const saved: LibraryMoment = { id: 'saved-1', channel: 'xqc', title: 'Big play', vodId: '2806037629', streamId: '111', offsetSeconds: 100, availability: 'available', note: 'great', savedAt: now - DAY }
const watchedHere: LibraryMoment = { id: 'seen-1', channel: 'xqc', title: 'Clutch round', vodId: '2806037629', streamId: '111', offsetSeconds: 400, availability: 'available', note: '', jumpedAt: now - 2 * DAY }
const watchedThere: LibraryMoment = { id: 'seen-2', channel: 'pokimane', title: 'Chat goes wild', vodId: '2806030000', streamId: '222', offsetSeconds: 60, availability: 'available', note: '', jumpedAt: now - 3 * DAY }
const base: MyMomentsSnapshot = {
  scope: 'test|device', production: true, bookmarksState: 'ready', bookmarksAvailable: true, localNotes: {}, deviceBookmarks: [],
  moments: [], collections: [], preferences: { captureHistory: true, retentionDays: 30 }, membership: 'free',
  storage: { usedBytes: 0, limitBytes: 25 * 1048576, persistence: 'unknown' }, sync: { kind: 'local' },
}

type Sent = { type: string; action?: string; section?: string; command?: { kind: string; id?: string; note?: string; savedAt?: number; jumpedAt?: number; value?: unknown } }
let sent: Sent[]
let moments: LibraryMoment[]
let refuse: string | null
let extra: Partial<MyMomentsSnapshot>

beforeEach(() => {
  sent = []
  moments = [saved, watchedHere, watchedThere]
  refuse = null
  extra = {}
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension', onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      sendMessage: vi.fn(async (message: Sent) => {
        sent.push(message)
        if (message.type === 'OPEN_SETTINGS_HOST') return { type: 'OPEN_SETTINGS_HOST', ok: true }
        if (message.type !== 'MY_MOMENTS') return undefined
        const command = message.command
        if (command && refuse === command.kind) return { type: 'MY_MOMENTS', error: WINDOW_FRAME_REFUSED }
        if (command?.kind === 'unsave') moments = moments.filter(m => m.id !== command.id)
        if (command?.kind === 'save') moments = [{ ...saved, id: 'saved-again', note: '', savedAt: command.savedAt }, ...moments]
        if (command?.kind === 'edit') moments = moments.map(m => m.id === command.id ? { ...m, note: command.note! } : m)
        if (command?.kind === 'remove-visit') moments = moments.filter(m => m.id !== watchedHere.id)
        if (command?.kind === 'restore-visit') moments = [...moments, { ...watchedHere, jumpedAt: command.jumpedAt }]
        if (command?.kind === 'preferences') extra = { ...extra, preferences: command.value as MyMomentsSnapshot['preferences'] }
        return { type: 'MY_MOMENTS', snapshot: { ...structuredClone(base), ...structuredClone(extra), moments: structuredClone(moments) } }
      }),
    },
    storage: {
      sync: { get: vi.fn(async () => ({ momentPicturesEnabled: true })), set: vi.fn(async () => undefined) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
  })
  Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => undefined })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.replaceChildren() })

async function open(view = { login: 'xqc' as string | null, all: false }) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)) }) }
  const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent === name || el.getAttribute('aria-label') === name)
  const click = async (target: string | HTMLElement) => {
    const el = typeof target === 'string' ? button(target) ?? host.querySelector<HTMLElement>(target) : target
    if (!el) throw new Error(`no ${String(target)}`)
    await act(async () => { el.click() })
    await settle()
  }
  const status = () => host.querySelector('.pulse-mm-status')!.textContent
  const has = (key: string) => [...host.querySelectorAll<HTMLElement>('[data-more-for]')].some(el => el.dataset.moreFor === key)
  await act(async () => root.render(createElement(FramedMoments, { view })))
  await settle()
  return { host, button, click, status, has, settle, cleanup: () => act(() => root.unmount()) }
}

const mutations = () => sent.filter(m => m.type === 'MY_MOMENTS' && m.command).map(m => m.command!)

describe('the framed My Moments', () => {
  it('opens on the window’s channel and lists every channel on request', async () => {
    const page = await open()
    try {
      expect(page.host.querySelector('h3')!.textContent).toBe('My Moments')
      expect(page.host.textContent).toContain('Big play')
      expect(page.has(`h${watchedHere.id}`)).toBe(true)
      expect(page.has(`h${watchedThere.id}`)).toBe(false)
      await page.click(page.host.querySelector<HTMLElement>('[role="radio"]:not([aria-checked="true"])')!)
      expect(page.host.querySelector('[aria-label="Channels"] [aria-checked="true"]')!.textContent).toContain('All channels')
      expect(page.has(`h${watchedThere.id}`)).toBe(true)
    } finally { page.cleanup() }
  })

  it('hands off Saved and History replay clicks to the VOD tab', async () => {
    const page = await open()
    try {
      page.host.addEventListener('click', event => event.preventDefault())
      for (const moment of [saved, watchedHere]) {
        const link = page.host.querySelector<HTMLAnchorElement>('a[aria-label^="Watch: ' + moment.title + '"]')!
        expect(link.href).toBe('https://www.twitch.tv/videos/' + moment.vodId + '?t=' + moment.offsetSeconds + 's')
        expect(link.target).toBe('_blank')
        await page.click(link)
        expect(chrome.storage.local.set).toHaveBeenLastCalledWith({
          [MOMENT_ARRIVAL_STORAGE_KEY]: expect.objectContaining({ source: 'panel', vodId: moment.vodId,
            login: moment.channel, offsetSeconds: moment.offsetSeconds, vodSecond: moment.offsetSeconds }),
        })
      }
    } finally { page.cleanup() }
  })

  it('without a channel it lists every channel and draws no channel switch', async () => {
    const page = await open({ login: null, all: true })
    try {
      expect(page.host.querySelector('[aria-label="Channels"]')).toBeNull()
      expect(page.has(`h${watchedThere.id}`)).toBe(true)
    } finally { page.cleanup() }
  })

  it('removes a save with Undo, which brings back its time and its note', async () => {
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Remove')
      expect(page.host.textContent).not.toContain('Big play')
      expect(page.status()).toContain('Removed from Saved.')
      await page.click('Undo')
      expect(mutations().map(c => c.kind)).toEqual(['unsave', 'save', 'edit'])
      expect(mutations()[1]!.savedAt).toBe(saved.savedAt)
      expect(mutations()[2]).toMatchObject({ id: 'saved-again', note: 'great' })
      expect(page.status()).toBe('Back in Saved.')
      expect(page.host.textContent).toContain('Big play')
    } finally { page.cleanup() }
  })

  it('Undo on a save with no note, made again under a new id, puts focus back on its ···', async () => {
    moments = [{ ...saved, note: '' }, watchedHere, watchedThere]
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Remove')
      await page.click('Undo')
      expect(mutations().map(c => c.kind)).toEqual(['unsave', 'save'])
      expect(page.status()).toBe('Back in Saved.')
      expect((document.activeElement as HTMLElement | null)?.dataset.moreFor).toBe('ssaved-again')
    } finally { page.cleanup() }
  })

  it('focus follows Remove and Undo once each is drawn, even when a frame comes first', async () => {
    moments = [{ ...saved, note: '' }, watchedHere, watchedThere]
    const page = await open()
    const focused = () => document.activeElement as HTMLElement | null
    // A busy tab can run the next frame before React has drawn the change.
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { frame(0); return 0 })
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Remove')
      expect(focused()?.textContent).toBe('Undo')
      await page.click('Undo')
      expect(focused()?.dataset.moreFor).toBe('ssaved-again')
      await page.click(`[data-more-for="h${watchedHere.id}"]`)
      await page.click('Remove from History')
      expect(focused()?.textContent).toBe('Undo')
      await page.click('Undo')
      expect(focused()?.dataset.moreFor).toBe(`h${watchedHere.id}`)
    } finally { page.cleanup() }
  })

  it('removes a History entry with Undo, at the time it was watched', async () => {
    const page = await open()
    try {
      await page.click(`[data-more-for="h${watchedHere.id}"]`)
      await page.click('Remove from History')
      expect(page.has(`h${watchedHere.id}`)).toBe(false)
      await page.click('Undo')
      expect(mutations().map(c => c.kind)).toEqual(['remove-visit', 'restore-visit'])
      expect(mutations()[1]!.jumpedAt).toBe(watchedHere.jumpedAt)
      expect(page.status()).toBe('Back in History.')
    } finally { page.cleanup() }
  })

  it('offers no History removal while History sync is on', async () => {
    extra = { historySync: { state: 'on' } } as Partial<MyMomentsSnapshot>
    const page = await open()
    try {
      await page.click(`[data-more-for="h${watchedHere.id}"]`)
      expect(page.button('Copy link')).toBeDefined()
      expect(page.button('Remove from History')).toBeUndefined()
    } finally { page.cleanup() }
  })

  it('writes a note, and keeps what is typed off the page around it', async () => {
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Edit note')
      const text = page.host.querySelector<HTMLTextAreaElement>('#pulse-wf-note-text')!
      expect(document.activeElement).toBe(text)
      expect(page.button('Save note')!.disabled).toBe(true)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(text, 'even better')
        text.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await page.click('Save note')
      expect(mutations()).toEqual([{ kind: 'edit', id: saved.id, note: 'even better' }])
      expect(page.status()).toBe('Note saved.')
      expect(page.host.querySelector('#pulse-wf-note-text')).toBeNull()
    } finally { page.cleanup() }
  })

  it('says a refused change belongs on the StreamPulse page and opens it', async () => {
    refuse = 'unsave'
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Remove')
      expect(page.status()).toContain(WINDOW_FRAME_REFUSED)
      await page.click('Open page')
      expect(sent.at(-1)).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments' })
      expect(page.host.textContent).toContain('Big play')
    } finally { page.cleanup() }
  })

  it('keeps History longer here and sends a shorter keep to the StreamPulse page', async () => {
    const page = await open()
    try {
      await page.click('7 days')
      expect(mutations()).toEqual([])
      expect(page.status()).toContain('Change it on the StreamPulse page.')
      await page.click('Open page')
      expect(sent.at(-1)).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments-storage' })
      await page.click('90 days')
      expect(mutations()).toEqual([{ kind: 'preferences', value: { captureHistory: true, retentionDays: 90 } }])
      expect(page.status()).toBe('History is kept for 90 days.')
      await page.click('Clear history')
      expect(sent.at(-1)).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments-storage' })
    } finally { page.cleanup() }
  })

  it('with History off, shows how long it keeps but leaves the change to the StreamPulse page', async () => {
    extra = { preferences: { captureHistory: false, retentionDays: 30 } }
    const page = await open()
    try {
      const keep = page.host.querySelector('[role="radiogroup"][aria-label="Keep history for"]')!
      expect(keep.closest('fieldset')?.disabled).toBe(true)
      expect([...keep.querySelectorAll('button')].every(choice => choice.matches(':disabled'))).toBe(true)
      expect(keep.querySelector('[aria-checked="true"]')?.textContent).toBe('30 days')
      expect(page.host.textContent).toContain('History is off. The StreamPulse page turns it on.')
      expect(page.host.textContent).not.toMatch(/paused|back on|sync/i)
      await page.click('90 days')
      expect(mutations()).toEqual([])
    } finally { page.cleanup() }
  })

  it('with History off, offers one Open page that opens My Moments on History; with it on, none', async () => {
    const on = await open()
    try { expect(on.host.querySelector('[data-history-on]')).toBeNull() } finally { on.cleanup() }
    extra = { preferences: { captureHistory: false, retentionDays: 30 } }
    moments = [saved]
    const page = await open()
    try {
      expect(page.host.querySelectorAll('[data-history-on]')).toHaveLength(1)
      expect(page.host.querySelector('[data-history-on]')!.textContent).toBe('Open page')
      expect(page.host.textContent).toContain('History is off.')
      await page.click('[data-history-on]')
      expect(sent.at(-1)).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments-history' })
      expect(mutations()).toEqual([])
    } finally { page.cleanup() }
  })

  it('Escape closes the menu, then the note, then asks Twitch’s tab to close the window', async () => {
    const posted = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined)
    const page = await open()
    const escape = () => act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    try {
      const more = page.host.querySelector<HTMLElement>(`[data-more-for="s${saved.id}"]`)!
      await page.click(more)
      expect(page.host.querySelector('.pulse-mm-menu')).not.toBeNull()
      await escape()
      expect(page.host.querySelector('.pulse-mm-menu')).toBeNull()
      expect(document.activeElement).toBe(more)
      await page.click(more)
      await page.click('Edit note')
      await escape()
      await page.settle()
      expect(page.host.querySelector('#pulse-wf-note-text')).toBeNull()
      expect(posted).not.toHaveBeenCalled()
      await escape()
      expect(posted).toHaveBeenCalledTimes(1)
      expect(posted).toHaveBeenCalledWith(WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN)
    } finally { page.cleanup() }
  })
})

describe('Copy link in the framed My Moments', () => {
  const link = 'https://www.twitch.tv/videos/2806037629?t=100s'
  const put = (target: object, key: string, value: unknown) => Object.defineProperty(target, key, { value, configurable: true })
  afterEach(() => {
    for (const key of ['execCommand', 'featurePolicy']) Reflect.deleteProperty(document, key)
    Reflect.deleteProperty(navigator, 'clipboard')
  })
  /** What a copy command would take: the selected text of the focused field. */
  const selection = () => {
    const field = document.activeElement as HTMLTextAreaElement
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)
  }

  it('uses the clipboard where the page allows it', async () => {
    const writeText = vi.fn(async () => undefined)
    put(navigator, 'clipboard', { writeText })
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Copy link')
      expect(writeText).toHaveBeenCalledWith(link)
      expect(page.status()).toBe('Link copied.')
    } finally { page.cleanup() }
  })

  it('inside Twitch’s page, which blocks the clipboard, copies from a selected field and gives focus back to its ···', async () => {
    const writeText = vi.fn(async () => undefined)
    put(navigator, 'clipboard', { writeText })
    put(document, 'featurePolicy', { allowsFeature: (name: string) => name !== 'clipboard-write' })
    let copied = ''
    const execCommand = vi.fn((command: string) => { copied = command === 'copy' ? selection() : ''; return true })
    put(document, 'execCommand', execCommand)
    const page = await open()
    try {
      const more = page.host.querySelector<HTMLElement>(`[data-more-for="h${watchedHere.id}"]`)!
      await page.click(more)
      await page.click('Copy link')
      expect(writeText).not.toHaveBeenCalled()
      expect(execCommand).toHaveBeenCalledWith('copy')
      expect(copied).toBe('https://www.twitch.tv/videos/2806037629?t=400s')
      expect(document.querySelector('textarea')).toBeNull()
      expect(document.activeElement).toBe(more)
      expect(page.status()).toBe('Link copied.')
    } finally { page.cleanup() }
  })

  it('falls back when the clipboard refuses, and says so when nothing can copy', async () => {
    put(navigator, 'clipboard', { writeText: vi.fn(async () => { throw new DOMException('blocked', 'NotAllowedError') }) })
    let copied = ''
    put(document, 'execCommand', vi.fn(() => { copied = selection(); return true }))
    const page = await open()
    try {
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Copy link')
      expect(copied).toBe(link)
      expect(page.status()).toBe('Link copied.')
      put(document, 'execCommand', vi.fn(() => false))
      await page.click(`[data-more-for="s${saved.id}"]`)
      await page.click('Copy link')
      expect(page.status()).toBe('Couldn’t copy the link.')
      expect(document.querySelector('textarea')).toBeNull()
    } finally { page.cleanup() }
  })
})
