/** Injected in the isolated world of the new replay tab only. */
export type ClipPresser = (control: HTMLButtonElement) => void
declare global {
  var __pulseClipPress: ClipPresser | undefined
}
