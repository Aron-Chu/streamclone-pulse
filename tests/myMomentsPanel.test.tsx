// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { PulseBookmark } from '../src/shared/messages.ts'
import type { ChannelHistoryItem } from '../src/shared/myMoments.ts'
import { MOMENT_ARRIVAL_STORAGE_KEY } from '../src/shared/momentArrival.ts'
import { MyMomentsPanel } from '../src/ui/MyMomentsPanel.tsx'
import { PulseActionBar } from '../src/ui/PulseActionBar.tsx'
import { EXIT_MS } from '../src/ui/useExitPresence.ts'
import { dayLabel } from '../src/ui/library/momentDays.ts'
import { shadowStyles } from '../src/ui/theme.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * ★ N1 (2 Dec): the bar's bookmark opens this channel's saves as a sideways
 * strip of cards and its History as a list, inside the panel, with ← Back and
 * a link to the full page for every channel.
 */
const send = vi.mocked(sendBackgroundMessage)
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const save = (id: string, extra: Partial<PulseBookmark>): PulseBookmark => ({
  id, login: 'xqc', offsetSeconds: 754, label: '', notes: '', source: 'extension', createdAt: minutesAgo(5), updatedAt: minutesAgo(5), ...extra,
})
const watched = (id: string, extra: Partial<ChannelHistoryItem>): ChannelHistoryItem => ({
  id, channel: 'xqc', title: 'Watched moment', vodId: '2806037629', offsetSeconds: 3884, availability: 'available', jumpedAt: Date.now() - 1_000, ...extra,
})
const counterStrike = { name: 'Counter-Strike', categoryId: '32399' }
type Message = { type: string } & Record<string, unknown>
/** The worker's answers by message type; History is empty unless a test gives it, and anything else fails. */
const answer = (table: Record<string, (message: Message) => unknown>) => send.mockImplementation(async message => {
  const reply = table[message.type] ?? (message.type === 'CHANNEL_HISTORY' ? () => ({ type: 'CHANNEL_HISTORY', items: [] }) : () => ({ ok: false, error: 'unexpected' }))
  return reply(message as unknown as Message) as never
})
const calls = (type: string) => send.mock.calls.map(([message]) => message as unknown as Message).filter(message => message.type === type)
const settle = () => new Promise(resolve => setTimeout(resolve, 5))

describe('the bar’s My Moments bookmark', () => {
  const bar = (props: object) => renderToStaticMarkup(createElement(PulseActionBar, { backendUrl: 'https://api.streampulse.stream', onOpenSettings: () => undefined, ...props }))

  it('comes after Arrange and before the Hub, pressed while its view is open', () => {
    const html = bar({ onArrange: () => undefined, onMoments: () => undefined, momentsOpen: true })
    expect(html.indexOf('pulse-bar-arrange')).toBeLessThan(html.indexOf('pulse-bar-moments'))
    expect(html.indexOf('pulse-bar-moments')).toBeLessThan(html.indexOf('pulse-analytics-hub-cta'))
    expect(html).toContain('class="pulse-icon-btn pulse-bar-moments" aria-label="My Moments" title="My Moments" aria-pressed="true"')
    expect(bar({ onMoments: () => undefined })).toContain('aria-pressed="false"')
    // Discord keeps the gap before it without Arrange; the bookmark takes it with either.
    expect(shadowStyles).toContain(':is(.pulse-hub-discord, .pulse-bar-arrange):has(+ .pulse-bar-moments) { margin-right: 0; }')
  })

  it('is not there without a channel to list', () => {
    expect(bar({ onArrange: () => undefined })).not.toContain('pulse-bar-moments')
  })
})

