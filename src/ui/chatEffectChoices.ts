import { CHAT_EFFECT_COLOURS, CHAT_EFFECT_FRAMES, CHAT_EFFECT_MOTIONS } from '../shared/chatEffects.ts'
import { t } from './uiText.ts'

export type Key = 'c' | 'm' | 'a'
/** Colour, motion, frame. */
export type Pick = { c: string | null; m: string | null; a: string | null }

/** The words for a colour, a motion and a frame: `gold:wave:sign: `, or nothing. */
export function wordsOf(p: Pick): string {
  return [p.c, p.m, p.a].filter(Boolean).map(w => `${w}:`).join('') + (p.c || p.m || p.a ? ' ' : '')
}

/** A chip pressed: the same one again takes it out; whisper's grey replaces a colour and a frame, as in chat. */
export function nextPick(p: Pick, key: Key, value: string): Pick {
  const next = { ...p, [key]: p[key] === value ? null : value }
  if (key !== 'm' && next[key] && next.m === 'whisper') next.m = null
  if (key === 'm' && next.m === 'whisper') next.c = next.a = null
  return next
}

// The wire words stay the same in every language. Only the labels change.
const titles: Record<string, string> = { crt: 'Terminal', vhs: 'VHS', tape: 'Cassette', signal: 'Heartbeat', holo: 'Foil' }

export function effectName(word: string): string {
  return t(titles[word] ?? word[0].toUpperCase() + word.slice(1))
}

/** Whisper is a standalone effect. A mixed pick changes all three parts. */
export function surprisePick(p: Pick): Pick {
  const any = (values: readonly string[], previous: string | null) => {
    const choices = values.filter(value => value !== previous && value !== 'whisper')
    return choices[Math.floor(Math.random() * choices.length)]
  }
  return { c: any(Object.keys(CHAT_EFFECT_COLOURS), p.c), m: any(CHAT_EFFECT_MOTIONS, p.m), a: any(CHAT_EFFECT_FRAMES, p.a) }
}
