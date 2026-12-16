/**
 * One line above the bar after a press. The live player lookup can
 * supply a reason when no button exists. The injected press owns the
 * five-second rule, timer and responses from the actual control.
 */
export type ClipPressNote = {
  text: string
  /** A failure line, shown in the warning colour. */
  warn?: boolean
  /** It asks the viewer to do something, so it stays until the next press. */
  stay?: boolean
}

/** Shows a note above the bar, or clears it with null. */
export type ShowClipNote = (note: ClipPressNote | null) => void

// Only an explicit press may supply a control, or a reason it wasn't found.
// A zero-argument call only repositions the editor after a resize.
export type ClipTarget = HTMLButtonElement | string
export type ClipPresser = (...args: [] | [show: ShowClipNote, target: ClipTarget]) => void

declare global {
  var __pulseClipPress: ClipPresser | undefined
}
