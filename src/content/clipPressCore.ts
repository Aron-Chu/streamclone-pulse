/// <reference lib="es2021.weakref" />
import type { ClipPresser, ClipPressNote, ClipTarget } from '../shared/clipPressContract.ts'

export const CLIP_NOTE_PRESSED = "Pressed Twitch's Clip button"
export const CLIP_NOTE_OFF = "Twitch's Clip button is off here"
export const CLIP_NOTE_MISSING = "Couldn't find Twitch's Clip button. Press Alt+X in the player."
export const CLIP_NOTE_SIGNED_OUT = 'Sign in to Twitch to clip'

/**
 * Twitch draws its Clip control for signed-in viewers only, and signed out its
 * top bar carries a Log In button (read on a live channel and a VOD, signed
 * out, 10 Dec 2026). Alt+X needs sign-in too, so a signed-out viewer is told
 * that instead. Without that button the "Couldn't find" line stays.
 */
export const TWITCH_SIGNED_OUT_SELECTOR = '[data-a-target=login-button]'

/** A press's note shows this long, and a second press inside it is ignored: one double-tap can't make two clips. */
export const CLIP_HOLD_MS = 5000

// A resize must only move the editor opened by our button. Twitch owns the
// node and can remove it without a close event, so don't keep it alive.
let lifted: WeakRef<HTMLElement> | undefined

function alignEditor(): void {
  const editor = lifted?.deref()
  if (!editor?.offsetWidth) return
  // Twitch can rewrite its drag transform on resize. Measure without our
  // previous correction so repeated resizes cannot accumulate offsets.
  editor.style.translate = ''
  const { x, y, width, height } = editor.getBoundingClientRect()
  editor.style.translate = `${(innerWidth - width) / 2 - x}px ${(innerHeight - height) / 2 - y}px`
}

/** Lift only a newly visible editor. Never promote an arbitrary transformed ancestor. */
export function centreClipEditor(root: ParentNode): void {
  const find = () => root.querySelector<HTMLElement>(
    '[role=dialog][aria-label="Create Clip" i],[placeholder="Add a title (required)" i],[data-a-target=clip-title-input]',
  )?.closest<HTMLElement>('.react-draggable,[role=dialog],dialog')
  if (find()?.offsetWidth) return
  // Keep centering armed for the full editor wait in pressAtReplay.
  const path = location.pathname
  let attempts = 80
  const timer = setInterval(() => {
    if (location.pathname !== path) return clearInterval(timer)
    const editor = find()
    if (!--attempts || editor?.offsetWidth) clearInterval(timer)
    if (!editor?.offsetWidth || editor.popover || editor.matches(':modal')) return
    // Opening a popover adds UA colours, a border and padding. Preserve
    // Twitch's computed appearance, including any non-zero custom framing.
    const { border, padding, backgroundColor, color } = getComputedStyle(editor)
    Object.assign(editor.style, { border, padding, backgroundColor, color })
    editor.popover = 'manual'
    editor.showPopover()
    editor.style.cssText += ';position:fixed;inset:0;margin:auto;max-height:100vh;max-width:100vw;overflow:auto'
    lifted = new WeakRef(editor)
    alignEditor()
  }, 100)
}

/**
 * Live bar only. A stale player sometimes survives navigation. Hidden and
 * inert controls are never candidates, but Twitch fades real controls to
 * opacity zero at rest. If two players still qualify, leave it to the viewer.
 */
export function findTwitchClipButton(root: ParentNode): HTMLButtonElement | null {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>(
    ':is([data-a-target=video-player],.video-player,#player) button:is([data-a-target=player-clip-button],[aria-label=Clip i],[aria-label="Clip (alt+x)" i])',
  )).filter(button => button.offsetWidth && button.offsetHeight && !button.closest('[hidden],[inert]')
    && button.checkVisibility?.({ visibilityProperty: true }) !== false)
  const dedicated = buttons.filter(button => button.dataset.aTarget === 'player-clip-button')
  const choices = dedicated.length ? dedicated : buttons
  return choices.length === 1 ? choices[0] : null
}

/** A live tab owns both control lookup and the reason when none is available. */
export function resolveTwitchClipTarget(root: ParentNode): ClipTarget {
  return findTwitchClipButton(root)
    ?? (root.querySelector(TWITCH_SIGNED_OUT_SELECTOR) ? CLIP_NOTE_SIGNED_OUT : CLIP_NOTE_MISSING)
}

/** Clips turned off, subscribers only or an ad: Twitch leaves the button there but disabled. */
function isOff(button: HTMLElement): boolean {
  return (button as HTMLButtonElement).disabled || button.getAttribute('aria-disabled') === 'true'
}

/**
 * Presses Twitch's own Clip control once, so the viewer's own Twitch account
 * makes the clip in Twitch's editor. It says only what it did; Twitch's editor
 * opens in its own time, and centreClipEditor lifts it if it opens soon
 * enough. A button that is off is never pressed.
 */
export function pressTwitchClip(root: ParentNode, button: ClipTarget): ClipPressNote {
  if (typeof button === 'string') return { text: button, warn: true, stay: true }
  if (isOff(button)) return { text: CLIP_NOTE_OFF, warn: true }
  centreClipEditor(root)
  button.click()
  return { text: CLIP_NOTE_PRESSED }
}

/**
 * What the bar's Clip button calls on the viewer's click, and only then: one
 * press per five seconds, its line shown through `show` and cleared after five
 * seconds unless it asks the viewer to act.
 */
export function createClipPresser(root: ParentNode): ClipPresser {
  let last = -CLIP_HOLD_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  return (...[show, button]) => {
    if (!show || !button) return alignEditor()
    const now = Date.now()
    if (now - last < CLIP_HOLD_MS) return
    last = now
    const note = pressTwitchClip(root, button)
    clearTimeout(timer)
    show(note)
    if (!note.stay) timer = setTimeout(() => show(null), CLIP_HOLD_MS)
  }
}
