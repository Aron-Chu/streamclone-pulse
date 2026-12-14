/**
 * Round 2 shared sample data: the home demo's made-up stream (streampulse_demo, a ginger cat streaming itself from a
 * store shelf, 3:00:00 long, 9,381 messages, as in the 0.3.0 panel pictures). Every figure here is sample data.
 *
 * The four moments are Aron's (12 Dec): 0:02:00 the cat finds the cans (curiosity), 1:12:00 it nearly knocks them
 * over (suspense), 1:37:00 the whole pyramid comes down (chat explodes), 2:58:00 it stares into the camera (laughter).
 * The 1:37:00 moment carries the exact figures of the 0.3.0 panel picture (209 chat/min, 89 emotes/min, 1,679
 * viewers, pulseHype 33, lolWave 22, ggClap 11). The others are authored to match it in scale.
 *
 * Every direction imports this file, so the clips, the chat, the counts and the timeline agree everywhere.
 * Do not edit it in a direction's folder: ask the lead (the chat that wrote the brief) for a change.
 */

export const STREAM_SECONDS = 3 * 3600
export const STREAM_MINUTES = 180
export const TOTAL_MESSAGES = 9381
export const CHANNEL = 'streampulse_demo'

export type EmoteName = 'pulseHype' | 'lolWave' | 'wowPop' | 'ggClap'
export type MomentId = 'curious' | 'nearmiss' | 'collapse' | 'stare'
export type Reaction = 'Curiosity' | 'Suspense' | 'Chat explodes' | 'Laughter'
export type Piece = string | { e: EmoteName }

export interface ChatLine {
  name: string
  color: string
  text: readonly Piece[]
  /** Seconds from the moment (negative = before it). The clip's chat arrives on this clock. */
  at: number
}

export interface Moment {
  id: MomentId
  /** Minute index on the timeline (0..179). */
  minute: number
  /** Stream second of the moment (the peak second). */
  second: number
  /** What happened on stream, in a few plain words. Must be true of the clip without reading chat. */
  title: string
  /** One line a viewer could say about the clip with the sound off. */
  scene: string
  reaction: Reaction
  /** The panel's own reason label. */
  kind: 'Chat spike' | 'Emote spike'
  viewers: number
  /** Chat messages in the moment's minute. */
  chat: number
  /** Emote uses in the moment's minute. */
  emotes: number
  /** Top three emotes in the moment's minute, with their counts. */
  top: readonly (readonly [EmoteName, number])[]
  /** Chat in the clip window, in arrival order. */
  lines: readonly ChatLine[]
}

/** The clip window around each moment: Jump in VOD lands 5 s before the moment, the clip runs 3 s past it. */
export const CLIP_BEFORE = 5
export const CLIP_AFTER = 3

// Made-up chatters (the first ten are the current home demo's).
const C = {
  quietfox: '#94a3b8', kayto: '#8ab4ff', wisp: '#34d399', lumen: '#fbbf24', pixelmoth: '#ff7fbf', gr4vy: '#34d399',
  nub_irl: '#fbbf24', zeph: '#c4b5fd', mochi_rae: '#f87171', arro: '#f87171', saltlamp: '#7dd3fc', juno_k: '#fda4af',
  cobble: '#a3e635', fernweh: '#fdba74', tinmouse: '#93c5fd', ollie_b: '#5eead4',
} as const
type Who = keyof typeof C
const e = (name: EmoteName) => ({ e: name })
const say = (at: number, name: Who, ...text: Piece[]): ChatLine => ({ name, color: C[name], text, at })

