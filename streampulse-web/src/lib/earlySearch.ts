/**
 * What someone did in the prerendered search box before the app took it over.
 * The app mounts a fresh box in place of the server's, so the typed text, the
 * cursor and an Enter would go with the old one. This keeps them for the box
 * that replaces it, once.
 *
 * Before any script has run the box is a plain form, so Enter opens
 * /analytics?q=…; the query comes off the address here, before anything reads
 * the page's URL, and is searched for as if it had been typed on the Hub.
 */
export interface EarlyField {
  value: string
  start: number | null
  end: number | null
  /** Which end of the selection Shift and an arrow key move. */
  direction?: HTMLInputElement['selectionDirection']
  /** The cursor was in the box, and the reader had not moved on. */
  focused: boolean
}

export interface EarlySearch extends EarlyField {
  /** Enter or Search was pressed on these words. */
  submitted: boolean
}

/** How long a word that may be half-written holds the page back when nothing more is heard from it. */
const UNSURE_MS = 3000

const FIELD = 'form[data-search="hero"] input[role="combobox"]'

let take: (() => EarlySearch | null) | null = null
let idle: (() => Promise<void>) | null = null

/** Reads ?q= off the Hub's address, as a search already asked for. */
function askedFor(): EarlySearch | null {
  const url = new URL(window.location.href)
  const asked = url.searchParams.get('q')
  if (asked == null || url.pathname.replace(/\/+$/, '') !== '/analytics') return null
  url.searchParams.delete('q')
  window.history.replaceState(window.history.state, '', url)
  const value = asked.trim().slice(0, 100)
  return value ? { value, start: null, end: null, focused: false, submitted: true } : null
}

/** Call as the entry script starts, while the prerendered page is still on screen. */
export function watchEarlySearch(root: ParentNode | null = document.getElementById('root')): void {
  const asked = askedFor()
  const { pathname } = window.location
  const input = root?.querySelector<HTMLInputElement>(FIELD)
  const form = input?.form
  take = () => asked
  idle = null
  if (!input || !form) return
  let focused = document.activeElement === input
  let submitted = false
  // A word being put together before this script ran sent its start to nobody. Letters only an input method
  // types leave it open (null) until the next key or event tells.
  let composing: boolean | null = focused && /[^ -~]/.test(input.value) ? null : false
  const leave = () => { focused = submitted = false }
  const on: Record<string, (event: Event) => void> = {
    submit: (event) => {
      event.preventDefault()
      submitted = Boolean(input.value.trim())
    },
    input: (event) => {
      submitted = false
      composing = Boolean((event as InputEvent).isComposing)
    },
    keydown: (event) => {
      if ((event as KeyboardEvent).key === 'Escape') submitted = false
      composing = (event as KeyboardEvent).isComposing
    },
    focusin: (event) => { focused = event.target === input },
    focusout: (event) => {
      const to = (event as FocusEvent).relatedTarget as Node | null
      if (form.contains(to)) return
      if (to) leave()
      // The app replacing the page takes focus away too: only a box still on the page was left on purpose.
      else window.setTimeout(() => { if (input.isConnected && document.activeElement !== input) leave() })
    },
    compositionstart: () => { composing = true },
    compositionupdate: () => { composing = true },
    compositionend: () => { composing = false },
  }
  for (const type in on) form.addEventListener(type, on[type]!)
  // Replacing the box would throw away letters an input method is still putting together.
  idle = async () => {
    const until = Date.now() + UNSURE_MS
    while (composing || (composing === null && Date.now() < until)) await new Promise((done) => { setTimeout(done, 50) })
  }
  take = () => {
    if (window.location.pathname !== pathname) return null
    const { value } = input
    return value || focused ? { ...held(input), focused, submitted: submitted && Boolean(value.trim()) } : asked
  }
}

/** Resolves once no input method is mid-word in the prerendered box. */
export async function earlySearchIdle(): Promise<void> {
  await idle?.()
}

const held = (input: HTMLInputElement): EarlyField => ({
  value: input.value,
  start: input.selectionStart,
  end: input.selectionEnd,
  direction: input.selectionDirection,
  focused: input === document.activeElement,
})

/** Puts what a served field held into the app's: the words, and the cursor or selection if the reader is still there. */
export function giveBack(input: HTMLInputElement, early: EarlyField): void {
  const at = document.activeElement
  if (!early.focused || (at && at !== document.body)) {
    input.value = early.value
    return
  }
  input.focus({ preventScroll: true })
  // Typed in, not set, so Ctrl+Z still takes the words back. Where a browser won't type for a page, they are set.
  if (early.value && !(document.execCommand?.('insertText', false, early.value) && input.value === early.value)) input.value = early.value
  if (early.start != null) input.setSelectionRange(early.start, early.end ?? early.start, early.direction ?? undefined)
}

let fields = new Map<string, EarlyField>()

/** Keeps what was typed into the page's named text fields, just before the app replaces them. */
export function keepEarlyFields(root: ParentNode): void {
  fields = new Map([...root.querySelectorAll<HTMLInputElement>('input[type="text"][id]')]
    .map((input) => [input.id, held(input)] as const)
    .filter(([, kept]) => kept.value || kept.focused))
}

/** What a field held before the app mounted it, once; nothing for a field opened later. */
export function takeEarlyField(id: string): EarlyField | undefined {
  const kept = fields.get(id)
  fields.delete(id)
  return kept
}

/** What the prerendered box held, for the first box that mounts in its place. Later calls get nothing. */
export function takeEarlySearch(): EarlySearch | null {
  const read = take
  take = null
  return read?.() ?? null
}
