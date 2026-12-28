/**
 * What content/chat-frames.js hands content/chat-effects.js: the part of the
 * chat's stylesheet that would not fit in it. The worker lists both files, this
 * one first (src/background/chatEffectsRuntime.ts), so it is there when the
 * effects start. Text only; it draws and reads nothing.
 */
declare global {
  var __pulseChatFrames: string | undefined
}

export {}