export const MOMENTS: readonly Moment[] = [
  {
    id: 'curious', minute: 2, second: 120, title: 'Finds the cans', reaction: 'Curiosity', kind: 'Chat spike',
    scene: 'The cat notices the can pyramid, leans in, sniffs the top can and gives it one careful pat. Nothing falls.',
    viewers: 612, chat: 74, emotes: 38, top: [['wowPop', 17], ['lolWave', 9], ['pulseHype', 5]],
    lines: [
      say(-4.2, 'quietfox', 'is he allowed up there'), say(-2.9, 'kayto', 'what aisle is this'),
      say(-1.4, 'lumen', 'he sees them'), say(-0.6, 'saltlamp', 'oh no he found the cans'),
      say(0.1, 'pixelmoth', 'DONT ', e('wowPop')), say(0.4, 'gr4vy', 'sniff sniff'),
      say(0.8, 'mochi_rae', e('wowPop'), ' the pat'), say(1.2, 'zeph', 'hes just looking'),
      say(1.7, 'wisp', 'cat inspector ', e('lolWave')), say(2.3, 'juno_k', e('wowPop'), e('wowPop')),
    ],
  },
  {
    id: 'nearmiss', minute: 72, second: 4320, title: 'Almost knocks them over', reaction: 'Suspense', kind: 'Chat spike',
    scene: 'The cat bumps the pyramid. The top can tips to the edge and teeters, then settles back. The cat freezes.',
    viewers: 1604, chat: 131, emotes: 44, top: [['wowPop', 24], ['pulseHype', 9], ['lolWave', 6]],
    lines: [
      say(-4.0, 'saltlamp', 'hes eyeing the pyramid'), say(-2.6, 'juno_k', 'dont you dare'),
      say(-1.1, 'cobble', 'careful careful'), say(-0.3, 'fernweh', 'OH'),
      say(0.1, 'kayto', 'NO NO NO ', e('wowPop')), say(0.3, 'gr4vy', 'ITS TIPPING'), say(0.6, 'mochi_rae', 'HOLD'),
      say(1.0, 'wisp', e('wowPop'), e('wowPop'), e('wowPop')), say(1.5, 'nub_irl', 'it held??'),
      say(1.9, 'zeph', 'my heart ', e('pulseHype')), say(2.4, 'tinmouse', 'he froze lol ', e('lolWave')),
    ],
  },
  {
    id: 'collapse', minute: 97, second: 5820, title: 'The whole pyramid comes down', reaction: 'Chat explodes', kind: 'Chat spike',
    scene: 'Two taps, then a shove: every can in the pyramid falls off the shelf while the cat watches.',
    viewers: 1679, chat: 209, emotes: 89, top: [['pulseHype', 33], ['lolWave', 22], ['ggClap', 11]],
    lines: [
      say(-4.4, 'quietfox', 'hes looking at it again'), say(-3.0, 'lumen', 'no'), say(-1.6, 'kayto', 'he wouldnt'),
      say(-0.4, 'pixelmoth', 'HE WOULD ', e('pulseHype')), say(0.1, 'gr4vy', 'THE PYRAMID ', e('pulseHype'), e('pulseHype')),
      say(0.3, 'mochi_rae', 'ITS ALL GOING'), say(0.5, 'nub_irl', e('pulseHype'), ' ', e('pulseHype'), ' ', e('pulseHype')),
      say(0.8, 'zeph', 'LMAOOO ', e('lolWave')), say(1.1, 'wisp', 'clip it clip it'), say(1.4, 'arro', e('ggClap'), ' gg store'),
      say(1.8, 'saltlamp', 'every single can'), say(2.2, 'juno_k', 'he looked at us first ', e('lolWave')),
      say(2.6, 'tinmouse', e('ggClap'), e('ggClap')),
    ],
  },
  {
    id: 'stare', minute: 178, second: 10680, title: 'Stares into the camera', reaction: 'Laughter', kind: 'Emote spike',
    scene: 'With the cans all over the floor, the cat turns, stares straight into the lens and slowly blinks.',
    viewers: 1388, chat: 124, emotes: 77, top: [['lolWave', 41], ['ggClap', 12], ['pulseHype', 7]],
    lines: [
      say(-4.1, 'cobble', 'is it over already'), say(-2.8, 'lumen', '3 hours flew'), say(-1.2, 'kayto', 'the cans tho'),
      say(-0.2, 'ollie_b', 'wait hes looking'), say(0.2, 'gr4vy', 'LMAO the stare ', e('lolWave')),
      say(0.5, 'pixelmoth', e('lolWave'), e('lolWave'), e('lolWave')), say(0.9, 'zeph', 'zero remorse'),
      say(1.3, 'mochi_rae', 'he knows what he did ', e('lolWave')), say(1.8, 'wisp', 'slow blink back'),
      say(2.3, 'arro', e('ggClap'), ' legend'), say(2.7, 'fernweh', 'gn cat ', e('lolWave')),
    ],
  },
]

export const DEFAULT_MOMENT: MomentId = 'collapse'
export const momentById = (id: MomentId) => MOMENTS.find((m) => m.id === id)!

/** A repeatable 0..1 for integer n. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Fixed minutes: each moment's shape, plus smaller bumps no one picked. */
const SHAPES: Record<number, number> = {
  1: 34, 2: 74, 3: 52, 4: 40,
  70: 66, 71: 98, 72: 131, 73: 72, 74: 58,
  95: 64, 96: 101, 97: 209, 98: 151, 99: 97, 100: 71, 101: 60,
  174: 58, 175: 71, 176: 96, 177: 117, 178: 124, 179: 83,
  38: 74, 43: 69, 121: 72, 142: 77,
}

/** Chat per minute for the whole stream, totalling exactly TOTAL_MESSAGES. */
function buildMinutes(): number[] {
  const raw: number[] = []
  for (let m = 0; m < STREAM_MINUTES; m += 1) {
    const warm = 14 + 34 * (1 - Math.exp(-m / 8))
    const drift = 5 * Math.sin((m - 20) / 21) + 3.5 * Math.sin(m / 8.3 + 1.3) - (m > 150 ? (m - 150) * 0.18 : 0)
    const noise = (hash(m) - 0.5) * 14 + (hash(m + 400) - 0.5) * 6
    raw.push(Math.max(9, warm + drift + noise))
  }
  const fixed = Object.values(SHAPES).reduce((s, v) => s + v, 0)
  const free = raw.reduce((s, v, m) => (m in SHAPES ? s : s + v), 0)
  const k = (TOTAL_MESSAGES - fixed) / free
  const out = raw.map((v, m) => (m in SHAPES ? SHAPES[m]! : Math.round(v * k)))
  const diff = TOTAL_MESSAGES - out.reduce((s, v) => s + v, 0)
  out[60] = out[60]! + diff
  return out
}

export const MINUTES: readonly number[] = buildMinutes()
export const PEAK = Math.max(...MINUTES)

// ---------------------------------------------------------------- time: never ambiguous

/** Always hours, minutes and seconds: 0:02:00, 1:37:00, 3:00:00. Never "1:37". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
/** The stream's length, for "1:37:00 of 3:00:00". */
export const LENGTH = clock(STREAM_SECONDS)
/** Spoken form for labels and screen readers: "2 min", "1 h 12 min", "3 h". */
export function spoken(seconds: number): string {
  const m = Math.round(seconds / 60)
  const h = Math.floor(m / 60)
  const r = m % 60
  if (!h) return `${r} min`
  return r ? `${h} h ${r} min` : `${h} h`
}
export const fmt = (n: number) => n.toLocaleString('en-US')
