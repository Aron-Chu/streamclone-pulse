import { displayMomentReasonLabel, reactionLeadInOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import { readEmote, type ChatEmote } from '../../content/readEmote.ts'
import type { PulsePayload } from '../../shared/messages.ts'

/**
 * What the top's smaller widgets show (content/top-more.js), from figures the
 * panel already has. Pure, so each rule is tested on its own.
 */

/** Chat's chanting: this many identical messages in a row is a chant (the chat effects rule). */
export const CHANT_MIN = 3
/** While you were away: shown only after this long away. */
export const AWAY_MS = 5 * 60_000

/** One chat line: Twitch, BTTV and FFZ share Twitch's class; 7TV has its own. */
const LINE = '.chat-line__message, .seventv-message'
/** The message body: Twitch and BTTV, then FFZ's own render; 7TV's. */
const BODY = '[data-a-target="chat-line-message-body"], .message'
const BODY_7TV = '.seventv-chat-message-body-text'
const EMOTE = 'img.chat-line__message--emote, img.chat-image, img.seventv-chat-emote, img.bttv-emote, img.ffz-emote'
/** Who said it: Twitch, BTTV and FFZ, then 7TV. */
const AUTHOR = '.chat-author__display-name, .seventv-chat-user-username'
/** Twitch and 7TV mark removed messages. */
const DELETED = '[class*="deleted"]'
/** The invisible characters chat tools add to a repeated message (the chat effects rule). */
const INVISIBLE = /[\u034f\u180e\u200b-\u200d\u2060\u{e0000}-\u{e007f}]/gu

/** A piece of a message: words, or an emote. */
export type ChantPart = string | ChatEmote

/**
 * A chat line's message in order, words and emotes; empty for a removed
 * message or a node that is not a line. Chat effects' drawn copies (`.sp-fx`,
 * aria-hidden) are skipped, so an effect never changes what counts.
 */
export function chantParts(node: Element): ChantPart[] {
  const line = node.matches(LINE) ? node : node.querySelector(LINE)
  if (!line || line.matches(DELETED) || line.querySelector(DELETED)) return []
  const body = line.querySelector(line.matches('.seventv-message') ? BODY_7TV : BODY)
  if (!body) return []
  const parts: ChantPart[] = []
  const walk = (parent: Node): void => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === 3) {
        const last = parts.length - 1
        if (typeof parts[last] === 'string') parts[last] += child.nodeValue ?? ''
        else parts.push(child.nodeValue ?? '')
      }
      else if (child.nodeType === 1) {
        const el = child as Element
        if (el.matches(EMOTE)) parts.push({ name: el.getAttribute('alt') ?? '', src: readEmote(el)?.src })
        else if (!el.classList.contains('sp-fx') && el.getAttribute('aria-hidden') !== 'true') walk(el)
      }
    }
  }
  walk(body)
  return parts
    .map(part => typeof part === 'string' ? part.replace(INVISIBLE, '').replace(/\s+/g, ' ') : part)
    .filter(part => typeof part !== 'string' || part.trim())
}

/** The message as typed, with each emote as its name. */
export const chantText = (parts: readonly ChantPart[]): string =>
  parts.map(part => typeof part === 'string' ? part : ` ${part.name} `).join('').replace(/\s+/g, ' ').trim()

export type Chant = { text: string; n: number }

/**
 * Identical messages in a row, any case and spacing. `add` takes each new
 * line in order and returns the run it belongs to; a removed or empty message
 * breaks the run.
 */
export function chantRun() {
  let key = ''
  let run: Chant = { text: '', n: 0 }
  return (text: string): Chant => {
    const next = text.toLowerCase()
    if (next && next === key) run = { text: run.text, n: run.n + 1 }
    else run = { text, n: text ? 1 : 0 }
    key = next
    return run
  }
}

/** What a chant's tile draws: its emotes, each once, when it is only emotes with pictures; else null, and the words go in a chat bubble. */
export function chantEmotes(parts: readonly ChantPart[]): ChatEmote[] | null {
  const emotes = new Map<string, ChatEmote>()
  for (const part of parts) {
    if (typeof part === 'string' || !part.src) return null
    emotes.set(part.name, part)
  }
  return [...emotes.values()].slice(0, 3)
}

/** Chat's voting: a vote is this fresh for this long, and it takes this many fresh ones to start and to stay. */
const VOTE_MS = 15_000
const VOTE_START = 8
const VOTE_STAY = 3
/** Each side needs this many before it is a vote and not a chant of 1s. */
const VOTE_SIDE = 2

