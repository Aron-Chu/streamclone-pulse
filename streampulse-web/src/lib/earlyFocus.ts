/** What stays the same about a link or button when the app draws its own copy of the served page. */
const sameAs = (element: HTMLElement) =>
  element.id || [element.tagName, element.getAttribute('href'), element.getAttribute('aria-label') ?? element.textContent?.trim()].join('|')

const matching = (root: HTMLElement, key: string) =>
  [...root.querySelectorAll<HTMLElement>('a[href], button, summary, [tabindex]')].filter((element) => sameAs(element) === key)

const lists = (from: ParentNode) => [...from.querySelectorAll('details')]
const listName = (list: HTMLElement) => `${list.className}|${list.querySelector('summary')?.textContent?.trim()}`

/** Runs `step` each time the page changes, until it says it is done or five seconds are up. Returns the way to end it sooner. */
function untilDone(root: Node, step: () => boolean, ended = () => {}): () => void {
  const watch = new MutationObserver(() => { if (step()) stop() })
  const timer = window.setTimeout(stop, 5000)
  function stop() {
    window.clearTimeout(timer)
    watch.disconnect()
    ended()
  }
  watch.observe(root, { childList: true, subtree: true })
  return stop
}

/** A list the reader opened in the served page (Help's "On this page") is open in the app's copy too, once it is there. */
export function keepEarlyOpenLists(root: HTMLElement): () => void {
  const page = [...root.children]
  return untilDone(root, () => {
    if (page[0]?.isConnected) return false
    const served = page.flatMap(lists)
    return !served.filter((list) => {
      if (!list.open) return false
      const same = (from: HTMLDetailsElement[]) => from.filter((other) => listName(other) === listName(list))
      const copy = same(lists(root))[same(served).indexOf(list)]
      if (copy) copy.open = true
      return !copy
    }).length
  })
}

/**
 * Someone can press Tab before the app has replaced the served page, and the link they reached goes with
 * it. This moves the keyboard to the app's copy of that link, as soon as it is on the page, unless the
 * reader has gone somewhere else first. Text fields look after their own (earlySearch.ts).
 */
export function keepEarlyFocus(root: HTMLElement): () => void {
  const served = root.firstElementChild
  let place: { key: string; index: number } | null = null
  const read = () => {
    const at = document.activeElement
    if (!(at instanceof HTMLElement) || at === root || !root.contains(at)) return null
    const key = sameAs(at)
    return { key, index: matching(root, key).indexOf(at) }
  }
  const follow = () => {
    // The app's own page is up and something on it has the keyboard: nothing left to hand over.
    if (served?.isConnected) place = read()
    else stop()
  }
  const left = (event: FocusEvent) => {
    const from = event.target as Node
    // A blur the reader made leaves the link on the page. The app replacing the page does not.
    if (!event.relatedTarget) queueMicrotask(() => { if (from.isConnected && document.activeElement === document.body) place = null })
  }
  const listening = new AbortController()
  const { signal } = listening
  // A page that no longer has that link, or a reader who has moved on, ends it.
  const stop = untilDone(root, () => {
    if (served?.isConnected) return false
    if (!place || document.activeElement !== document.body) return true
    const copies = matching(root, place.key)
    const copy = copies[place.index] ?? copies[0]
    // The listeners go first, so this move isn't read as the reader's own.
    if (copy) listening.abort()
    copy?.focus({ preventScroll: true })
    return Boolean(copy)
  }, () => listening.abort())
  place = read()
  document.addEventListener('focusin', follow, { signal })
  document.addEventListener('focusout', left, { signal })
  document.addEventListener('pointerdown', stop, { signal })
  return stop
}
