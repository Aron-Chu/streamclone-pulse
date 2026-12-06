// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { LibraryWorkspace } from './LibraryWorkspace.tsx'
import { createDemoSnapshot } from '../../../docs/pulse-extension/monetization-mockups/library-workflow/demoRepository.ts'
import type { LibraryCommand, LibraryMoment, LibraryRepository, LibrarySnapshot } from './model.ts'

const arrival = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../shared/momentArrival.ts', () => ({ rememberMomentArrival: arrival }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
// jsdom does not implement native modal behavior.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value() { this.setAttribute('open', '') } },
  close: { configurable: true, value() { this.removeAttribute('open') } },
})

let root: Root | undefined
let container: HTMLDivElement

/** A repository that records each change and applies the ones these tests make. */
function recording(start: LibrarySnapshot) {
  let current = start
  const commands: LibraryCommand[] = []
  const apply = (snapshot: LibrarySnapshot, command: LibraryCommand): LibrarySnapshot => {
    switch (command.kind) {
      case 'unsave': return { ...snapshot, moments: snapshot.moments.flatMap(m => m.id !== command.id ? [m] : m.jumpedAt === undefined ? [] : [{ ...m, savedAt: undefined, note: '' }]) }
      case 'save': return { ...snapshot, moments: [...snapshot.moments.filter(m => m.id !== command.reference.id),
        { ...snapshot.moments.find(m => m.id === command.reference.id), ...command.reference, note: '', savedAt: command.savedAt ?? Date.now() } as LibraryMoment] }
      case 'remove-visit': return { ...snapshot, moments: snapshot.moments.flatMap(m => m.id !== command.reference.id ? [m] : m.savedAt === undefined ? [] : [{ ...m, jumpedAt: undefined }]) }
      case 'preferences': return { ...snapshot, preferences: command.value }
      default: return snapshot
    }
  }
  const repository: LibraryRepository = { load: async () => structuredClone(current),
    execute: async command => { commands.push(command); current = apply(current, command); return structuredClone(current) },
    export: async () => '' }
  return { repository, commands }
}

async function render(repository: LibraryRepository, extra: { onShowMoments?: (moments: readonly LibraryMoment[]) => void, initialView?: 'saved' | 'recent' } = {}) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  await act(async () => { root!.render(<LibraryWorkspace repository={repository} part="moments" onExport={() => {}} {...extra} />); await new Promise(r => setTimeout(r, 5)) })
  await act(async () => { await new Promise(r => setTimeout(r, 5)) })
}
async function press(element: Element | null | undefined) {
  if (!element) throw new Error('Missing element')
  await act(async () => { (element as HTMLElement).click(); await new Promise(r => setTimeout(r, 5)) })
}
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const cards = () => [...container.querySelectorAll<HTMLElement>('.pl-mm-grid > .pulse-mm-card')]
const rows = () => [...container.querySelectorAll<HTMLElement>('.pulse-mm-past > .pulse-mm-row')]
/** A History row shows no title (★N1): its ··· names it. */
const named = (row: HTMLElement) => row.querySelector('.pulse-mm-more')?.getAttribute('aria-label')
const more = (title: string) => container.querySelector<HTMLButtonElement>(`button[aria-label^="More for ${title}"]`)
const menu = () => document.querySelector<HTMLElement>('.pl-mm-menu')
const item = (text: string) => [...(menu()?.querySelectorAll<HTMLElement>('button, a') ?? [])].find(b => b.textContent === text)
const status = () => container.querySelector('.pl-feedback[role="status"]')?.textContent

beforeEach(() => { arrival.mockClear() })
afterEach(async () => { await act(async () => root?.unmount()); document.body.replaceChildren(); vi.unstubAllGlobals() })