export type Vote = { ones: number; twos: number }

/**
 * Chat's voting: "1 for yes, 2 for no". A line that is only 1s or only 2s is a
 * vote. It starts once eight come within 15 seconds, both sides among them and at
 * least a third of what chat says; then each viewer's last vote counts, until
 * votes stop coming. Names are held only while a vote may be on, and go nowhere.
 */
export function chatVote() {
  let recent: { at: number; side?: '1' | '2'; who: string }[] = []
  let votes: Map<string, '1' | '2'> | null = null
  let unnamed = 0
  return (lines: readonly Element[], now: number): Vote | null => {
    for (const node of lines) {
      const text = chantText(chantParts(node))
      if (!text) continue
      const side = /^([12])(?: ?\1)*$/.exec(text)?.[1] as '1' | '2' | undefined
      const line = { at: now, side, who: (side && node.querySelector(AUTHOR)?.textContent?.trim()) || `#${unnamed++}` }
      recent.push(line)
      if (side) votes?.set(line.who, side)
    }
    recent = recent.filter(line => now - line.at < VOTE_MS)
    const fresh = recent.filter(line => line.side)
    if (fresh.length < VOTE_STAY) votes = null
    if (!votes) {
      const start = new Map(fresh.map(line => [line.who, line.side!]))
      const sides = [...start.values()]
      const ones = sides.filter(side => side === '1').length
      if (sides.length < VOTE_START || Math.min(ones, sides.length - ones) < VOTE_SIDE || fresh.length * 3 < recent.length) return null
      votes = start
    }
    const ones = [...votes.values()].filter(side => side === '1').length
    return { ones, twos: votes.size - ones }
  }
}

/** The strongest spike, as Top moments ranks them: hello and goodbye spam last, then the reaction score, earlier first. */
export function biggest(points: readonly LiveHeatPoint[]): LiveHeatPoint | undefined {
  const score = (p: LiveHeatPoint): number => p.reactionScore ?? p.compositeScore ?? p.score
  let best: LiveHeatPoint | undefined
  for (const p of points) {
    if (!best || (!!best.streamEdge !== !!p.streamEdge ? !p.streamEdge : score(p) > score(best))) best = p
  }
  return best
}

export type AwayLine = { n: number; best?: LiveHeatPoint } | { asleep: number }

/**
 * While you were away. `left` and `back` are when the tab was hidden and
 * shown again (epoch ms). Null: nothing to say (under 5 minutes away, no new
 * spike, or the stream's start is unknown). `wait`: the panel's figures do not
 * reach the return yet. `asleep`: they never did in time (`late`), so the line
 * says how long the tab was asleep instead of guessing.
 */
export function awayLine(left: number, back: number, payload: PulsePayload | undefined, spikes: readonly LiveHeatPoint[], late: boolean): AwayLine | 'wait' | null {
  if (back - left < AWAY_MS || !payload) return null
  const start = Date.parse(payload.startedAt ?? '')
  if (!Number.isFinite(start)) return null
  const gone = (left - start) / 1000
  if ((payload.currentOffsetSeconds ?? 0) < (back - start) / 1000 - 90) return late ? { asleep: Math.round((back - left) / 60_000) } : 'wait'
  // A spike's minute that began up to a minute before the tab was hidden was still in progress.
  const fresh = spikes.filter(p => !p.streamEdge && p.offsetSeconds >= gone - 60 && p.offsetSeconds <= (back - start) / 1000)
  return fresh.length ? { n: fresh.length, best: biggest(fresh) } : null
}

/** "3:12", or "1:02:05" past an hour. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Next moment in replay: the soonest moment ahead of the playhead (stream seconds), hello and goodbye spam left out. */
export function nextMoment(spikes: readonly LiveHeatPoint[], at: number): { point: LiveHeatPoint; label: string; in: number } | null {
  let next: { point: LiveHeatPoint; second: number } | null = null
  for (const point of spikes) {
    if (point.streamEdge) continue
    const second = reactionLeadInOffset(point, 5)
    if (second > at + 1 && (!next || second < next.second)) next = { point, second }
  }
  return next && { point: next.point, label: displayMomentReasonLabel(next.point.reason, next.point.reasonLabel).toLowerCase(), in: next.second - at }
}

/** The game the stream plays now: its latest game, else its category. */
export function gameOf(payload: PulsePayload | undefined): string | null {
  const games = payload?.games ?? []
  return games[games.length - 1]?.gameName?.trim() || payload?.category?.trim() || null
}