describe('My Moments in the panel', () => {
  let host: HTMLDivElement
  let root: Root
  let onClose: ReturnType<typeof vi.fn>

  beforeEach(() => {
    send.mockReset()
    onClose = vi.fn()
    host = document.createElement('div')
    document.body.append(host)
  })
  afterEach(async () => { await act(async () => root?.unmount()); document.body.replaceChildren() })

  type Props = Partial<Parameters<typeof MyMomentsPanel>[0]>
  // The panel as Overlay.tsx builds it: its body, then the bar holding the bookmark and the view.
  const tree = (props: Props) => createElement('section', { className: 'pulse-shell' },
    createElement('div', { className: 'pulse-panel-body' }),
    createElement('div', { className: 'pulse-action-bar' },
      createElement('button', { type: 'button', className: 'pulse-bar-moments' }),
      createElement(MyMomentsPanel, { open: true, onClose, login: 'xqc', displayName: 'xQc', ...props })))

  async function open(props: Props = {}) {
    root = createRoot(host)
    await rerender(props)
    return host.querySelector<HTMLElement>('.pulse-mm')!
  }

  async function rerender(props: Props) {
    await act(async () => {
      root.render(tree(props))
      await settle()
    })
  }

  const escape = (view: HTMLElement) => act(async () => { view.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  const menuItems = (view: HTMLElement) => [...view.querySelectorAll<HTMLButtonElement>('.pulse-mm-menu button')]
  const pickItem = (view: HTMLElement, name: string) => act(async () => { menuItems(view).find(item => item.textContent === name)!.click(); await settle() })

  it('lists this channel’s saves as cards, newest first, each opening its replay', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [
      save('older', { label: 'Chat spike', createdAt: minutesAgo(9), vodId: '2806037629', offsetSeconds: 3884 }),
      save('newer', { label: 'Big reaction', createdAt: minutesAgo(2), streamId: '321911879770' }),
      save('elsewhere', { login: 'forsen', label: 'Not this channel' }),
    ] }) })
    const view = await open()
    expect(send).toHaveBeenCalledWith({ type: 'LIST_BOOKMARKS', login: 'xqc', limit: 100 })
    expect(send).toHaveBeenCalledWith({ type: 'CHANNEL_HISTORY', login: 'xqc' })
    // Back has focus on opening, as on the board.
    expect(document.activeElement?.className).toBe('pulse-mm-back')
    expect(view.querySelector('.pulse-mm-h span')?.textContent).toBe('2 on this channel')
    const cards = [...view.querySelectorAll('.pulse-mm-card')]
    expect(cards.map(card => card.querySelector('.pulse-mm-tl b')?.textContent)).toEqual(['Big reaction', 'Chat spike'])
    const watch = cards[1]!.querySelector<HTMLAnchorElement>('a.pulse-mm-open')
    expect(watch?.getAttribute('href')).toContain('/videos/2806037629')
    expect(watch?.getAttribute('aria-label')).toBe('Watch: Chat spike (new tab)')
    // A live save with no replay linked yet: no link, the full page's note in its place, and its ··· is the card's stop.
    expect(cards[0]!.querySelector('a.pulse-mm-open')).toBeNull()
    const chip = cards[0]!.querySelector('.pulse-mm-chip')
    expect(chip?.textContent).toBe('Replay not linked yet')
    expect(chip?.getAttribute('data-tone')).toBe('wait')
    // The arrows wait while every card fits (jsdom lays nothing out), and the strip doesn't fade.
    expect([...view.querySelectorAll<HTMLButtonElement>('.pulse-mm-h .pulse-games-arrow')].map(arrow => arrow.disabled)).toEqual([true, true])
    expect(view.querySelector('.pulse-mm-strip')?.hasAttribute('data-more')).toBe(false)
    // ← → move between cards, one stop each.
    const stops = [...view.querySelectorAll<HTMLElement>('.pulse-mm-strip [data-stop]')]
    expect(stops.map(stop => stop.className)).toEqual(['pulse-mm-more', 'pulse-mm-open'])
    stops[0]!.focus()
    await act(async () => { stops[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    expect(document.activeElement).toBe(stops[1])
    // No History heading without entries.
    expect(view.querySelector('.pulse-mm-h-past')).toBeNull()
  })

  it('hands off Saved and History replay clicks to the VOD tab', async () => {
    const set = vi.fn()
    vi.stubGlobal('chrome', { storage: { local: { set } } })
    try {
      answer({
        LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [
          save('saved', { label: 'Chat spike', vodId: '2806037629', offsetSeconds: 754 }),
        ] }),
        CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [watched('past', { offsetSeconds: 3884 })] }),
      })
      const view = await open()
      view.addEventListener('click', event => event.preventDefault())
      for (const second of [754, 3884]) {
        const link = view.querySelector<HTMLAnchorElement>('a[href$="?t=' + second + 's"]')!
        expect(link.target).toBe('_blank')
        await act(async () => { link.click() })
        expect(set).toHaveBeenLastCalledWith({
          [MOMENT_ARRIVAL_STORAGE_KEY]: expect.objectContaining({ source: 'panel', vodId: '2806037629',
            login: 'xqc', offsetSeconds: second, vodSecond: second }),
        })
      }
    } finally { vi.unstubAllGlobals() }
  })

  it('names the VOD a VOD page plays, so the worker can check it against the tab', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [] }) })
    const view = await open({ contextVodId: '2806037629' })
    expect(send).toHaveBeenCalledWith({ type: 'LIST_BOOKMARKS', login: 'xqc', contextVodId: '2806037629', limit: 100 })
    expect(send).toHaveBeenCalledWith({ type: 'CHANNEL_HISTORY', login: 'xqc', contextVodId: '2806037629' })
    expect(view.textContent).toContain('Nothing saved on this channel yet.')
  })

  it('says when the saves could not be read, and Retry asks again', async () => {
    const lists: unknown[] = [{ type: 'BOOKMARKS', items: [], error: 'extension_api_503' }, { type: 'BOOKMARKS', items: [save('one', { label: 'Back again' })] }]
    answer({ LIST_BOOKMARKS: () => lists.shift() })
    const view = await open()
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load this channel’s saves.')
    // Any other failure keeps Retry and the page link (D1 is for a lost extension only).
    expect(view.querySelector('.pulse-mm-note')?.textContent).not.toContain('Extension disconnected')
    expect(view.querySelector('.pulse-mm-page')?.textContent).toBe('All channels')
    await act(async () => { view.querySelector<HTMLButtonElement>('.pulse-mm-note button')!.click(); await settle() })
    expect(calls('LIST_BOOKMARKS')).toHaveLength(2)
    expect(view.querySelector('.pulse-mm-card .pulse-mm-tl b')?.textContent).toBe('Back again')
  })

  it('opens the full page for every channel, and Escape goes back to the bookmark', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [] }), OPEN_SETTINGS_HOST: () => ({ type: 'OPEN_SETTINGS_HOST' }) })
    const view = await open()
    const page = view.querySelector<HTMLButtonElement>('.pulse-mm-page')!
    expect(page.textContent).toBe('All channels')
    await act(async () => { page.click(); await settle() })
    expect(send).toHaveBeenCalledWith({ type: 'OPEN_SETTINGS_HOST', section: 'moments' })
    // R1: no caption under the link (its ↗ says it); a span shows only for an error.
    expect(view.querySelector('.pulse-mm-foot span')).toBeNull()
    await escape(view)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(host.querySelector('.pulse-bar-moments'))
  })

  it('A-lite: with My Moments in the Settings window, All channels opens it there, not the page', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [] }) })
    const onAllChannels = vi.fn()
    const view = await open({ onAllChannels })
    const page = view.querySelector<HTMLButtonElement>('.pulse-mm-page')!
    expect(page.textContent).toBe('All channels')
    // The chevron: it stays in StreamPulse rather than leaving for a new tab.
    expect(page.querySelector('path')?.getAttribute('d')).toBe('m9 6 6 6-6 6')
    await act(async () => { page.click(); await settle() })
    expect(onAllChannels).toHaveBeenCalledTimes(1)
    expect(calls('OPEN_SETTINGS_HOST')).toHaveLength(0)
  })

  it('D1: a tab that lost the extension says so and offers only Reload page', async () => {
    const reload = vi.fn()
    const location = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...location, reload } })
    try {
      send.mockResolvedValue({ ok: false, error: 'extension_context_invalidated' } as never)
      const view = await open()
      const note = view.querySelector('.pulse-mm-note[role="alert"]')!
      expect(note.textContent).toBe('Extension disconnectedReload page')
      expect(view.textContent).not.toContain('Retry')
      // The list says it, so the foot's page link (which would fail the same way) is gone.
      expect(view.querySelector('.pulse-mm-foot')).toBeNull()
      await act(async () => { note.querySelector<HTMLButtonElement>('button')!.click() })
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: location })
    }
  })

  it('D1: a page link that finds the tab disconnected swaps to Reload page; another failure says try again', async () => {
    send.mockImplementation(async message => message.type === 'LIST_BOOKMARKS' ? { type: 'BOOKMARKS', items: [] } as never : { ok: false, error: 'request_failed' } as never)
    const view = await open()
    await act(async () => { view.querySelector<HTMLButtonElement>('.pulse-mm-page')!.click(); await settle() })
    expect(view.querySelector('.pulse-mm-foot span')?.textContent).toBe('Couldn’t open it. Try again.')
    send.mockImplementation(async () => ({ ok: false, error: 'extension_context_invalidated' }) as never)
    await act(async () => { view.querySelector<HTMLButtonElement>('.pulse-mm-page')!.click(); await settle() })
    const foot = view.querySelector('.pulse-mm-foot')!
    expect(foot.getAttribute('role')).toBe('alert')
    expect(foot.textContent).toBe('Extension disconnectedReload page')
    expect(foot.querySelector('.pulse-mm-page')).toBeNull()
  })

  it('never shows another channel’s saves or History under this one’s name, and a new payload asks nothing', async () => {
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('mine', { label: 'Big reaction', vodId: '2806037629' })] }),
      CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [watched('seen', { title: 'Seen here' })] }),
    })
    const view = await open()
    const title = () => view.querySelector('.pulse-mm-card .pulse-mm-tl b')?.textContent
    expect(title()).toBe('Big reaction')
    expect(view.querySelectorAll('.pulse-mm-row')).toHaveLength(1)
    // The panel's payload changes (its VOD, its archive offset): cards reshape, no new ask.
    await rerender({ vodId: '2806037629', vodOriginDeltaSeconds: 30 })
    expect(calls('LIST_BOOKMARKS')).toHaveLength(1)
    expect(calls('CHANNEL_HISTORY')).toHaveLength(1)
    expect(title()).toBe('Big reaction')
    // Same panel, another channel: its answers haven't come yet, so it shows loading, not the old cards or History.
    answer({ LIST_BOOKMARKS: () => new Promise(() => {}), CHANNEL_HISTORY: () => new Promise(() => {}) })
    await rerender({ login: 'forsen', displayName: 'forsen' })
    expect(send).toHaveBeenCalledWith({ type: 'LIST_BOOKMARKS', login: 'forsen', limit: 100 })
    expect(send).toHaveBeenCalledWith({ type: 'CHANNEL_HISTORY', login: 'forsen' })
    expect(title()).toBeUndefined()
    expect(view.querySelectorAll('.pulse-mm-wait')).toHaveLength(3)
    expect(view.querySelector('.pulse-mm-row, .pulse-mm-h-past')).toBeNull()
  })

  it('reads each card’s minute four at a time and once per minute: chat a minute and its top emote, no chat line', async () => {
    const minute = (peak: number) => ({ provenance: 'snapshot', capturedAt: 1, coverage: 'complete', windowLabel: '±10 min',
      samples: [-2, -1, 0, 1, 2].map(k => ({ offsetSeconds: 754 + k * 60, messages: peak - Math.abs(k) * 10 })),
      selectedMessages: peak, selectedEmotes: 9, topEmotes: [{ name: 'KEKW', count: 42, staticImageUrl: 'https://cdn.7tv.app/emote/01ABC/1x.webp' }, { name: 'LUL', count: 7 }] })
    const answers: Array<(value: unknown) => void> = []
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [
        save('a', { label: 'First', streamId: '111', createdAt: minutesAgo(1) }),
        save('b', { label: 'Same minute', streamId: '111', createdAt: minutesAgo(2) }),
        ...[3, 4, 5, 6].map(n => save(`s${n}`, { label: `Save ${n}`, streamId: String(100 + n), createdAt: minutesAgo(2 + n) })),
        save('none', { label: 'No stream', createdAt: minutesAgo(20) }),
      ] }),
      MOMENT_MINUTE: () => new Promise(resolve => answers.push(resolve)),
    })
    const view = await open({ contextVodId: '2806037629' })
    const asks = () => calls('MOMENT_MINUTE')
    // Five minutes to read (two saves share one), four at a time, naming the channel and VOD for the worker's check.
    expect(asks()).toHaveLength(4)
    expect(asks()[0]).toEqual({ type: 'MOMENT_MINUTE', streamId: '111', offsetSeconds: 754, login: 'xqc', contextVodId: '2806037629' })
    // While a minute is read, a quiet bar holds its chat count's place, and the frameless tile waits without words.
    expect(view.querySelectorAll('.pulse-mm-line-wait')).toHaveLength(6)
    const cards = [...view.querySelectorAll('.pulse-mm-card')]
    expect(cards[0]!.querySelector('.pulse-mm-none, .pulse-mm-stand')).toBeNull()
    await act(async () => { answers[0]!({ type: 'MOMENT_MINUTE', context: minute(80) }); await settle() })
    expect(asks()).toHaveLength(5)
    // No chat line anywhere.
    expect(view.querySelector('svg:not(.pulse-btn-i)')).toBeNull()
    for (const card of cards.slice(0, 2)) {
      expect(card.querySelector('.pulse-mm-ch')?.getAttribute('aria-label')).toMatch(/^80 chat messages a minute at /)
      expect(card.querySelector('.pulse-mm-m')?.textContent).toBe('80 chat a minute')
      // No frame was kept, so chat's top emote stands in the middle, as on the full page, and the corner chip stays away.
      const stand = card.querySelector<HTMLElement>('.pulse-mm-ch > .pulse-mm-stand')
      expect(stand?.querySelector('img')?.getAttribute('src')).toBe('https://cdn.7tv.app/emote/01ABC/1x.webp')
      expect(stand?.getAttribute('title')).toBe('KEKW: 42 uses that minute')
      expect(card.querySelector('.pulse-mm-e, .pulse-mm-none')).toBeNull()
    }
    // An emote whose picture fails to load gives way to the corner chip, which names it, and the tile says No picture.
    await act(async () => { cards[0]!.querySelector('.pulse-mm-stand img')!.dispatchEvent(new Event('error')); await settle() })
    expect(cards[0]!.querySelector('.pulse-mm-stand')).toBeNull()
    expect(cards[0]!.querySelector('.pulse-mm-e')?.textContent).toBe('KEKW42')
    expect(cards[0]!.querySelector('.pulse-mm-none')?.textContent).toBe('No picture')
    expect(cards[1]!.querySelector('.pulse-mm-stand img')).not.toBeNull()
    // A minute StreamPulse doesn't have, or a read that failed (asked again next time): no frame, no emote, so No picture.
    await act(async () => {
      answers[1]!({ type: 'MOMENT_MINUTE', context: null })
      answers[2]!({ error: 'unauthorized_sender' })
      await settle()
    })
    for (const card of cards.slice(2, 4)) {
      expect(card.querySelector('.pulse-mm-none')?.textContent).toBe('No picture')
      expect(card.querySelector('.pulse-mm-e, .pulse-mm-stand, .pulse-mm-line-wait')).toBeNull()
    }
    // A top emote whose picture isn't from an emote host never loads: the corner chip names it instead.
    await act(async () => {
      answers[3]!({ type: 'MOMENT_MINUTE', context: { ...minute(50), topEmotes: [{ name: 'Pog', count: 12, staticImageUrl: 'https://example.com/pog.png' }] } })
      await settle()
    })
    expect(cards[4]!.querySelector('.pulse-mm-stand')).toBeNull()
    expect(cards[4]!.querySelector('.pulse-mm-e')?.textContent).toBe('Pog12')
    expect(cards[4]!.querySelector('img')).toBeNull()
    // A save without a stream asks nothing and waits for nothing.
    expect(cards[6]!.hasAttribute('data-minute')).toBe(false)
    expect(cards[6]!.querySelector('.pulse-mm-line-wait')).toBeNull()
    expect(cards[6]!.querySelector('.pulse-mm-none')?.textContent).toBe('No picture')
  })

  it('a card shows the game kept beside its save; a replay note takes that line, and an older save shows neither', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [
      save('fresh', { label: 'Ace on B site', vodId: '2806037629', offsetSeconds: 3884, game: counterStrike }),
      save('plain', { label: 'Before games were kept', vodId: '2806037631', createdAt: minutesAgo(30) }),
      save('old', { label: 'Old one', vodId: '2806037630', offsetSeconds: 100, createdAt: minutesAgo(60 * 24 * 70), game: { name: 'Just Chatting', categoryId: '509658' } }),
    ] }) })
    const view = await open()
    const cards = [...view.querySelectorAll('.pulse-mm-card')]
    expect(cards[0]!.querySelector('.pulse-mm-m')?.textContent).toBe('Counter-Strike')
    expect(cards[0]!.querySelector('.pulse-mm-ch img.pulse-mm-g')?.getAttribute('src')).toContain('32399')
    expect(cards[1]!.querySelector('.pulse-mm-m, .pulse-mm-g')).toBeNull()
    const gone = cards[2]!.querySelector('.pulse-mm-chip')
    expect(gone?.textContent).toBe('Replay may be gone')
    expect(gone?.getAttribute('data-tone')).toBe('gone')
    expect(cards[2]!.textContent).not.toContain('Just Chatting')
    expect(cards[2]!.querySelector('a.pulse-mm-open')?.getAttribute('aria-label')).toBe('Try the replay: Old one (new tab)')
  })

  it('★E: a card and a History row show the frame kept with them, asked once per opening; one without says No picture', async () => {
    const made: string[] = []
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    URL.createObjectURL = vi.fn(() => { made.push(`blob:kept-${made.length}`); return made.at(-1)! })
    URL.revokeObjectURL = vi.fn()
    try {
      const jpeg = `data:image/jpeg;base64,${btoa('\xff\xd8\xff kept')}`
      const frames: Record<string, string> = { '2806037629': jpeg, '2806037630': jpeg, '2806037631': `data:image/svg+xml;base64,${btoa('<svg/>')}` }
      answer({
        LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [
          save('kept', { label: 'Kept frame', vodId: '2806037629', offsetSeconds: 3884 }),
          save('bare', { label: 'No frame', streamId: '321911879770', createdAt: minutesAgo(9) }),
        ] }),
        CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [
          watched('seen', { title: 'Seen', vodId: '2806037630', offsetSeconds: 100.6 }),
          watched('odd', { title: 'Odd', vodId: '2806037631', offsetSeconds: 200 }),
        ] }),
        KEPT_PICTURES: message => ({ type: 'KEPT_PICTURES', pictures: (message.moments as Array<{ vodId?: string }>)
          .map(moment => moment.vodId && frames[moment.vodId] ? { image: frames[moment.vodId], offset: 0 } : null) }),
        MOMENT_MINUTE: () => new Promise(() => {}),
      })
      const view = await open({ contextVodId: '2806037629' })
      // One ask for every row, each its stream or VOD and whole second; the channel and the page's VOD are the message's.
      expect(calls('KEPT_PICTURES')).toEqual([{ type: 'KEPT_PICTURES', login: 'xqc', contextVodId: '2806037629', moments: [
        { vodId: '2806037629', offsetSeconds: 3884 }, { streamId: '321911879770', offsetSeconds: 754 },
        { vodId: '2806037630', offsetSeconds: 100 }, { vodId: '2806037631', offsetSeconds: 200 },
      ] }])
      const cards = [...view.querySelectorAll('.pulse-mm-card .pulse-mm-ch')]
      const rows = [...view.querySelectorAll('.pulse-mm-row .pulse-mm-ch')]
      expect(cards[0]!.hasAttribute('data-shot')).toBe(true)
      expect(cards[0]!.querySelector('.pulse-mm-shot img')?.getAttribute('src')).toBe(made[0])
      expect(cards[0]!.querySelector('.pulse-mm-shot img')?.getAttribute('alt')).toBe('')
      expect(rows[0]!.querySelector('.pulse-mm-shot img')?.getAttribute('src')).toBe(made[1])
      // No frame kept, or anything but a JPEG, keeps the plain tile: a History row says No picture at once, and a card
      // waits for its minute (whose top emote may stand in) before it says so.
      expect(cards[1]!.hasAttribute('data-shot')).toBe(false)
      expect(cards[1]!.querySelector('.pulse-mm-shot, .pulse-mm-none')).toBeNull()
      expect(rows[1]!.querySelector('.pulse-mm-shot')).toBeNull()
      expect(rows[1]!.querySelector('.pulse-mm-none')?.textContent).toBe('No picture')
      expect(cards[0]!.querySelector('.pulse-mm-none')).toBeNull()
      expect(made).toHaveLength(2)
      // The frame stands alone: no chat line over it.
      expect(view.querySelector('svg:not(.pulse-btn-i)')).toBeNull()
      // Closing keeps the frames through the view's exit slide, then drops every one, so one turned off or signed out
      // of never shows again; opening asks again.
      await rerender({ contextVodId: '2806037629', open: false })
      expect(view.querySelectorAll('.pulse-mm-shot')).toHaveLength(2)
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
      await act(async () => { await new Promise(resolve => setTimeout(resolve, EXIT_MS + 20)) })
      expect(view.querySelector('.pulse-mm-shot')).toBeNull()
      expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).toEqual(made)
      await rerender({ contextVodId: '2806037629', open: true })
      expect(calls('KEPT_PICTURES')).toHaveLength(2)
      expect(calls('KEPT_PICTURES')[1]!.moments).toEqual(calls('KEPT_PICTURES')[0]!.moments)
      expect(made).toHaveLength(4)
      // The frames go when the panel does.
      await act(async () => { root.render(createElement('div')) })
      expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).toEqual(made)
    } finally { URL.createObjectURL = original.create; URL.revokeObjectURL = original.revoke }
  })

  it('★E: a frame answer that comes after the view closed is dropped', async () => {
    const original = URL.createObjectURL
    const created = vi.fn(() => 'blob:late')
    URL.createObjectURL = created
    try {
      const replies: Array<(value: unknown) => void> = []
      answer({
        LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('kept', { label: 'Kept frame', vodId: '2806037629', offsetSeconds: 3884 })] }),
        KEPT_PICTURES: () => new Promise(resolve => replies.push(resolve)),
        MOMENT_MINUTE: () => new Promise(() => {}),
      })
      const view = await open()
      await rerender({ open: false })
      await act(async () => { replies[0]!({ type: 'KEPT_PICTURES', pictures: [{ image: `data:image/jpeg;base64,${btoa('\xff\xd8\xff')}`, offset: 0 }] }); await settle() })
      expect(created).not.toHaveBeenCalled()
      expect(view.querySelector('.pulse-mm-shot')).toBeNull()
    } finally { URL.createObjectURL = original }
  })

  it('★E: while the frame answer is out, no tile says No picture', async () => {
    const replies: Array<(value: unknown) => void> = []
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('wait', { label: 'Waiting', streamId: '111', createdAt: minutesAgo(1) })] }),
      CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [watched('seen', { title: 'Seen', vodId: '2806037630', offsetSeconds: 100 })] }),
      KEPT_PICTURES: () => new Promise(resolve => replies.push(resolve)),
      MOMENT_MINUTE: () => ({ type: 'MOMENT_MINUTE', context: null }),
    })
    const view = await open()
    await act(async () => { await settle() })
    // The card's minute is settled (StreamPulse has none), so only the frame answer still holds the words back.
    expect(view.querySelectorAll('.pulse-mm-card .pulse-mm-ch, .pulse-mm-row .pulse-mm-ch')).toHaveLength(2)
    expect(view.querySelector('.pulse-mm-line-wait')).toBeNull()
    expect(replies.length).toBeGreaterThan(0)
    expect(view.querySelector('.pulse-mm-none, .pulse-mm-shot, .pulse-mm-stand')).toBeNull()
    // Answered with no frame: now the card and the row both say so.
    await act(async () => { replies.forEach(reply => reply({ type: 'KEPT_PICTURES', pictures: [null, null] })); await settle() })
    expect([...view.querySelectorAll('.pulse-mm-none')].map(el => el.textContent)).toEqual(['No picture', 'No picture'])
  })

  it('★E: opening again during the exit slide drops the old frames and asks afresh', async () => {
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    let made = 0
    URL.createObjectURL = vi.fn(() => `blob:again-${made++}`)
    URL.revokeObjectURL = vi.fn()
    try {
      answer({
        LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('kept', { label: 'Kept frame', vodId: '2806037629', offsetSeconds: 3884 })] }),
        KEPT_PICTURES: () => ({ type: 'KEPT_PICTURES', pictures: [{ image: `data:image/jpeg;base64,${btoa('\xff\xd8\xff')}`, offset: 0 }] }),
        MOMENT_MINUTE: () => new Promise(() => {}),
      })
      const view = await open()
      await rerender({ open: false })
      await rerender({ open: true })
      expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).toEqual(['blob:again-0'])
      expect(calls('KEPT_PICTURES')).toHaveLength(2)
      expect(view.querySelector('.pulse-mm-shot img')?.getAttribute('src')).toBe('blob:again-1')
      await act(async () => { root.render(createElement('div')) })
      expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)).toEqual(['blob:again-0', 'blob:again-1'])
    } finally { URL.createObjectURL = original.create; URL.revokeObjectURL = original.revoke }
  })

  it('History: this channel’s watched moments under day headers, each with its game, or its replay note', async () => {
    const now = Date.now()
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [] }),
      CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [
        watched('clutch', { title: 'Clutch', jumpedAt: now - 1_000, game: counterStrike }),
        watched('older', { title: 'Older', vodId: null, availability: 'unresolved', jumpedAt: now - 3 * 86_400_000, game: { name: 'Just Chatting', categoryId: '509658' } }),
        watched('elsewhere', { channel: 'forsen', title: 'Not this channel' }),
      ] }),
    })
    const view = await open()
    expect(view.querySelector('.pulse-mm-h-past')?.textContent).toBe('Historyon this channel, played 10 s or more')
    expect([...view.querySelectorAll('.pulse-mm-day h5')].map(day => day.textContent)).toEqual([dayLabel(now - 1_000, Date.now()), dayLabel(now - 3 * 86_400_000, Date.now())])
    const rows = [...view.querySelectorAll('.pulse-mm-row')]
    expect(rows).toHaveLength(2)
    expect(rows[0]!.querySelector('.pulse-mm-hm')?.textContent).toBe('Counter-Strike')
    expect(rows[0]!.querySelector('.pulse-mm-hm img.pulse-mm-g')?.getAttribute('src')).toContain('32399')
    expect(rows[0]!.querySelector('a.pulse-mm-open')?.getAttribute('aria-label')).toBe('Watch: Clutch (new tab)')
    expect(rows[1]!.querySelector('.pulse-mm-hm')?.textContent).toBe('Replay not linked yet')
    expect(rows[1]!.querySelector('a.pulse-mm-open')).toBeNull()
    // Nothing saved still says so above it.
    expect(view.textContent).toContain('Nothing saved on this channel yet.')
  })

  it('··· on a card: Copy link, Note and Remove with Undo; Escape closes the menu before the view', async () => {
    const item = save('ace', { label: 'Ace on B site', vodId: '2806037629', offsetSeconds: 3884, game: counterStrike })
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      answer({
        LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [item] }),
        REMOVE_BOOKMARK: () => ({ type: 'REMOVE_BOOKMARK', ok: true }),
        SAVE_BOOKMARK: () => ({ type: 'BOOKMARK', item: { ...item, id: 'ace-again', game: undefined } }),
      })
      const view = await open()
      const more = () => view.querySelector<HTMLButtonElement>('.pulse-mm-card .pulse-mm-more')!
      expect(more().getAttribute('aria-label')).toBe('More for Ace on B site')
      await act(async () => { more().click() })
      expect(more().getAttribute('aria-expanded')).toBe('true')
      expect(menuItems(view).map(button => button.textContent)).toEqual(['Copy link', 'Note', 'Remove'])
      expect(document.activeElement?.textContent).toBe('Copy link')
      await escape(view)
      expect(view.querySelector('.pulse-mm-menu')).toBeNull()
      expect(document.activeElement).toBe(more())
      expect(onClose).not.toHaveBeenCalled()

      await act(async () => { more().click() })
      await pickItem(view, 'Copy link')
      expect(writeText).toHaveBeenCalledWith('https://www.twitch.tv/videos/2806037629?t=3884s')
      expect(view.querySelector('.pulse-mm-status')?.textContent).toBe('Link copied.')

      await act(async () => { more().click() })
      await pickItem(view, 'Remove')
      expect(calls('REMOVE_BOOKMARK')).toEqual([{ type: 'REMOVE_BOOKMARK', id: 'ace', login: 'xqc', vodId: '2806037629' }])
      expect(view.querySelector('.pulse-mm-card')).toBeNull()
      expect(view.querySelector('.pulse-mm-status')?.textContent).toBe('Removed.Undo')
      // The card and its ··· are gone; focus waits on Undo.
      expect(document.activeElement?.textContent).toBe('Undo')

      await act(async () => { view.querySelector<HTMLButtonElement>('.pulse-mm-status button')!.click(); await settle() })
      expect(calls('SAVE_BOOKMARK')).toEqual([{ type: 'SAVE_BOOKMARK', restoreOf: 'ace', game: counterStrike,
        bookmark: { login: 'xqc', vodId: '2806037629', offsetSeconds: 3884, label: 'Ace on B site', source: 'extension' } }])
      // Back, with the game it had.
      expect(view.querySelector('.pulse-mm-card .pulse-mm-tl b')?.textContent).toBe('Ace on B site')
      expect(view.querySelector('.pulse-mm-card .pulse-mm-m')?.textContent).toBe('Counter-Strike')
      expect(view.querySelector('.pulse-mm-status')?.textContent).toBe('')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('Remove puts focus on Undo once it is drawn, even when a frame comes first', async () => {
    answer({ LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('ace', { label: 'Ace on B site', vodId: '2806037629' })] }), REMOVE_BOOKMARK: () => ({ type: 'REMOVE_BOOKMARK', ok: true }) })
    const view = await open()
    await act(async () => { view.querySelector<HTMLButtonElement>('.pulse-mm-card .pulse-mm-more')!.click() })
    // A busy tab can run the next frame before React has drawn Undo.
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { frame(0); return 0 })
    try {
      await pickItem(view, 'Remove')
      expect(view.querySelector('.pulse-mm-status')?.textContent).toBe('Removed.Undo')
      expect(document.activeElement?.textContent).toBe('Undo')
    } finally { vi.unstubAllGlobals() }
  })

  it('History’s ··· saves a moment, not one already saved, and a row with nothing to offer has no ···', async () => {
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [save('kept', { label: 'Kept', streamId: '111', offsetSeconds: 754 })] }),
      CHANNEL_HISTORY: () => ({ type: 'CHANNEL_HISTORY', items: [
        watched('same', { title: 'Same moment', vodId: null, availability: 'unresolved', streamId: '111', offsetSeconds: 754.6 }),
        watched('new', { title: 'Clutch', streamId: '222', game: counterStrike }),
      ] }),
      SAVE_BOOKMARK: () => ({ type: 'BOOKMARK', item: save('saved-now', { label: 'Clutch', streamId: '222', vodId: '2806037629', offsetSeconds: 3884, createdAt: new Date().toISOString() }) }),
      MOMENT_MINUTE: () => new Promise(() => {}),
    })
    const view = await open()
    const rows = [...view.querySelectorAll('.pulse-mm-row')]
    expect(rows[0]!.querySelector('.pulse-mm-more')).toBeNull()
    await act(async () => { rows[1]!.querySelector<HTMLButtonElement>('.pulse-mm-more')!.click() })
    expect(menuItems(view).map(button => button.textContent)).toEqual(['Copy link', 'Save'])
    await pickItem(view, 'Save')
    expect(calls('SAVE_BOOKMARK')).toEqual([{ type: 'SAVE_BOOKMARK', game: counterStrike,
      bookmark: { login: 'xqc', streamId: '222', vodId: '2806037629', offsetSeconds: 3884, label: 'Clutch', source: 'extension' } }])
    expect(view.querySelector('.pulse-mm-status')?.textContent).toBe('Saved.')
    const cards = [...view.querySelectorAll('.pulse-mm-card')]
    expect(cards.map(card => card.querySelector('.pulse-mm-tl b')?.textContent)).toEqual(['Clutch', 'Kept'])
    expect(cards[0]!.querySelector('.pulse-mm-m')?.textContent).toBe('Counter-Strike')
    // Saved now, so its menu keeps only Copy link.
    await act(async () => { rows[1]!.querySelector<HTMLButtonElement>('.pulse-mm-more')!.click() })
    expect(menuItems(view).map(button => button.textContent)).toEqual(['Copy link'])
  })

  it('drops minute reads not started yet when the view closes', async () => {
    const answers: Array<(value: unknown) => void> = []
    answer({
      LIST_BOOKMARKS: () => ({ type: 'BOOKMARKS', items: [1, 2, 3, 4, 5, 6].map(n => save(`s${n}`, { label: `Save ${n}`, streamId: String(200 + n), createdAt: minutesAgo(n) })) }),
      MOMENT_MINUTE: () => new Promise(resolve => answers.push(resolve)),
    })
    await open()
    const asks = () => calls('MOMENT_MINUTE').length
    expect(asks()).toBe(4)
    await rerender({ open: false })
    await act(async () => { answers[0]!({ type: 'MOMENT_MINUTE', context: null }); await settle() })
    expect(asks()).toBe(4)
  })

  it('is out of reach while closed', async () => {
    send.mockResolvedValue({ type: 'BOOKMARKS', items: [] } as never)
    const view = await open({ open: false })
    expect(view.hasAttribute('inert')).toBe(true)
    expect(view.hasAttribute('data-open')).toBe(false)
    // Never opened: nothing asked, nothing drawn.
    expect(send).not.toHaveBeenCalled()
    expect(view.childElementCount).toBe(0)
  })
})
