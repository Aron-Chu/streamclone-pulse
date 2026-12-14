import { safeImageUrl } from '../shared/safeUrl.ts'

/**
 * Chat speed, measured on this computer from the chat Twitch already draws.
 *
 * Nothing is sent anywhere. Each second the panel counts the new chat lines
 * and compares them with the channel's own usual speed, so a quiet channel and
 * a huge one spike the same way. The rules are the ones approved in the chat
 * spike demo (2026-11-23): a spike starts when chat runs at 2.5 times usual,
 * and at least 1.5 lines a second, for two seconds; it ends when chat drops
 * under 1.8 times usual for two seconds; the next one can start 10 seconds
 * later. The emote seen most in the last four seconds leads it when it holds
 * at least a third of the emotes.
 *
 * Read only: one MutationObserver on the message list (childList, as the
 * Seen in chat decorator does), no layout reads and no markup written.
 */
export interface ChatEmote { name: string; src?: string }
export interface ChatSpike { at: number; leader?: ChatEmote }
export interface ChatSpeed { perMinute: number; spike?: ChatSpike }
/**
 * One closed second of chat: its emotes by name, most used first (at most six), for the panel's emote tube.
 * `added`: the nodes the second's lines came in, in order (Chant now reads them; a catch-up pile is left out).
 */
export interface ChatSecond extends ChatSpeed { emotes: (ChatEmote & { n: number })[]; started?: ChatSpike; added?: Element[] }

const START = 2.5
const END = 1.8
const FLOOR = 1.5
const HOLD = 2
const COOLDOWN = 10
const CALM = 90
const LEAD = 4

type Counted = ChatEmote & { n: number }

