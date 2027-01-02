/** What the measured pages share: the shape of their numbers, and the words and small pieces that draw them. */
import { useState, type CSSProperties, type ReactNode } from 'react'
import { emoteSrcSet, emoteUrlForScale, WIDE_EMOTE_MIN_PX } from '../../lib/emoteAssetUrl'

export type Chat = { login: string; name: string; path?: string }
export type Window = { from: string; to: string; streams: number; chats: number; messages: number; measuredMinutes: number; spanMinutes: number; leftOutStreams: number; unusableStreams: number; channels?: Chat[] }
export type Base = { path: string; heading: string; period: string; window: Window; reviewedAt: string; revision: { number: number; date: string; note?: string }; localOnly?: boolean }
/** Of the names in the saved minutes, how many we left out because the save held the same count twice. */
export type Counting = { names: number; leftOut: number }
export type Use = Chat & { uses: number; perThousand: number }
export type Peak = Chat & { at: string; offsetSeconds: number; uses: number; messages: number }
/** What an emote means, in our words. Only a local draft may lack the page the facts came from. `like` is resolved by the build. */
export type EmoteWords = { say: string; from?: string; sourceUrl?: string; like: { code: string; path: string; imageUrl: string }[]; qa: { q: string; a: string }[] }
/** Emotes by what people say with them: where each one's page or section is, and its picture. */
export type Feeling = { name: string; emotes: { code: string; short: string; href: string; imageUrl: string; sourceUrl?: string }[] }
export type EmotePayload = Base & {
  kind: 'emote'; code: string; words?: EmoteWords; uses: number | null; chats: number; allChats: number; pace: number
  /** Without a total no service has one either. */
  services: { provider: string; uses?: number; imageUrl: string }[]
  rows: Use[]
  /** Uses each day, or null without a total. */
  days: number[] | null
  /** The chats whose saved counts for this code can't be trusted: there is no total while one is here. */
  unsettled?: Chat[]
  counting: Counting
  peak: Peak
  with: { code: string; path?: string; share: number; imageUrl?: string }[]
}
export type EmoteRow = {
  code: string; path?: string; provider: string; providers: string[]; imageUrl: string; uses: number; chats: number; allChats: number
  /** The chat with the highest rate, and the one with the most uses: often two different chats. */
  top: Use; topCount: Use
  detail?: { slug: string; pace: number; rows: Use[]; peak: Peak; with: { code: string; share: number }[] }
}
export type LeftOut = { code: string; path?: string; chats: Chat[] }
export type EmotesPayload = Base & { kind: 'emotes'; rows: EmoteRow[]; leftOut: LeftOut[]; counting: Counting; feelings?: Feeling[] }
export type TimesPayload = Base & {
  kind: 'times'; hours: number[]; hourSamples: number[]; tracked: number; timeZone: string
  rows: (Chat & { steady: boolean; fresh: boolean; lastStart: string; lastEnd: string; within: number; total: number; days: string | null; usualDays: number[]; usualMinute: number; length: string; clocks: string[] })[]
  places: string[]
}
export type Minute = Chat & { at: string; messages: number; emotes: number | null; emote?: { code: string; uses: number } }
export type ReportPayload = Base & {
  kind: 'report'
  rows: (Chat & { rate: number; messages: number; viewers: number | null; perThousandViewers: number | null; hours: number })[]
  minutes: Minute[]
  excluded: ((Minute & { from: 'minutes' }) | (Chat & { from: 'viewers'; at: string; viewers: number; nextHighest: number; medianWithout: number }))[]
}
export type DataPagePayload = EmotePayload | EmotesPayload | TimesPayload | ReportPayload

