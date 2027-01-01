/// <reference lib="es2021.weakref" />
import type { ClipPresser } from '../shared/clipPressContract.ts'

// A resize must only move the editor opened by our button. Twitch owns the
// node and can remove it without a close event, so don't keep it alive.
let lifted: WeakRef<HTMLElement> | undefined

function alignEditor(): void {
  const editor = lifted?.deref()
  if (!editor?.offsetWidth) return window.removeEventListener('resize', alignEditor)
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
    window.addEventListener('resize', alignEditor)
    alignEditor()
  }, 100)
}

/** Only the verified replay handoff can supply a player control. A second
 * invocation cannot press again, even if Twitch ignores the first click. */
export function createClipPresser(root: ParentNode): ClipPresser {
  let pressed = false
  return button => {
    if (pressed || !button.isConnected || button.disabled || button.getAttribute('aria-disabled') === 'true') return
    pressed = true
    centreClipEditor(root)
    button.click()
  }
}