describe('My Moments on the StreamPulse page (★M1)', () => {
  it('lists Saved as window cards and History as rows on one page, with no tabs', async () => {
    await render(recording(createDemoSnapshot('ready')).repository)
    expect(container.querySelector('[role="tablist"]')).toBeNull()
    expect(container.querySelector('.pl-moment')).toBeNull()
    expect([...container.querySelectorAll('.pl-mm h3')].map(h => h.textContent)).toEqual(['Saved', 'History'])
    expect(cards().map(card => card.textContent)).toEqual([
      expect.stringContaining('Halloween: The Game'), expect.stringContaining('Reaction worth keeping'), expect.stringContaining('Live source'),
    ])
    expect(rows().map(named)).toEqual(['More for Chat spike after the reveal', 'More for Reaction worth keeping'])
    // One slim search line, and the channel switch set to All channels.
    expect(container.querySelector<HTMLInputElement>('.pl-mm-bar input[type="search"]')?.placeholder).toBe('Search channel, title or note')
    expect(container.querySelector('.pl-mm-bar [role="combobox"]')?.textContent).toContain('All channels')
    // History keeps its only switch, in its header.
    expect(container.querySelector('.pl-mm-history-head button[role="switch"]')).not.toBeNull()
  })

  it('narrows both lists by search and by channel, and clears back', async () => {
    await render(recording(createDemoSnapshot('ready')).repository)
    const search = container.querySelector<HTMLInputElement>('.pl-mm-bar input')!
    await type(search, 'reveal')
    expect(cards()).toHaveLength(0)
    expect(container.textContent).toContain('No saves match.')
    expect(rows()).toHaveLength(1)
    await type(search, 'nothing like this')
    expect(container.textContent).toContain('No matching moments')
    await press([...container.querySelectorAll('button')].find(b => b.textContent === 'Clear filters'))
    expect(cards()).toHaveLength(3)
    expect(document.activeElement).toBe(container.querySelector('.pl-mm-bar input'))

    await press(container.querySelector('.pl-mm-bar [role="combobox"]'))
    await press([...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.startsWith('pixelharbor')))
    expect(cards().map(card => card.textContent)).toEqual([expect.stringContaining('Reaction worth keeping')])
    expect(rows().map(named)).toEqual(['More for Reaction worth keeping'])
  })

  it('removes a save from its ··· menu, with Undo', async () => {
    const { repository, commands } = recording(createDemoSnapshot('ready'))
    await render(repository)
    await press(more('Halloween'))
    expect(more('Halloween')?.getAttribute('aria-expanded')).toBe('true')
    expect([...menu()!.querySelectorAll('button, a')].map(b => b.textContent)).toEqual(['Edit note', 'Analytics', 'Remove'])
    expect(document.activeElement).toBe(item('Edit note'))
    await press(item('Remove'))
    expect(menu()).toBeNull()
    expect(commands[commands.length - 1]).toEqual({ kind: 'unsave', id: 'one' })
    expect(status()).toBe('Removed from Saved.')
    expect(cards()).toHaveLength(2)
    // The removed card's ··· is gone: focus waits on Undo.
    expect(document.activeElement?.textContent).toBe('Undo')
    await press([...container.querySelectorAll('button')].find(b => b.textContent === 'Undo'))
    // Saved again, then its note put back.
    expect(commands.slice(-2)).toMatchObject([{ kind: 'save', reference: { id: 'one' } }, { kind: 'edit', note: 'Come back to this part of the Halloween stream.' }])
    expect(cards()).toHaveLength(3)
  })

  it('opens a ··· menu above its ··· when, under it, the menu would run past the bottom', async () => {
    await render(recording(createDemoSnapshot('ready')).repository)
    // jsdom has no layout: the page is 800 tall, the ··· 600 down, and a menu under it 220 tall.
    const height = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
    const opener = more('Halloween')!
    vi.spyOn(opener, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 300, y: 600, width: 28, height: 24 }))
    const box = vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLDivElement) {
      const top = Number.parseFloat(this.style.top)
      return DOMRect.fromRect({ x: 200, y: Number.isFinite(top) ? top : 380, width: 132, height: 220 })
    })
    try {
      await press(opener)
      expect(menu()!.style.top).toBe('')
      expect(menu()!.style.bottom).toBe('204px')
      expect(document.activeElement).toBe(item('Edit note'))
    } finally { box.mockRestore(); height.mockRestore() }
  })

  it('keeps a ··· menu open through a scroll that leaves its ··· in place, and closes it once the ··· moves', async () => {
    await render(recording(createDemoSnapshot('ready')).repository)
    const opener = more('Halloween')!
    let top = 600
    const rect = vi.spyOn(opener, 'getBoundingClientRect').mockImplementation(() => DOMRect.fromRect({ x: 300, y: top, width: 28, height: 24 }))
    try {
      await press(opener)
      expect(menu()).not.toBeNull()
      await act(async () => { window.dispatchEvent(new Event('scroll')) })
      expect(menu()).not.toBeNull()
      top = 560
      await act(async () => { window.dispatchEvent(new Event('scroll')) })
      expect(menu()).toBeNull()
    } finally { rect.mockRestore() }
  })

  it('hands focus back to the ··· on a Tab that would leave its menu', async () => {
    // The menu sits at the end of the page: leaving it would land on the footer, or out of the page.
    const tab = (shiftKey: boolean) => act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
    })
    await render(recording(createDemoSnapshot('ready')).repository)
    await press(more('Halloween'))
    expect(document.activeElement).toBe(item('Edit note'))
    await tab(true)
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(more('Halloween'))
    await press(more('Halloween'))
    item('Remove')!.focus()
    await tab(false)
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(more('Halloween'))
    // Between items, Tab is the browser's: the menu stays open.
    await press(more('Halloween'))
    await tab(false)
    expect(menu()).not.toBeNull()
  })

  it('saves, copies and removes a History entry from its ··· menu', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const { repository, commands } = recording(createDemoSnapshot('ready'))
    await render(repository)
    await press(more('Chat spike'))
    expect([...menu()!.querySelectorAll('button, a')].map(b => b.textContent)).toEqual(['Copy link', 'Save', 'Remove from History'])
    await press(item('Copy link'))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('twitch.tv/videos/9999999993'))
    expect(status()).toBe('Link copied.')
    await press(more('Chat spike'))
    await press(item('Save'))
    expect(commands[commands.length - 1]).toMatchObject({ kind: 'save', reference: { id: 'two' } })
    expect(cards()).toHaveLength(4)
    // Saved now: History's menu no longer offers Save.
    await press(rows()[0]!.querySelector('.pulse-mm-more'))
    expect(item('Save')).toBeUndefined()
    await press(item('Remove from History'))
    expect(commands[commands.length - 1]).toMatchObject({ kind: 'remove-visit', reference: { id: 'two' } })
    expect(rows()).toHaveLength(1)
  })

  it('opens the note editor from a save, and Escape closes the menu back onto its ···', async () => {
    await render(recording(createDemoSnapshot('ready')).repository)
    await press(more('Halloween'))
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(more('Halloween'))
    await press(more('Halloween'))
    await press(item('Edit note'))
    expect(document.querySelector<HTMLTextAreaElement>('dialog[open] textarea')?.value).toBe('Come back to this part of the Halloween stream.')
  })

  it('opening a replay leaves the note the panel locks it by, and tells the page what it lists', async () => {
    const shown = vi.fn()
    await render(recording(createDemoSnapshot('ready')).repository, { onShowMoments: shown })
    // Each moment once, though "Reaction worth keeping" is both saved and watched.
    expect(shown).toHaveBeenCalledTimes(1)
    expect(shown.mock.calls[0]![0].map((moment: LibraryMoment) => moment.id)).toEqual(['one', 'three', 'four', 'two'])
    const stop = (event: Event) => event.preventDefault()
    document.addEventListener('click', stop, { capture: true })
    await press(rows()[0]!.querySelector('a.pulse-mm-open'))
    document.removeEventListener('click', stop, { capture: true })
    expect(arrival).toHaveBeenCalledWith(expect.objectContaining({ vodId: '9999999993', offsetSeconds: 2284, source: 'library', login: 'lunaroom' }))
    expect(status()).toBe('Opened on Twitch.')
  })

  it('turns History on from its header, with the empty states for off and on', async () => {
    const { repository, commands } = recording(createDemoSnapshot('new'))
    await render(repository)
    expect(container.querySelector('.pl-mm-bar')).toBeNull()
    expect(container.textContent).toContain('No saves yet.')
    expect(container.textContent).toContain('History is off.')
    await press(container.querySelector('button[role="switch"]'))
    expect(commands).toEqual([{ kind: 'preferences', value: { captureHistory: true, retentionDays: 90 } }])
    expect(container.textContent).toContain('Jump to a moment and watch it for 10 seconds.')
  })

  it('brings History into view when opened on it (#moments-history, the panel toast’s View)', async () => {
    const scrolled: Element[] = []
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn(function (this: Element) { scrolled.push(this) }) })
    try {
      await render(recording(createDemoSnapshot('ready')).repository, { initialView: 'recent' })
      const head = container.querySelector('.pl-mm-history-head')
      expect(head?.querySelector('h3')?.textContent).toBe('History')
      expect(scrolled).toEqual([head])
    } finally { delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView }
  })
})
