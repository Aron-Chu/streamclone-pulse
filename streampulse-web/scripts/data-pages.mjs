/**
 * The measured pages outside a single streamer: the emote ranking (/emotes), stream times (/stream-times), the
 * busiest chats (/chat-report) and, as drafts, one page per emote (/emotes/<slug>). content/data-pages.json holds the
 * totals a person approved; src/routes/public/DataPage.tsx draws them. No network and no chat text.
 *
 * Everything that can be worked out twice is: a rate from its count, a total from its parts, a clock from its
 * minute, one page's figure from another's. A list says each channel or code once, every address is one of ours, and
 * a key nobody reads is refused, so a wrong or padded file never reaches a page.
 *
 * A count that the saved minutes can't settle has no number: an emote page then says which chats it could not count,
 * and the ranking names the emote instead of placing it.
 *
 * An emote page earns its address only with numbers of its own: enough chats, enough uses, and at least three facts
 * that differ from every other emote's. What it means is in our words, and an approved page gives the source for them.
 *
 * Which start times are current follows the 14-day rule in usual-times.mjs, the same rule the streamer pages use.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { STATIC_FILES } from './public-page-list.mjs'
import { clockWords, dayWords, periodWords, STEADY_SHARE, USUAL_MIN_STREAMS, USUAL_ZONES, usualIsFresh, usualStartIn, zoneClock } from './usual-times.mjs'

/** Names a manifest of drafts nobody has approved yet (never set for a deploy). */
export const LOCAL_DATA_PAGES_ENV = 'DATA_PAGES_LOCAL'
export const EMOTE_MIN_CHATS = 5
export const EMOTE_MIN_USES = 5000
export const EMOTE_MIN_DISTINCT_FACTS = 3
/** A chat counts toward an emote's chats, and gets a rate, from this many uses. */
export const EMOTE_CHAT_MIN_USES = 50
/** The ranking takes only codes used in this many chats. */
export const RANKING_MIN_CHATS = 4
/** ... and only codes with a letter from A to Z, which leaves out plain numbers and symbols such as <3 and ???. The page says so. */
export const rankable = code => /[a-z]/i.test(code)
const MAX = { pages: 120, channels: 200, ranking: 100, leftOut: 40, times: 60 }
const DAY_MS = 86_400_000
const KINDS = { emote: /^\/emotes\/[a-z0-9-]{1,40}$/, emotes: /^\/emotes$/, times: /^\/stream-times$/, report: /^\/chat-report$/ }
const PROVIDERS = new Set(['twitch', 'seventv', 'ffz', 'bttv'])
export const IMAGE = /^https:\/\/(?:static-cdn\.jtvnw\.net\/emoticons|cdn\.7tv\.app\/emote|cdn\.betterttv\.net\/emote|cdn\.frankerfacez\.com)\/[\w./%-]+$/
/** Each service's pictures come from its own address. */
const PICTURES = { twitch: 'https://static-cdn.jtvnw.net/', seventv: 'https://cdn.7tv.app/', bttv: 'https://cdn.betterttv.net/', ffz: 'https://cdn.frankerfacez.com/' }
export const ownPicture = (provider, url) => typeof url === 'string' && IMAGE.test(url) && Object.hasOwn(PICTURES, provider) && url.startsWith(PICTURES[provider])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const LOGIN = /^[a-z0-9_]{1,25}$/
const ORIGIN = 'https://streampulse.stream'

