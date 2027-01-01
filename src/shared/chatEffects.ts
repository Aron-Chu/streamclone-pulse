/**
 * Chat effects: a chat message that starts with a colour, a motion and a
 * frame, or any of the three in that order, like `gold:wave:sign: hi`, plays
 * once for everyone with StreamPulse. Everyone else sees exactly what was
 * typed, so nothing is hidden from them.
 *
 * Ported from the reviewed looks board (streampulse-sdlc
 * artifacts/extension-polish-audit-20261126/looks/effects.js): the same seven
 * colours, four motions and parse. Only the viewer's own Twitch tab reads the
 * message, to look at its first words; nothing is stored or sent.
 */

/**
 * Viewer setting (storage.sync, readable by content/chat-effects.js): true is
 * on, false is off. Whether they move is Settings > Panel > Motion
 * (panelMotion.ts). 'colours' is the No motion this setting had of its own
 * in 0.3.1 to 0.3.3: it is still read, and the next pick in either place
 * replaces it.
 */
export const CHAT_EFFECTS_KEY = 'chatEffectsEnabled'
export const DEFAULT_CHAT_EFFECTS = true

/** 'colours', no motion, shows each colour, whisper's grey and each frame at rest, with no motion, scramble or chant rail; reduced motion gets the same. */
export type ChatEffectsMode = 'all' | 'colours' | 'off'

export function chatEffectsMode(stored: unknown): ChatEffectsMode {
  return stored === false ? 'off' : stored === 'colours' ? 'colours' : 'all'
}

/** [on dark chat, on light chat]; each at least 4.5:1 on Twitch's chat (tests pin it). */
export const CHAT_EFFECT_COLOURS = {
  gold: ['#facc15', '#a16207'],
  red: ['#f87171', '#b91c1c'],
  green: ['#4ade80', '#15803d'],
  cyan: ['#22d3ee', '#0e7490'],
  violet: ['#c4b5fd', '#6d28d9'],
  white: ['#fafafa', '#18181b'],
  glow: ['#fde68a', '#92400e'],
  // A tube behind the message (neon board ★N2, 11 Dec); chatEffectsCss draws it.
  neon: ['#ffe6f7', '#be185d'],
} as const

export type ChatEffectColour = keyof typeof CHAT_EFFECT_COLOURS

/**
 * Rolls through the words · each letter hops once · a small tremble · slides
 * in from the left · symbols lock into letters · an italic aside that settles
 * to grey · two heartbeats · colours roll along the line · the words march in
 * from the right. The words stay English in every language.
 */
export const CHAT_EFFECT_MOTIONS = ['wave', 'bounce', 'shake', 'slide', 'decode', 'whisper', 'pulse', 'roll', 'scroll'] as const

export type ChatEffectMotion = typeof CHAT_EFFECT_MOTIONS[number]

/** The third word: a frame round the whole chat line (src/content/chatFrames.ts draws them). */
export const CHAT_EFFECT_FRAMES = ['sign', 'trail', 'storm', 'circuit', 'outrun', 'arcade', 'pixel', 'crt', 'vhs', 'tape', 'fire', 'frost', 'aqua', 'bloom', 'gilded', 'rune', 'holo', 'ink', 'ticket', 'signal'] as const

export type ChatEffectFrame = typeof CHAT_EFFECT_FRAMES[number]

export interface ChatEffectPrefix {
  colour: ChatEffectColour | null
  motion: ChatEffectMotion | null
  frame: ChatEffectFrame | null
  /** Characters the prefix takes, trailing spaces included. */
  length: number
}

/**
 * Lowercase only: "White: Nf3", "Red: top" or "Gold: 12k" are ordinary
 * messages, and decorating them would hide their first word from Pulse viewers.
 */
const WORD = /^([a-z]+):\s*/

function isColour(word: string): word is ChatEffectColour {
  return Object.prototype.hasOwnProperty.call(CHAT_EFFECT_COLOURS, word)
}

function isMotion(word: string): word is ChatEffectMotion {
  return (CHAT_EFFECT_MOTIONS as readonly string[]).includes(word)
}

/** An optional colour, then an optional motion, then an optional frame, each ending in a colon. Null when none starts the text. */
export function readChatEffectPrefix(text: string): ChatEffectPrefix | null {
  let colour: ChatEffectColour | null = null
  let motion: ChatEffectMotion | null = null
  let frame: ChatEffectFrame | null = null
  let length = 0
  let match = WORD.exec(text)
  const first = match?.[1]
  if (match && first && isColour(first)) {
    colour = first
    length = match[0].length
    match = WORD.exec(text.slice(length))
  }
  const next = match?.[1]
  if (match && next && isMotion(next)) {
    motion = next
    length += match[0].length
    match = WORD.exec(text.slice(length))
  }
  const last = match?.[1]
  if (match && last && (CHAT_EFFECT_FRAMES as readonly string[]).includes(last)) {
    frame = last as ChatEffectFrame
    length += match[0].length
  }
  return colour || motion || frame ? { colour, motion, frame, length } : null
}

/** The board's parse: the prefix and what follows it, or null when nothing follows. */
export function parseChatEffect(text: string): { colour: ChatEffectColour | null; motion: ChatEffectMotion | null; frame: ChatEffectFrame | null; body: string } | null {
  const prefix = readChatEffectPrefix(text)
  if (!prefix) return null
  const body = text.slice(prefix.length)
  return body.trim() ? { colour: prefix.colour, motion: prefix.motion, frame: prefix.frame, body } : null
}

export async function getChatEffectsMode(): Promise<ChatEffectsMode> {
  try {
    const stored = await chrome.storage.sync.get(CHAT_EFFECTS_KEY)
    return chatEffectsMode(stored[CHAT_EFFECTS_KEY])
  } catch {
    return 'all'
  }
}

/** On with or without motion: the worker registers content/chat-effects.js for both. */
export async function getChatEffectsEnabled(): Promise<boolean> {
  return (await getChatEffectsMode()) !== 'off'
}

export async function setChatEffectsMode(mode: ChatEffectsMode): Promise<void> {
  await chrome.storage.sync.set({ [CHAT_EFFECTS_KEY]: mode === 'all' ? true : mode === 'off' ? false : 'colours' })
}