export const SERVICE: Record<string, string> = { twitch: 'Twitch', seventv: '7TV', ffz: 'FrankerFaceZ', bttv: 'BetterTTV' }
export const count = (value: number) => value.toLocaleString('en-US')
export const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const day = (iso: string) => DAY.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso))
export const fullDay = (iso: string) => `${day(iso)}, ${iso.slice(0, 4)}`
export const minuteAt = (iso: string) => `${day(iso)}, ${iso.slice(11, 16)} UTC`
export const perK = (value: number) => value < 0.1 ? 'under 0.1' : value.toFixed(1)
/** A code's rate in one chat, in words. */
export const rateWords = (use: Use) => `${perK(use.perThousand)} in every 1,000 messages`
export function paceWords(code: string, pace: number) {
  const change = Math.round((pace - 1) * 100)
  return Math.abs(change) < 5 ? `A typical minute with ${code} had about as many messages as that chat’s typical minute.`
    : `A typical minute with ${code} had about ${Math.abs(change)}% ${change > 0 ? 'more' : 'fewer'} messages than that chat’s typical minute.`
}
/** Emotes people also type as ordinary text, in lower case. Kept by hand: add one when it is, never guess it from the spelling. */
export const ALSO_TYPED = new Set(['lol', 'lo', 'lmao', 'ez', 'hold', 'huh', 'yep', 'ww', 'gg', 'oooo', 'mhm', 'o7', 'd:', 'cinema', 'looking', 'classic', 'caught', 'aura', 'hi', 'clap'])
export const alsoTyped = (code: string) => ALSO_TYPED.has(code.toLowerCase())
export const TypedToo = ({ code }: { code: string }) => alsoTyped(code) ? <p className="data-proof">People also just type {code}, so this count can include more than the emote.</p> : null
export const PeakWords = ({ peak }: { peak: Peak }) => <>The biggest minute was in <Name chat={peak} />’s chat at <time dateTime={peak.at}>{minuteAt(peak.at)}</time>, with {count(peak.uses)} uses in {count(peak.messages)} messages.</>
export const list = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
/** In a table a long list of days is cut short: "Tue, Wed, Fri, Sun". A run such as "Monday to Friday" stays whole. */
export const shortDays = (days: string) => days.includes(',') ? days.replace(/\b(\w{3})\w*day\b/g, '$1').replace(' and ', ', ') : days
export const dayText = (days: string | null) => days === 'every day' ? 'Nearly every day' : days ? shortDays(days) : 'No fixed days'
export const NoPageYet = ({ rows }: { rows: Chat[] }) => rows.some((row) => !row.path) ? <p className="recap-section-note">Names without a link don’t have a page yet.</p> : null
export const bar = (share: number) => ({ '--share': `${Math.max(1.5, share * 100).toFixed(1)}%` }) as CSSProperties
/** The build only writes a channel's own page here; anything else stays a plain name. */
export const Name = ({ chat }: { chat: Chat }) => chat.path && /^\/analytics\/[a-z0-9_]{1,25}$/.test(chat.path) ? <a href={chat.path}>{chat.name}</a> : <>{chat.name}</>

export function Picture({ url, code, size, eager, label, fit }: { url: string; code: string; size: number; eager?: boolean; label?: boolean; /** The box around it sets its size. */ fit?: boolean }) {
  const [failed, setFailed] = useState(false)
  // A big picture asks for the biggest file at every screen density; a small one lets the screen choose.
  const big = fit && size >= WIDE_EMOTE_MIN_PX
  const src = emoteUrlForScale(url, big ? '4x' : size < 40 ? '1x' : '2x') ?? url
  // Beside its own name a missing picture needs no stand-in; `label` is for where the picture stands alone.
  if (failed) return label ? <span className="data-emote data-emote--missing">{code}</span> : null
  // An emote is drawn by its height; its own width can be more than a square.
  return <img className="data-emote" loading={eager ? 'eager' : 'lazy'} src={src} srcSet={big ? undefined : emoteSrcSet(url, size)} alt={label ? code : ''} height={size} style={fit ? undefined : { height: size, minWidth: size }} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

/** A number with its bar, so the table is also the chart. */
export const Measure = ({ share, children }: { share: number; children: ReactNode }) =>
  <span className="data-measure"><span className="data-measure__bar" style={bar(share)} aria-hidden="true" /><span>{children}</span></span>

/** 1.3M, 902K, 4,120: for a number read at a glance. */
export const short = (value: number) => value >= 999_500 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e4 ? `${Math.round(value / 1e3)}K` : count(value)

/** "HasanAbi’s chat", "Asmongold’s and Kamet0’s chats". */
export const possessive = (chats: Chat[]) => `${list(chats.map((chat) => `${chat.name}’s`))} chat${chats.length > 1 ? 's' : ''}`