function fail(message) { throw new Error(`Data pages: ${message}`) }
const whole = (value, label, minimum = 0) => { if (!Number.isSafeInteger(value) || value < minimum) fail(`${label} must be a whole number of at least ${minimum}`) }
const number = (value, label) => { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail(`${label} must be a number of 0 or more`) }
const text = (value, label, maximum) => { if (typeof value !== 'string' || !value.trim() || value.length > maximum || /[\u0000-\u001f\u007f\u2028\u2029]/.test(value)) fail(`${label} must be text of at most ${maximum} characters`) }
/** Our own words and names: no markup. An emote code may hold a "<", as in "<3". */
const words = (value, label, maximum) => { text(value, label, maximum); if (/[<>]/.test(value)) fail(`${label} may not hold < or >`) }
const rowsOf = (value, label, minimum, maximum = Infinity) => {
  if (!Array.isArray(value) || value.length < minimum) fail(`${label}: needs at least ${minimum} rows`)
  if (value.length > maximum) fail(`${label}: at most ${maximum} rows`)
  return value
}
const only = (value, allowed, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`)
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${label}: unknown key ${key.slice(0, 40)}`)
}
const once = (values, label) => { const seen = new Set(); for (const value of values) { if (seen.has(value)) fail(`${label}: ${value} is listed twice`); seen.add(value) } }
const total = values => values.reduce((sum, value) => sum + value, 0)
const descending = (values, label) => values.forEach((value, index) => { if (index && value > values[index - 1]) fail(`${label} must run from most to least`) })
const past = (value, label, now) => { if (!ISO.test(value ?? '') || Number.isNaN(Date.parse(value)) || Date.parse(value) > now.getTime()) fail(`${label} must be a past UTC timestamp`) }
const calendarDate = (value, label) => {
  const at = Date.parse(`${value}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== value) fail(`${label} must be a date`)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** Uses per 1,000 messages, to two decimals: the one way every page rounds it. */
export const perThousand = (uses, messages) => Math.round(uses / messages * 100_000) / 100

const CHAT = ['login', 'name', 'path']
/** The sample: every channel once, and its totals the sum of theirs. */
function checkWindow(window, now) {
  only(window, ['from', 'to', 'firstStart', 'lastEnd', 'streams', 'chats', 'messages', 'measuredMinutes', 'spanMinutes', 'leftOutStreams', 'unusableStreams', 'channels'], 'window')
  calendarDate(window.from, 'window.from'); calendarDate(window.to, 'window.to')
  past(window.firstStart, 'window.firstStart', now); past(window.lastEnd, 'window.lastEnd', now)
  if (window.from !== window.firstStart.slice(0, 10) || window.to !== window.lastEnd.slice(0, 10) || Date.parse(window.firstStart) >= Date.parse(window.lastEnd)) fail('window.from and window.to must be the days of the first start and the last end')
  for (const key of ['streams', 'chats', 'messages', 'measuredMinutes', 'spanMinutes']) whole(window[key], `window.${key}`, 1)
  for (const key of ['leftOutStreams', 'unusableStreams']) whole(window[key], `window.${key}`)
  if (window.measuredMinutes > window.spanMinutes) fail('window: more minutes measured than there were')
  rowsOf(window.channels, 'window.channels', 1, MAX.channels).forEach((channel, index) => {
    const label = `window.channels[${index}]`
    only(channel, [...CHAT, 'messages', 'streams'], label)
    if (!LOGIN.test(channel.login ?? '')) fail(`${label}: every row needs a channel login`)
    words(channel.name, `${label}.name`, 40)
    if (channel.path !== undefined && channel.path !== `/analytics/${channel.login}`) fail(`${label}: ${channel.login} links to another channel`)
    whole(channel.messages, `${label}.messages`, 1); whole(channel.streams, `${label}.streams`, 1)
  })
  once(window.channels.map(channel => channel.login), 'window.channels')
  if (window.channels.length !== window.chats) fail('window.channels must list every chat')
  for (const key of ['messages', 'streams']) if (total(window.channels.map(channel => channel[key])) !== window[key]) fail(`window.${key} is not the sum of its channels`)
  return new Map(window.channels.map(channel => [channel.login, channel]))
}

/** A row about one channel of the sample, named and linked as the sample has it. */
function chatRow(row, label, channels, keys = []) {
  only(row, [...CHAT, ...keys], label)
  if (!LOGIN.test(row.login ?? '')) fail(`${label}: every row needs a channel login`)
  const channel = channels.get(row.login)
  if (!channel) fail(`${label}: ${row.login} is not one of the channels`)
  if (row.path !== channel.path) fail(`${label}: ${row.login} links to another channel`)
  if (row.name !== channel.name) fail(`${label}: ${row.login} has another name`)
  return channel
}
const inWindow = (value, label, window) => {
  if (!ISO.test(value ?? '') || !(Date.parse(value) >= Date.parse(window.firstStart) && Date.parse(value) <= Date.parse(window.lastEnd))) fail(`${label} must be a time inside the window`)
}
/** One chat's use of one emote: its rate has to be its count over that chat's messages. */
function useRow(row, label, channels) {
  const channel = chatRow(row, label, channels, ['uses', 'perThousand'])
  whole(row.uses, `${label}.uses`, EMOTE_CHAT_MIN_USES)
  if (row.uses > channel.messages * 100) fail(`${label}: too many uses for that chat`)
  if (row.perThousand !== perThousand(row.uses, channel.messages)) fail(`${label}: ${row.login}'s rate does not follow from its uses`)
}
/** The chats with 50 uses or more, by rate; `all` is every chat with any, so the rest together stay under 50 each. */
function chatCounts({ uses, unsettled, chats, allChats }, label, channels) {
  if (!unsettled) whole(uses, `${label}.uses`, 1)
  whole(chats, `${label}.chats`, 1); whole(allChats, `${label}.allChats`, chats)
  if (allChats + (unsettled?.length ?? 0) > channels.size) fail(`${label}: more chats than there are channels`)
}
const providerList = (list, label) => { rowsOf(list, label, 1, PROVIDERS.size); once(list, label); if (list.some(provider => !PROVIDERS.has(provider))) fail(`${label}: unsupported service`) }
/** Chats whose saved minutes hold the same count twice under one name, so nobody can say how often they used it. */
function unsettledChats(list, label, channels) {
  rowsOf(list, label, 1).forEach((row, index) => chatRow(row, `${label}[${index}]`, channels))
  once(list.map(row => row.login), label)
}
/** The most uses in one minute: never more than that chat, or that day, had in all. */
function checkPeak(peak, label, channels, window, { uses, rows = [], days }) {
  chatRow(peak, label, channels, ['at', 'offsetSeconds', 'uses', 'messages'])
  inWindow(peak.at, `${label}.at`, window)
  for (const key of ['uses', 'messages', 'offsetSeconds']) whole(peak[key], `${label}.${key}`, key === 'offsetSeconds' ? 0 : 1)
  if (peak.messages > channels.get(peak.login).messages) fail(`${label}: more messages in a minute than in the month`)
  const most = Math.min(uses ?? Infinity, rows.find(row => row.login === peak.login)?.uses ?? Infinity, days?.[(Date.parse(peak.at.slice(0, 10)) - Date.parse(window.from)) / DAY_MS] ?? Infinity)
  if (peak.uses > most) fail(`${label}: more uses in a minute than in all of ${most === uses ? 'the month' : 'that chat or day'}`)
}
function checkWith(list, label, own, keys) {
  if (!Array.isArray(list) || list.length > 6) fail(`${label} must be a list of at most 6`)
  list.forEach((other, index) => {
    only(other, keys, `${label}[${index}]`)
    text(other.code, `${label}.code`, 60)
    whole(other.share, `${label}.share`, 1)
    if (other.share > 100) fail(`${label}: ${other.code} cannot share over 100% of the minutes`)
  })
  once([own, ...list.map(other => other.code)], label)
}

/** What one emote's page says that another's would not. */
export function emoteFacts(page) {
  return { topChat: page.rows[0].login, chats: page.chats, uses: page.uses, pace: page.pace, peakChat: page.peak.login, with: page.with[0]?.code ?? 'none' }
}

const SOURCE = /^https:\/\/[^\s"'<>]+$/
const MAX_WORDS = { like: 6, questions: 4, feelings: 12, feelingEmotes: 8 }
/** What an emote means, which emotes say nearly the same, and the questions people ask. A draft may still lack the source, and its page says so. */
function checkWords(said, label, code, { emoteAt, local }) {
  only(said, ['say', 'from', 'sourceUrl', 'like', 'qa'], label)
  words(said.say, `${label}.say`, 220)
  if (said.from !== undefined) words(said.from, `${label}.from`, 300)
  if (said.sourceUrl === undefined ? !local : !SOURCE.test(said.sourceUrl)) fail(`${label}: a meaning needs its source`)
  rowsOf(said.like, `${label}.like`, 0, MAX_WORDS.like)
  once([code, ...said.like], `${label}.like`)
  for (const other of said.like) if (!emoteAt.has(other)) fail(`${label}.like: ${String(other).slice(0, 60)} has no page`)
  rowsOf(said.qa, `${label}.qa`, 0, MAX_WORDS.questions).forEach((item, index) => {
    only(item, ['q', 'a'], `${label}.qa[${index}]`)
    words(item.q, `${label}.qa[${index}].q`, 90); words(item.a, `${label}.qa[${index}].a`, 320)
  })
  once(said.qa.map(item => item.q), `${label}.qa`)
}
/** With each like emote's address and picture, which only its own page knows. */
const withLikes = (page, { emoteAt }) => page.words ? { ...page, words: { ...page.words, like: page.words.like.map(code => ({ code, path: emoteAt.get(code).path, imageUrl: emoteAt.get(code).services[0].imageUrl })) } } : page

/** The emotes by what people say with them. Each one opens its page, or its section of the ranking. */
function checkFeelings(feelings, label, rows, { emoteAt, local }) {
  rowsOf(feelings, label, 1, MAX_WORDS.feelings)
  once(feelings.map(group => group?.name), label)
  once(feelings.flatMap(group => (group?.emotes ?? []).map(emote => emote?.code)), label)
  return feelings.map((group, index) => {
    const at = `${label}[${index}]`
    only(group, ['name', 'emotes'], at)
    words(group.name, `${at}.name`, 40)
    return { name: group.name, emotes: rowsOf(group.emotes, `${at}.emotes`, 1, MAX_WORDS.feelingEmotes).map(emote => {
      only(emote, ['code', 'short', 'sourceUrl'], at)
      text(emote.code, `${at}.code`, 60); words(emote.short, `${at}.${emote.code}`, 48)
      const page = emoteAt.get(emote.code), row = rows.find(item => item.code === emote.code && item.detail)
      if (!page && !row) fail(`${at}: ${emote.code} has no page and no section`)
      if (emote.sourceUrl !== undefined && !SOURCE.test(emote.sourceUrl)) fail(`${at}: ${emote.code}'s source must be an https address`)
      if (!local && !emote.sourceUrl && !page?.words?.sourceUrl) fail(`${at}: what ${emote.code} means needs its source`)
      return { ...emote, href: page?.path ?? `#${emoteSection(row.detail.slug)}`, imageUrl: page?.services?.[0]?.imageUrl ?? row.imageUrl }
    }) }
  })
}

const HEAD = ['kind', 'path', 'title', 'description', 'heading']
function validateEmote(page, label, shared) {
  const { channels, window, emoteAt } = shared
  only(page, [...HEAD, 'code', 'words', 'uses', 'unsettled', 'chats', 'allChats', 'pace', 'services', 'rows', 'days', 'peak', 'with'], label)
  text(page.code, `${label}.code`, 60)
  if (page.words !== undefined) checkWords(page.words, `${label}.words`, page.code, shared)
  const { unsettled } = page
  if ((page.uses === null) !== (unsettled !== undefined)) fail(`${label}: a page has its uses, or the chats that keep them unknown`)
  if (unsettled) unsettledChats(unsettled, `${label}.unsettled`, channels)
  chatCounts(page, label, channels)
  number(page.pace, `${label}.pace`)
  if (page.chats < EMOTE_MIN_CHATS || (page.uses ?? total((page.rows ?? []).map(row => row.uses))) < EMOTE_MIN_USES) fail(`${label}: needs ${EMOTE_MIN_CHATS} chats and ${EMOTE_MIN_USES} uses`)
  if (!Array.isArray(page.services) || !page.services.length) fail(`${label}: needs the service the emote comes from`)
  for (const service of page.services) {
    only(service, ['provider', 'uses', 'imageUrl'], `${label}.services`)
    if (!unsettled) whole(service.uses, `${label}.service.uses`, 1)
    else if (service.uses !== undefined) fail(`${label}: a service has no count while its total is unknown`)
    if (!ownPicture(service.provider, service.imageUrl)) fail(`${label}: imageUrl must be the service's own picture`)
  }
  providerList(page.services.map(service => service.provider), `${label}.services`)
  if (!unsettled && total(page.services.map(service => service.uses)) !== page.uses) fail(`${label}: the services do not add up`)
  if (!Array.isArray(page.rows) || page.rows.length < EMOTE_MIN_CHATS) fail(`${label}: needs ${EMOTE_MIN_CHATS} chats to compare`)
  if (page.rows.length !== page.chats) fail(`${label}: chats must be the rows it lists`)
  page.rows.forEach((row, index) => useRow(row, `${label}.rows[${index}]`, channels))
  once(page.rows.map(row => row.login), `${label}.rows`)
  descending(page.rows.map(row => row.perThousand), `${label}: chats`)
  once([...page.rows, ...(unsettled ?? [])].map(row => row.login), `${label}: counted and unknown chats`)
  checkPeak(page.peak, `${label}.peak`, channels, window, page)
  checkWith(page.with, `${label}.with`, page.code, ['code', 'path', 'share', 'imageUrl'])
  for (const other of page.with) {
    if (other.imageUrl !== undefined && !IMAGE.test(other.imageUrl)) fail(`${label}: with.imageUrl must be the service's own picture`)
    if (other.path !== undefined && emoteAt.get(other.code)?.path !== other.path) fail(`${label}: ${other.code} links to another page`)
  }
  if (unsettled) {
    if (page.days !== null) fail(`${label}: no daily counts while its total is unknown`)
    return
  }
  const rest = page.uses - total(page.rows.map(row => row.uses))
  if (rest < page.allChats - page.chats || rest > (page.allChats - page.chats) * (EMOTE_CHAT_MIN_USES - 1)) fail(`${label}: the chats do not add up to its uses`)
  const dates = (Date.parse(window.to) - Date.parse(window.from)) / DAY_MS + 1
  if (!Array.isArray(page.days) || page.days.length < 14 || page.days.length !== dates) fail(`${label}: needs one count for each of the window's days, at least 14 days`)
  for (const count of page.days) whole(count, `${label}.days`)
  if (total(page.days) !== page.uses) fail(`${label}: the days do not add up to its uses`)
}

/** How many chats a code's section of the ranking names; the whole list is a page of its own. */
export const DETAIL_CHATS = 5
function validateRanking(page, label, shared) {
  const { channels, window, emoteAt } = shared
  only(page, [...HEAD, 'leftOut', 'rows', 'feelings'], label)
  // Emotes whose saved counts could place them here but can't be trusted: named, in no order of use, and never ranked.
  if (!Array.isArray(page.leftOut) || page.leftOut.length > MAX.leftOut) fail(`${label}.leftOut must be a list of at most ${MAX.leftOut}`)
  page.leftOut.forEach((item, index) => {
    const at = `${label}.leftOut[${index}]`
    only(item, ['code', 'path', 'chats'], at)
    text(item.code, `${at}.code`, 60)
    if (!rankable(item.code)) fail(`${at}: ${item.code} could not be ranked anyway`)
    unsettledChats(item.chats, `${at}.chats`, channels)
    const full = emoteAt.get(item.code)
    if (item.path !== full?.path || (full && !same(full.unsettled, item.chats))) fail(`${at}: disagrees with ${full?.path ?? 'the emote pages'}`)
    if (index && page.leftOut[index - 1].code.localeCompare(item.code, 'en') > 0) fail(`${label}.leftOut must be in alphabetical order`)
    const alone = new RegExp(`(?<![A-Za-z0-9_])${item.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`)
    for (const key of ['title', 'description', 'heading']) if (alone.test(page[key])) fail(`${label}.${key}: names ${item.code}, which has no count`)
  })
  rowsOf(page.rows, label, 10, MAX.ranking).forEach((row, index) => {
    const at = `${label}.rows[${index}]`
    only(row, ['code', 'provider', 'providers', 'imageUrl', 'uses', 'chats', 'allChats', 'top', 'topCount', 'detail'], at)
    text(row.code, `${at}.code`, 60)
    if (!rankable(row.code)) fail(`${at}: ${row.code} has no letter from A to Z`)
    providerList(row.providers, `${at}.providers`)
    if (row.providers[0] !== row.provider) fail(`${at}: provider must be the first of its providers`)
    if (!ownPicture(row.provider, row.imageUrl)) fail(`${at}: imageUrl must be the service's own picture`)
    chatCounts(row, at, channels)
    if (row.chats < RANKING_MIN_CHATS) fail(`${at}: needs ${RANKING_MIN_CHATS} chats`)
    useRow(row.top, `${at}.top`, channels)
    useRow(row.topCount, `${at}.topCount`, channels)
    if (row.topCount.uses < row.top.uses || row.topCount.perThousand > row.top.perThousand || row.topCount.uses > row.uses) fail(`${at}: its leaders disagree`)
    const { detail } = row
    if (detail === undefined) return
    only(detail, ['slug', 'pace', 'rows', 'peak', 'with'], `${at}.detail`)
    if (!/^[a-z0-9-]{1,40}$/.test(detail.slug ?? '')) fail(`${at}.detail: unsupported slug`)
    number(detail.pace, `${at}.detail.pace`)
    if (rowsOf(detail.rows, `${at}.detail`, 1).length !== Math.min(DETAIL_CHATS, row.chats)) fail(`${at}.detail: needs its first ${DETAIL_CHATS} chats`)
    detail.rows.forEach((chat, place) => useRow(chat, `${at}.detail.rows[${place}]`, channels))
    once(detail.rows.map(chat => chat.login), `${at}.detail.rows`)
    descending(detail.rows.map(chat => chat.perThousand), `${at}.detail: chats`)
    const most = detail.rows.find(chat => chat.login === row.topCount.login)
    if (!same(detail.rows[0], row.top) || (most && !same(most, row.topCount)) || detail.rows.some(chat => chat.uses > row.topCount.uses) || total([...detail.rows, ...(most ? [] : [row.topCount])].map(chat => chat.uses)) > row.uses) fail(`${at}.detail: disagrees with its row`)
    checkPeak(detail.peak, `${at}.detail.peak`, channels, window, { uses: row.topCount.uses, rows: detail.rows })
    checkWith(detail.with, `${at}.detail.with`, row.code, ['code', 'share'])
  })
  // Capitals don't make another emote: every count joins them.
  once([...page.rows, ...page.leftOut].map(row => row.code.toLowerCase()), `${label}: codes`)
  once(page.rows.flatMap(row => row.detail ? [row.detail.slug] : []), `${label}: sections`)
  descending(page.rows.map(row => row.uses), `${label}: codes`)
  // A page in the same file that could take a place here is ranked, or named as left out: a lost row would move every place below it.
  const named = new Set([...page.rows, ...page.leftOut].map(row => row.code))
  for (const full of emoteAt.values()) if (full.chats >= RANKING_MIN_CHATS && (full.uses === null || full.uses > page.rows.at(-1).uses) && !named.has(full.code)) fail(`${label}: ${full.code} has a page but no place here`)
  // A code with a page in the same file says the same there, and its section links to it.
  return { ...page, ...(page.feelings === undefined ? {} : { feelings: checkFeelings(page.feelings, `${label}.feelings`, page.rows, shared) }), rows: page.rows.map((row, index) => {
    const full = emoteAt.get(row.code)
    if (!full) return row
    const own = page => [page.imageUrl, page.providers, page.detail && [`/emotes/${page.detail.slug}`, page.detail.pace, page.detail.peak, page.detail.with]]
    const theirs = [full.services?.[0]?.imageUrl, full.services?.map(service => service.provider), row.detail && [full.path, full.pace, full.peak, full.with?.map(({ code, share }) => ({ code, share }))]]
    if (!same(own(row), theirs)) fail(`${label}.rows[${index}]: disagrees with ${full.path}`)
    if (full.uses !== row.uses || full.chats !== row.chats || full.allChats !== row.allChats || !same(full.rows?.[0], row.top) || (row.detail && !same(full.rows?.slice(0, DETAIL_CHATS), row.detail.rows))) fail(`${label}.rows[${index}]: disagrees with ${full.path}`)
    return { ...row, path: full.path }
  }) }
}

/**
 * How often each hour of the day was looked at for "streamers live": once at half past, from noon UTC on the first full
 * day until the last full day ends. Only the window decides it, so a file can't claim more looks than there were.
 */
export function hourlyLooks({ from, to }, timeZone) {
  const looks = Array(24).fill(0)
  for (let at = Date.parse(from) + 1.5 * DAY_MS + 1_800_000; at < Date.parse(to); at += 3_600_000) looks[Math.floor(zoneClock(at, timeZone).minute / 60)]++
  return looks
}

/** The overview of start times. What it says about the sample is dated and stays true; which rows are current is worked out here. */
function finishTimes(page, label, { channels, window }, now) {
  only(page, ['kind', 'path', 'timeZone', 'places', 'hours', 'hourSamples', 'tracked', 'rows'], label)
  if (!Object.hasOwn(USUAL_ZONES, page.timeZone ?? '')) fail(`${label}: unsupported timeZone`)
  const zones = rowsOf(page.places, `${label}: needs its clocks`, 1, 6).map(place => Object.keys(USUAL_ZONES).find(zone => USUAL_ZONES[zone].place === place) ?? fail(`${label}: no clock for ${place}`))
  once(page.places, `${label}.places`)
  if (zones[0] !== page.timeZone) fail(`${label}: the first clock must be the timeZone's`)
  if (page.tracked !== window.chats) fail(`${label}: tracked must be every chat`)
  for (const key of ['hours', 'hourSamples']) if (!Array.isArray(page[key]) || page[key].length !== 24) fail(`${label}.${key}: needs 24 hours`)
  page.hours.forEach((value, hour) => { number(value, `${label}.hours[${hour}]`); if (value > page.tracked) fail(`${label}: more streamers live than there are`) })
  page.hourSamples.forEach((value, hour) => whole(value, `${label}.hourSamples[${hour}]`, 1))
  hourlyLooks(window, page.timeZone).forEach((value, hour) => { if (page.hourSamples[hour] !== value) fail(`${label}.hourSamples[${hour}]: the window has ${value} looks at that hour, not ${page.hourSamples[hour]}`) })
  const rows = rowsOf(page.rows, label, 10, MAX.times).map((row, index) => {
    const at = `${label}.rows[${index}]`
    const channel = chatRow(row, at, channels, ['steady', 'lastStart', 'lastEnd', 'within', 'total', 'days', 'usualDays', 'usualMinute', 'length', 'clocks'])
    whole(row.total, `${at}.total`, USUAL_MIN_STREAMS)
    whole(row.within, `${at}.within`)
    if (row.total > channel.streams) fail(`${at}: more starts than ${row.login} had streams`)
    if (row.within > row.total) fail(`${at}: more streams fit than there were`)
    if (typeof row.steady !== 'boolean') fail(`${at}.steady must be true or false`)
    if (row.steady && row.within / row.total < STEADY_SHARE) fail(`${at}: ${row.login} is not steady`)
    past(row.lastEnd, `${at}.lastEnd`, now)
    inWindow(row.lastEnd, `${at}.lastEnd`, window)
    inWindow(row.lastStart, `${at}.lastStart`, window)
    if (Date.parse(row.lastStart) >= Date.parse(row.lastEnd)) fail(`${at}: its last stream ended before it began`)
    if (!Array.isArray(row.usualDays) || row.usualDays.some((day, place) => !Number.isInteger(day) || day < 0 || day > 6 || (place && day <= row.usualDays[place - 1]))) fail(`${at}.usualDays must be days 0 to 6`)
    if (row.days !== dayWords(row.usualDays)) fail(`${at}.days must name its usualDays`)
    whole(row.usualMinute, `${at}.usualMinute`)
    if (row.usualMinute >= 1440) fail(`${at}.usualMinute must be a minute of the day`)
    if (!/^(?=\d)(?:\d{1,2} h)?(?: ?[1-5]?\d min)?$/.test(row.length ?? '')) fail(`${at}.length must be hours and minutes`)
    if (!Array.isArray(row.clocks) || row.clocks.length !== zones.length) fail(`${at}: needs a time for every clock`)
    zones.forEach((zone, place) => {
      const there = usualStartIn({ minute: row.usualMinute, days: [], timeZone: page.timeZone }, zone, Date.parse(row.lastStart))
      if (row.clocks[place] !== clockWords(there.minute)) fail(`${at}: ${row.clocks[place]} is not that start in ${page.places[place]}`)
    })
    return { ...row, fresh: usualIsFresh(row.lastEnd, now) }
  })
  once(rows.map(row => row.login), `${label}.rows`)
  const steady = rows.filter(row => row.steady).length
  // True on every day it is read: it says what the sample showed, never what is usual now.
  return { ...page, rows,
    heading: `When ${rows.length} big Twitch streamers went live`,
    title: `Twitch stream times: when ${rows.length} big streamers went live — StreamPulse`,
    description: `${steady} of ${rows.length} big Twitch streamers kept a steady start time from ${periodWords(window.from, window.to)}. See when each one began and which hours had the most streamers live.` }
}

function validateReport(page, label, { channels, window, times }) {
  only(page, [...HEAD, 'rows', 'minutes', 'schedule', 'eligible', 'excluded'], label)
  rowsOf(page.rows, label, 10, MAX.channels).forEach((row, index) => {
    const at = `${label}.rows[${index}]`
    const channel = chatRow(row, at, channels, ['rate', 'messages', 'viewers', 'perThousandViewers', 'hours'])
    whole(row.rate, `${at}.rate`, 1); whole(row.hours, `${at}.hours`, 1)
    if (row.messages !== channel.messages) fail(`${at}: ${row.login}'s messages are not the sample's`)
    if (row.viewers === null || row.perThousandViewers === null) { if (row.viewers !== row.perThousandViewers) fail(`${at}: a rate per viewer needs viewers`); return }
    whole(row.viewers, `${at}.viewers`, 1); number(row.perThousandViewers, `${at}.perThousandViewers`)
    // The speed is shown to the whole message, so the check allows for the half it may have lost.
    if (Math.abs(row.perThousandViewers - row.rate / row.viewers * 1000) > 500 / row.viewers + 0.0501) fail(`${at}: ${row.login}'s rate per viewer does not follow from its speed`)
  })
  once(page.rows.map(row => row.login), `${label}.rows`)
  if (page.rows.length !== channels.size) fail(`${label}: every channel needs a row`)
  if (page.rows.some((row, index) => index && row.rate > page.rows[index - 1].rate)) fail(`${label}: chats must run from fastest to slowest`)
  if (Math.abs(total(page.rows.map(row => row.hours)) - window.spanMinutes / 60) > page.rows.length / 2) fail(`${label}: the hours are not the sample's`)
  for (const key of ['minutes', 'schedule', 'excluded']) if (!Array.isArray(page[key])) fail(`${label}.${key} must be a list`)
  const minute = (row, at, keys = []) => {
    const channel = chatRow(row, at, channels, ['at', 'messages', 'emotes', ...keys])
    inWindow(row.at, `${at}.at`, window)
    whole(row.messages, `${at}.messages`, 1)
    if (row.messages > channel.messages) fail(`${at}: more messages in a minute than in the month`)
    if (row.emotes !== null) whole(row.emotes, `${at}.emotes`)
  }
  page.excluded.forEach((item, index) => {
    const at = `${label}.excluded[${index}]`
    if (item?.from === 'minutes') return minute(item, at, ['from'])
    if (item?.from !== 'viewers') fail(`${at}: left out of what?`)
    chatRow(item, at, channels, ['from', 'at', 'viewers', 'nextHighest', 'medianWithout'])
    inWindow(item.at, `${at}.at`, window)
    for (const key of ['viewers', 'nextHighest', 'medianWithout']) whole(item[key], `${at}.${key}`, 1)
    if (item.nextHighest >= item.viewers) fail(`${at}: the next highest reading is higher`)
  })
  const left = page.excluded.filter(item => item.from === 'minutes').map(item => item.login)
  page.minutes.forEach((row, index) => {
    const at = `${label}.minutes[${index}]`
    minute(row, at, ['emote'])
    if (left.includes(row.login)) fail(`${label}: ${row.login} is left out of the busiest minutes, and listed in them`)
    if (row.emote !== undefined) { only(row.emote, ['code', 'uses'], `${at}.emote`); text(row.emote.code, `${at}.emote.code`, 60); whole(row.emote.uses, `${at}.emote.uses`, 1); if (row.emotes !== null && row.emote.uses > row.emotes) fail(`${at}: more uses of ${row.emote.code} than emotes`) }
  })
  descending(page.minutes.map(row => row.messages), `${label}: minutes`)
  once([...left, ...page.minutes.map(row => row.login)], `${label}.minutes`)
  if (left.length + page.minutes.length !== channels.size) fail(`${label}: every channel needs a busiest minute, listed or left out`)
  whole(page.eligible, `${label}.eligible`, page.schedule.length)
  if (page.eligible > channels.size) fail(`${label}: more schedules than channels`)
  page.schedule.forEach((row, index) => {
    const at = `${label}.schedule[${index}]`
    chatRow(row, at, channels, ['within', 'total'])
    whole(row.within, `${at}.within`); whole(row.total, `${at}.total`, USUAL_MIN_STREAMS)
    if (row.within > row.total || row.within / row.total < STEADY_SHARE) fail(`${at}: ${row.login} is not steady`)
  })
  once(page.schedule.map(row => row.login), `${label}.schedule`)
  if (times) {
    const said = rows => rows.map(row => `${row.login} ${row.within}/${row.total}`).sort().join()
    if (page.eligible !== times.rows.length || said(page.schedule) !== said(times.rows.filter(row => row.steady))) fail(`${label}: its schedule is not the one on ${times.path}`)
  }
}

export function validateDataPages(input, { now = new Date(), local = false } = {}) {
  if (input?.schemaVersion !== 1 || !Array.isArray(input.pages)) fail('expected schemaVersion 1 and a pages list')
  only(input, ['schemaVersion', 'window', 'counting', 'review', 'revision', 'pages'], 'the file')
  if (input.pages.length > MAX.pages) fail(`at most ${MAX.pages} pages`)
  if (input.review?.approved !== true && !local) fail('a person must approve these pages first')
  past(input.review?.reviewedAt, 'review.reviewedAt', now)
  // Which edition a citation names. A later one says what it corrected.
  const { revision } = input
  only(revision, ['number', 'date', 'note'], 'revision')
  whole(revision.number, 'revision.number', 1); calendarDate(revision.date, 'revision.date')
  if (revision.number > 1 || revision.note !== undefined) words(revision.note, 'revision.note', 300)
  const channels = checkWindow(input.window, now)
  // How many saved emote counts there were, and how many no number here uses because one name held the same count twice.
  const { counting } = input
  only(counting, ['names', 'leftOut'], 'counting')
  whole(counting.names, 'counting.names', 1); whole(counting.leftOut, 'counting.leftOut')
  if (counting.leftOut > counting.names) fail('counting: more left out than there were')
  for (const [index, source] of input.pages.entries()) if (!KINDS[source?.kind]?.test(source.path)) fail(`pages[${index}] ${source?.path}: kind and address disagree`)
  const emoteAt = new Map(input.pages.filter(page => page.kind === 'emote').map(page => [page.code, page]))
  const shared = { channels, window: input.window, emoteAt, local, times: input.pages.find(page => page.kind === 'times') }
  const seen = { path: new Set(), title: new Set(), description: new Set() }
  const pages = input.pages.map((source, index) => {
    const label = `pages[${index}] ${source.path}`
    const page = source.kind === 'times' ? finishTimes(source, label, shared, now) : source
    words(page.title, `${label}.title`, 90)
    words(page.description, `${label}.description`, 200)
    words(page.heading, `${label}.heading`, 90)
    for (const key of Object.keys(seen)) {
      if (seen[key].has(page[key])) fail(`${label}: another page has the same ${key}`)
      seen[key].add(page[key])
    }
    if (page.kind === 'emote') validateEmote(page, label, shared)
    if (page.kind === 'report') validateReport(page, label, shared)
    return page.kind === 'emotes' ? validateRanking(page, label, shared) : page
  })
  const emotes = pages.filter(page => page.kind === 'emote')
  once(emotes.map(page => page.code.toLowerCase()), 'emote pages')
  emotes.forEach((page, index) => {
    for (const other of emotes.slice(index + 1)) {
      const [a, b] = [emoteFacts(page), emoteFacts(other)]
      if (Object.keys(a).filter(key => a[key] !== b[key]).length < EMOTE_MIN_DISTINCT_FACTS) fail(`${page.path} and ${other.path}: fewer than ${EMOTE_MIN_DISTINCT_FACTS} facts differ`)
    }
  })
  const period = periodWords(input.window.from, input.window.to)
  const { channels: _, ...span } = input.window
  return pages.map(page => ({ ...withLikes(page, shared), period, revision, window: page.kind === 'emote' ? span : input.window, reviewedAt: input.review.reviewedAt, ...(page.kind === 'emote' || page.kind === 'emotes' ? { counting } : {}), ...(local ? { localOnly: true } : {}) }))
}

export function loadDataPages(root, { now = new Date(), local = process.env[LOCAL_DATA_PAGES_ENV] } = {}) {
  const source = local || join(root, 'content', 'data-pages.json')
  if (!existsSync(source)) return []
  return validateDataPages(JSON.parse(readFileSync(source, 'utf8')), { now, local: Boolean(local) })
}

export const dataPageSlug = path => path.slice(1).replaceAll('/', '--')
export const dataPageMetadata = page => ({ title: page.title, description: page.description, canonicalPath: page.path, robots: page.localOnly ? 'noindex,nofollow' : 'index,follow' })

/** A code's section of the ranking. */
export const emoteSection = slug => `emote-${slug}`

/** Where each emote's answer is by its code, the ranking under '' and the other reports by path: the streamer pages link to them. */
export function emotePagePaths(pages) {
  const ranking = pages.find(page => page.kind === 'emotes')
  return Object.fromEntries([
    ...pages.flatMap(page => page.kind === 'emote' ? [[page.code, page.path]] : page.kind === 'emotes' ? [['', page.path]] : [[page.path, page.path]]),
    ...(ranking?.rows ?? []).flatMap(row => row.detail ? [[row.code, `${ranking.path}#${emoteSection(row.detail.slug)}`]] : []),
  ])
}

/** The short names the streamer list gives two of these pages. Kept here so a build without them holds neither address. */
const NAV_WORDS = { '/chat-report': 'Compare streamers', '/stream-times': 'Usual stream times' }

/** One small file per page, loaded with its route, and the overview pages' links for /recaps. */
export function prepareDataPages(root, options) {
  const pages = loadDataPages(root, options)
  // Every emote page links up to the list.
  if (pages.some(page => page.kind === 'emote') && !pages.some(page => page.kind === 'emotes')) fail('emote pages need the /emotes page')
  const directory = join(root, 'src', 'generated', 'data-pages')
  mkdirSync(directory, { recursive: true })
  for (const file of readdirSync(directory)) if (file.endsWith('.json')) rmSync(join(directory, file))
  for (const page of pages) writeFileSync(join(directory, `${dataPageSlug(page.path)}.json`), `${JSON.stringify(page)}\n`)
  const links = pages.filter(page => page.kind !== 'emote').map(page => ({ kind: page.kind, path: page.path, heading: page.heading, description: page.description, period: page.period, ...(NAV_WORDS[page.path] ? { nav: NAV_WORDS[page.path] } : {}), ...(page.localOnly ? { localOnly: true } : {}) }))
  writeFileSync(join(root, 'src', 'generated', 'data-page-links.json'), `${JSON.stringify(links, null, 2)}\n`)
  return pages
}

/** Read back what this build was prepared with, so the documents and the app never disagree. */
export function readDataPages(root) {
  const directory = join(root, 'src', 'generated', 'data-pages')
  if (!existsSync(directory)) return []
  return readdirSync(directory).filter(file => file.endsWith('.json')).sort().map(file => JSON.parse(readFileSync(join(directory, file), 'utf8')))
}

export function sitemapWithDataPages(xml, pages) {
  return xml.replace('</urlset>', `${pages.filter(page => !page.localOnly).map(page => `  <url><loc>${ORIGIN}${page.path}</loc><lastmod>${page.reviewedAt}</lastmod></url>\n`).join('')}</urlset>`)
}

export function dataPageStructuredData(page) {
  const crumbs = [['Home', '/'], ...(page.kind === 'emote' ? [['Twitch emotes', '/emotes']] : []), [page.kind === 'emote' ? page.code : page.heading, page.path]]
  const list = page.kind === 'emotes' ? page.rows.slice(0, 25).map(row => ({ name: row.code, path: row.detail && `${page.path}#${emoteSection(row.detail.slug)}` })) : page.kind === 'emote' ? [] : page.rows.map(row => ({ name: row.name, path: row.path }))
  return {
    '@context': 'https://schema.org', '@type': page.kind === 'emote' ? 'WebPage' : 'CollectionPage', name: page.title, description: page.description, url: `${ORIGIN}${page.path}`, inLanguage: 'en', temporalCoverage: `${page.window.from}/${page.window.to}`, dateModified: page.reviewedAt,
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, path], index) => ({ '@type': 'ListItem', position: index + 1, name, item: `${ORIGIN}${path}` })) },
    ...(list.length ? { mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.map(({ name, path }, index) => ({ '@type': 'ListItem', position: index + 1, name, ...(path ? { url: `${ORIGIN}${path}` } : {}) })) } } : {}),
  }
}

