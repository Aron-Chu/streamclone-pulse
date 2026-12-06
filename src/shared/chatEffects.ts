/**
 * Chat effects: a chat message that starts with a colour, a motion, or both,
 * like `gold:wave: hi`, plays once for everyone with StreamPulse. Everyone
 * else sees exactly what was typed, so nothing is hidden from them.
 *
 * Ported from the reviewed looks board (streampulse-sdlc
 * artifacts/extension-polish-audit-20261126/looks/effects.js): the same seven
 * colours, four motions and parse. Only the viewer's own Twitch tab reads the
 * message, to look at its first words; nothing is stored or sent.
 */

/** Viewer setting (storage.sync, readable by content/chat-effects.js). */
export const CHAT_EFFECTS_KEY = 'chatEffectsEnabled'
export const DEFAULT_CHAT_EFFECTS = true

/** [on dark chat, on light chat]; each at least 4.5:1 on Twitch's chat (tests pin it). */
export const CHAT_EFFECT_COLOURS = {
  gold: ['#facc15', '#a16207'],
  red: ['#f87171', '#b91c1c'],
  green: ['#4ade80', '#15803d'],
  cyan: ['#22d3ee', '#0e7490'],
  violet: ['#c4b5fd', '#6d28d9'],
  white: ['#fafafa', '#18181b'],
  glow: ['#fde68a', '#92400e'],
} as const

export type ChatEffectColour = keyof typeof CHAT_EFFECT_COLOURS

/** Rolls through the words · each letter hops once · a small tremble · slides in from the left. */
export const CHAT_EFFECT_MOTIONS = ['wave', 'bounce', 'shake', 'slide'] as const

export type ChatEffectMotion = typeof CHAT_EFFECT_MOTIONS[number]

export interface ChatEffectPrefix {
  colour: ChatEffectColour | null
  motion: ChatEffectMotion | null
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

/** An optional colour, then an optional motion, each ending in a colon. Null when neither starts the text. */
export function readChatEffectPrefix(text: string): ChatEffectPrefix | null {
  let colour: ChatEffectColour | null = null
  let motion: ChatEffectMotion | null = null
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
  }
  return colour || motion ? { colour, motion, length } : null
}

/** The board's parse: the prefix and what follows it, or null when nothing follows. */
export function parseChatEffect(text: string): { colour: ChatEffectColour | null; motion: ChatEffectMotion | null; body: string } | null {
  const prefix = readChatEffectPrefix(text)
  if (!prefix) return null
  const body = text.slice(prefix.length)
  return body.trim() ? { colour: prefix.colour, motion: prefix.motion, body } : null
}

export async function getChatEffectsEnabled(): Promise<boolean> {
  try {
    const stored = await chrome.storage.sync.get(CHAT_EFFECTS_KEY)
    return (stored[CHAT_EFFECTS_KEY] ?? DEFAULT_CHAT_EFFECTS) !== false
  } catch {
    return DEFAULT_CHAT_EFFECTS
  }
}

export async function setChatEffectsEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.sync.set({ [CHAT_EFFECTS_KEY]: enabled })
}