function count(into: Map<string, Counted>, emote: ChatEmote, n = 1) {
  const kept = into.get(emote.name)
  if (kept) kept.n += n
  else into.set(emote.name, { ...emote, n })
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * The spike rules over one-second buckets. Usual speed is the median of the
 * last 90 seconds outside a spike; until 10 of them are seen it is the seed
 * (the panel's last minute), and with no seed no spike can start yet.
 */
export function createSpikeDetector() {
  let usual = 1.8
  let seeded = false
  let lines = 0
  let over = 0
  let under = 0
  let cool = 0
  let spike: ChatSpike | undefined
  const recent: number[] = []
  const calm: number[] = []
  const seen: Map<string, Counted>[] = [new Map()]
  const leader = (): ChatEmote | undefined => {
    const all = new Map<string, Counted>()
    let total = 0
    for (const second of seen) for (const emote of second.values()) { total += emote.n; count(all, emote, emote.n) }
    let best: Counted | undefined
    for (const emote of all.values()) if (!best || emote.n > best.n) best = emote
    return best && best.n * 3 >= total ? { name: best.name, ...(best.src ? { src: best.src } : {}) } : undefined
  }
  return {
    /** Usual lines a second from the panel's last minute, until chat itself has said. */
    seed(perSecond: number) {
      if (calm.length < 10 && perSecond > 0) { usual = perSecond; seeded = true }
    },
    /** One batch of new lines. A pile bigger than four seconds of usual chat is chat catching up after a pause, so it is left out. */
    add(batch: number, emotes: readonly ChatEmote[]): boolean {
      if (batch >= Math.max(10, Math.ceil(usual * 4))) return false
      lines += batch
      for (const emote of emotes) count(seen[seen.length - 1], emote)
      return true
    },
    /** Drops the second in progress, as when the list was just (re)attached. */
    drop() {
      lines = 0
      seen[seen.length - 1] = new Map()
    },
    /** Closes one second. `started` is set on the second a spike begins. */
    tick(now: number): ChatSecond {
      const emotes = [...seen[seen.length - 1].values()].sort((a, b) => b.n - a.n).slice(0, 6)
      recent.push(lines)
      if (recent.length > 3) recent.shift()
      const fast = recent.reduce((sum, n) => sum + n, 0) / recent.length
      const ratio = fast / usual
      let started: ChatSpike | undefined
      if (spike) {
        under = ratio < END ? under + 1 : 0
        if (under >= HOLD) { spike = undefined; under = 0; cool = COOLDOWN }
      } else {
        if (cool) cool--
        over = ratio >= START && fast >= FLOOR ? over + 1 : 0
        if (over >= HOLD && !cool && (seeded || calm.length >= 10)) {
          spike = started = { at: now, leader: leader() }
          over = 0
        } else {
          calm.push(lines)
          if (calm.length > CALM) calm.shift()
          if (calm.length >= 10) usual = Math.max(median(calm), 0.2)
        }
      }
      lines = 0
      seen.push(new Map())
      if (seen.length > LEAD) seen.shift()
      return { perMinute: Math.round(fast * 60), spike, started, emotes }
    },
  }
}

/** Message lists, most specific first: 7TV replaces Twitch's list with its own. */
const CHAT = ['.seventv-chat-list', '[data-test-selector="chat-scrollable-area__message-container"]', '.chat-scrollable-area__message-container']
/** One chat line: Twitch, BTTV and FFZ share Twitch's class; 7TV has its own. */
const LINE = '.chat-line__message, .seventv-message'
const EMOTE = 'img.chat-line__message--emote, img.seventv-chat-emote, img.bttv-emote, img.ffz-emote'

/** An emote's name and, from a known emote CDN only, its picture. */
export function readEmote(img: Element): ChatEmote | undefined {
  const name = img.getAttribute('alt')?.trim()
  if (!name || name.length > 40) return undefined
  const src = safeImageUrl(img.getAttribute('src') || img.getAttribute('srcset')?.trim().split(/[\s,]+/)[0])
  return src ? { name, src } : { name }
}

/** The chat lines and emotes in nodes just added to a message list. */
export function readLines(nodes: readonly Element[]): { lines: number; emotes: ChatEmote[] } {
  let lines = 0
  const emotes: ChatEmote[] = []
  for (const node of nodes) {
    const line = node.matches(LINE) ? node : node.querySelector(LINE)
    if (!line) continue
    lines++
    for (const img of Array.from(line.querySelectorAll(EMOTE))) {
      const emote = readEmote(img)
      if (emote) emotes.push(emote)
    }
  }
  return { lines, emotes }
}

let state: ChatSpeed | undefined
let watching: string | undefined
let stop: (() => void) | undefined
const listeners = new Set<() => void>()
const seconds = new Set<(second: ChatSecond) => void>()
const detectorFor = { current: createSpikeDetector() }

/** `login`'s chat speed; undefined until a second of its chat has been read. */
export const chatSpeed = (login: string): ChatSpeed | undefined => watching === login ? state : undefined

/** Usual lines a second for the channel being read, from the panel's last minute. */
export const seedChatSpeed = (perSecond: number) => detectorFor.current.seed(perSecond)

function watch(doc: Document): () => void {
  const detector = detectorFor.current
  let list: Element | null = null
  let observer: MutationObserver | null = null
  let fresh: Element[] = []
  const detach = () => { observer?.disconnect(); observer = null; list = null; fresh = [] }
  /** True when it starts reading a list it was not reading a moment ago. */
  const attach = (): boolean => {
    const found = CHAT.map(selector => doc.querySelector(selector)).find(Boolean) ?? null
    if (found === list) return false
    detach()
    if (!found) return false
    list = found
    observer = new MutationObserver(records => {
      const added: Element[] = []
      for (const record of records) for (const node of Array.from(record.addedNodes)) if (node.nodeType === 1) added.push(node as Element)
      const read = readLines(added)
      if (read.lines && detector.add(read.lines, read.emotes)) fresh.push(...added)
    })
    observer.observe(found, { childList: true })
    return true
  }
  const timer = setInterval(() => {
    // A hidden tab stops reading, so lines Twitch piles up meanwhile never count as a spike.
    if (doc.hidden) { detach(); return }
    // A list read again after a hidden tab, or a new one Twitch drew, starts a fresh second.
    if (attach()) { detector.drop(); fresh = []; return }
    if (!list) return
    const next: ChatSecond = detector.tick(Date.now())
    next.added = fresh
    fresh = []
    for (const listener of seconds) listener(next)
    if (next.perMinute !== state?.perMinute || next.spike !== state?.spike) {
      state = { perMinute: next.perMinute, ...(next.spike ? { spike: next.spike } : {}) }
      for (const listener of listeners) listener()
    }
  }, 1000)
  attach()
  return () => { clearInterval(timer); detach() }
}

/**
 * Reads `login`'s chat while anything listens. A different channel starts
 * over: its own usual speed, its own emotes.
 */
export function subscribeChatSpeed(login: string, listener: () => void, doc: Document = document): () => void {
  if (watching !== login) {
    stop?.()
    stop = undefined
    watching = login
    state = undefined
    detectorFor.current = createSpikeDetector()
  }
  listeners.add(listener)
  stop ??= watch(doc)
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    stop?.()
    stop = undefined
  }
}

/** Each closed second of `login`'s chat, while it is read (the emote tube, content/top-slot.js). */
export function subscribeChatSeconds(login: string, listener: (second: ChatSecond) => void): () => void {
  seconds.add(listener)
  const stop = subscribeChatSpeed(login, () => {})
  return () => { seconds.delete(listener); stop() }
}