/** Whether the generated files hold any of these pages: a build without them leaves their route and code out (vite.config.ts). */
export const hasDataPages = root => readDataPages(root).length > 0

/** Documents only. Pages serves .htm and .xhtml as pages too. */
export const isDocument = file => /\.x?html?$/i.test(file)
export const filesUnder = folder => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? filesUnder(join(folder, entry.name)) : [join(folder, entry.name)]) : []
const some = files => `${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}`

/**
 * Why a production deploy must not run: drafts are switched on, in the generated files, or already in what was
 * built. dist is read by itself, because it can outlive the files it was built from; its streamer documents are
 * recap-pilot.mjs's to check. A document counts as unapproved unless its address is known (public-page-list.mjs, or
 * content/data-pages.json, approved): a marker can be missing, an address can't.
 */
export function localDataPageBlockers(root, env = process.env) {
  let approved = [], broken = []
  try { approved = loadDataPages(root, { local: '' }) } catch (error) { broken = [`content/data-pages.json: ${error.message}`] }
  // Which rows are current moves with the clock; everything else must be what a person approved.
  const said = page => JSON.stringify(page, (key, value) => key === 'fresh' ? undefined : value)
  const byPath = new Map(approved.map(page => [page.path, said(page)]))
  const drafts = readDataPages(root).filter(page => page.localOnly || byPath.get(page.path) !== said(page))
  const linksFile = join(root, 'src', 'generated', 'data-page-links.json')
  const links = existsSync(linksFile) ? JSON.parse(readFileSync(linksFile, 'utf8')).filter(link => link?.localOnly || !byPath.has(link?.path)) : []
  const dist = join(root, 'dist')
  const built = filesUnder(dist).filter(file => {
    if (relative(dist, file).startsWith('_recap-pages')) return false
    if (isDocument(file)) {
      const name = relative(dist, file).replaceAll('\\', '/')
      return !(STATIC_FILES.has(name) || byPath.has(`/${name.replace(/\.html$/, '')}`)) || readFileSync(file, 'utf8').includes('data-local-candidate')
    }
    // The bundler writes true as !0.
    return /\.(?:m?js|json)$/.test(file) && /["']?localOnly["']?\s*:\s*(?:true|!0)/.test(readFileSync(file, 'utf8'))
  }).map(file => relative(root, file).replaceAll('\\', '/'))
  return [
    ...broken,
    ...(env[LOCAL_DATA_PAGES_ENV] ? [`${LOCAL_DATA_PAGES_ENV} is set; unapproved data pages are for local builds only`] : []),
    ...(drafts.length ? [`src/generated/data-pages holds ${drafts.length} unapproved page(s)`] : []),
    ...(links.length ? [`src/generated/data-page-links.json links to ${links.length} unapproved page(s)`] : []),
    ...(built.length ? [`dist holds unapproved pages: ${some(built)}. Delete dist and build again`] : []),
  ]
}
