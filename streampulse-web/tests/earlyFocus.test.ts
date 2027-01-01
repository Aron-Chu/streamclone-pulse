import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepEarlyFocus, keepEarlyOpenLists } from '../src/lib/earlyFocus'

const PAGE = '<div><a href="#main">Skip to main content</a><nav><a href="/help">Help</a></nav><main id="main" tabindex="-1"><a href="/help">Help</a><button>Copy</button><input id="link" type="text"></main></div>'

let root: HTMLElement
let stop = () => {}

/** The app draws its own copy of the page in place of the served one. */
const takeOver = async (html = PAGE) => {
  root.innerHTML = html
  await Promise.resolve()
}
const at = () => document.activeElement
const links = () => root.querySelectorAll<HTMLElement>('a')

describe('a reader already on a link when the app takes the page over', () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="root">${PAGE}</div><button id="outside">Outside</button>`
    root = document.getElementById('root')!
  })
  afterEach(() => { stop(); vi.useRealTimers(); document.body.replaceChildren() })

  it('stays on the skip link', async () => {
    links()[0]!.focus()
    stop = keepEarlyFocus(root)
    await takeOver()
    expect(at()).toBe(links()[0])
  })

  it('stays on the second of two equal links, and follows a Tab made while the app starts', async () => {
    links()[0]!.focus()
    stop = keepEarlyFocus(root)
    links()[2]!.focus()
    await takeOver()
    expect(at()).toBe(links()[2])
  })

  it('stays in the main part after the skip link was used', async () => {
    root.querySelector<HTMLElement>('#main')!.focus()
    stop = keepEarlyFocus(root)
    await takeOver()
    expect(at()).toBe(root.querySelector('#main'))
  })

  it('finds a link that arrives after the rest of the page', async () => {
    links()[2]!.focus()
    stop = keepEarlyFocus(root)
    await takeOver('<div>Loading</div>')
    expect(at()).toBe(document.body)
    await takeOver()
    expect(at()).toBe(links()[2])
  })

  it('takes no focus when the reader had none, or had let go of it', async () => {
    stop = keepEarlyFocus(root)
    await takeOver()
    expect(at()).toBe(document.body)
    stop()
    links()[0]!.focus()
    stop = keepEarlyFocus(root)
    links()[0]!.blur()
    await Promise.resolve()
    await takeOver()
    expect(at()).toBe(document.body)
  })

  it('never pulls a reader back from where they went next', async () => {
    links()[2]!.focus()
    stop = keepEarlyFocus(root)
    await takeOver('<div>Loading</div>')
    document.getElementById('outside')!.focus()
    await takeOver()
    expect(at()).toBe(document.getElementById('outside'))
    document.getElementById('outside')!.blur()
    await takeOver()
    expect(at()).toBe(document.body)
  })

  it('stops looking once the reader clicks, or after five seconds', async () => {
    vi.useFakeTimers()
    links()[2]!.focus()
    stop = keepEarlyFocus(root)
    await takeOver('<div>Loading</div>')
    document.dispatchEvent(new Event('pointerdown'))
    await takeOver()
    expect(at()).toBe(document.body)
    links()[2]!.focus()
    stop = keepEarlyFocus(root)
    await takeOver('<div>Loading</div>')
    vi.advanceTimersByTime(5000)
    await takeOver()
    expect(at()).toBe(document.body)
  })
})

describe('a list opened in the served page', () => {
  const HELP = '<div><details class="doc-rail"><summary>On this page</summary><a href="#a">A</a></details><details class="qa"><summary>Is it free?</summary>Yes</details><details class="qa"><summary>Is it safe?</summary>Yes</details></div>'
  const open = () => [...root.querySelectorAll('details')].map((list) => list.open)
  beforeEach(() => {
    document.body.innerHTML = `<div id="root">${HELP}</div>`
    root = document.getElementById('root')!
  })
  afterEach(() => { stop(); vi.useRealTimers(); document.body.replaceChildren() })

  it('is open in the app’s copy, even when the reader tapped it with a finger or it arrives late', async () => {
    root.querySelectorAll('details')[0]!.open = true
    stop = keepEarlyOpenLists(root)
    document.dispatchEvent(new Event('pointerdown'))
    root.querySelectorAll('details')[2]!.open = true // opened while the app starts
    await takeOver('<div>Loading</div>')
    await takeOver(HELP)
    expect(open()).toEqual([true, false, true])
  })

  it('stays as the reader leaves it after that', async () => {
    root.querySelectorAll('details')[0]!.open = true
    stop = keepEarlyOpenLists(root)
    await takeOver(HELP)
    root.querySelectorAll('details')[0]!.open = false
    root.append(document.createElement('p'))
    await Promise.resolve()
    expect(open()).toEqual([false, false, false])
  })

  it('opens nothing the reader had not opened', async () => {
    stop = keepEarlyOpenLists(root)
    await takeOver(HELP)
    expect(open()).toEqual([false, false, false])
  })
})
