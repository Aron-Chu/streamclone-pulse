/** Made-up numbers in content/data-pages.json's shape, for tests: ten channels, one month, nobody real. */
import { perThousand } from '../data-pages.mjs'
import { clockWords, dayWords, usualStartIn } from '../usual-times.mjs'

export const DEMO_IMAGE = 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0'
export const DEMO_REVIEWED = '2026-12-24T10:00:00Z'
const MESSAGES = 10_000
export const demoChat = n => ({ login: `demo${n}`, name: `Demo${n}`, path: `/analytics/demo${n}` })
export const demoWindow = () => ({
  from: '2026-11-21', to: '2026-12-20', firstStart: '2026-11-21T09:00:00Z', lastEnd: '2026-12-20T09:00:00Z', streams: 300, chats: 10, messages: 10 * MESSAGES,
  measuredMinutes: 5900, spanMinutes: 6000, leftOutStreams: 0, unusableStreams: 0, channels: Array.from({ length: 10 }, (_, i) => ({ ...demoChat(i + 1), messages: MESSAGES, streams: 30 })),
})
export const demoFile = (pages, approved = true) => ({ schemaVersion: 1, window: demoWindow(), counting: { names: 90_000, leftOut: 1200 }, review: { approved, reviewedAt: DEMO_REVIEWED }, revision: { number: 1, date: '2026-12-24' }, pages })
const use = (n, uses) => ({ ...demoChat(n), uses, perThousand: perThousand(uses, MESSAGES) })

/** `n` moves the numbers that make one emote's page its own. */
export function demoEmote(code, n) {
  const rows = Array.from({ length: 5 + n % 5 }, (_, i) => use(i + 1, 3000 - i * 300 - n)), uses = rows.reduce((sum, row) => sum + row.uses, 0)
  const days = Array(30).fill(Math.floor(uses / 30)); days[29] += uses % 30
  return { kind: 'emote', path: `/emotes/${code.toLowerCase()}`, code, title: `${code} on Twitch`, description: `Who used ${code}.`, heading: `${code} on Twitch`,
    uses, chats: rows.length, allChats: rows.length, pace: 1 + n / 10, services: [{ provider: 'twitch', uses, imageUrl: DEMO_IMAGE }], rows, days,
    peak: { ...demoChat(1), at: '2026-12-01T10:00:00Z', offsetSeconds: 60, uses: 5, messages: 50 }, with: [{ code: `With${n}`, share: 40 }] }
}
/** The same emote when one chat's saved minutes can't be counted: no total, no days, and that chat named instead. */
export function demoUnsettled(code, n) {
  const page = demoEmote(code, n)
  return { ...page, uses: null, unsettled: [demoChat(10)], services: page.services.map(({ provider, imageUrl }) => ({ provider, imageUrl })), days: null }
}
/** Rate leader Demo1 and count leader Demo1, unless a test says otherwise. */
export const demoRanking = (base = 2000) => ({ kind: 'emotes', path: '/emotes', title: 'Most used', description: 'Made up ranking.', heading: 'Most used', leftOut: [],
  rows: Array.from({ length: 10 }, (_, i) => { const top = use(1, base - i * 10); return { code: `E${i}`, provider: 'twitch', providers: ['twitch'], imageUrl: DEMO_IMAGE, uses: top.uses * 2, chats: 5, allChats: 6, top, topCount: top } }) })
export const demoDetail = (row, slug) => ({ ...row, detail: { slug, pace: 1.2, rows: [row.top, use(2, 300), use(3, 200), use(4, 100), use(5, 60)], peak: { ...demoChat(2), at: '2026-12-02T10:00:00Z', offsetSeconds: 120, uses: 9, messages: 80 }, with: [{ code: 'Beside', share: 25 }] } })

const PLACES = [['New York', 'America/New_York'], ['London', 'Europe/London']]
export function demoTime(n, change = {}) {
  const row = { ...demoChat(n), steady: n <= 7, lastStart: '2026-12-20T03:00:00Z', lastEnd: '2026-12-20T09:00:00Z', within: n <= 7 ? 9 : 4, total: 10, usualDays: [0, 1, 2, 3, 4], usualMinute: 1320, length: '4 h', ...change }
  return { ...row, days: dayWords(row.usualDays), clocks: PLACES.map(([, zone]) => clockWords(usualStartIn({ minute: row.usualMinute, days: [], timeZone: PLACES[0][1] }, zone, Date.parse(row.lastStart)).minute)), ...change }
}
// From 22 November at 12:30 UTC (7:30 AM in New York) to 19 December at 23:30: 27 days, and once more for 7 AM to 6 PM.
const LOOKS = Array.from({ length: 24 }, (_, hour) => hour >= 7 && hour < 19 ? 28 : 27)
export const demoTimes = (change = {}, first = {}) => ({ kind: 'times', path: '/stream-times', timeZone: PLACES[0][1], places: PLACES.map(([place]) => place), hours: Array(24).fill(2), hourSamples: [...LOOKS], tracked: 10,
  rows: Array.from({ length: 10 }, (_, i) => demoTime(i + 1, i ? {} : first)), ...change })

export const demoReport = (change = {}) => ({ kind: 'report', path: '/chat-report', title: 'Busiest', description: 'Made up report.', heading: 'Busiest',
  rows: Array.from({ length: 10 }, (_, i) => ({ ...demoChat(i + 1), rate: 100 - i, messages: MESSAGES, viewers: i ? 1000 : null, perThousandViewers: i ? 100 - i : null, hours: 10 })),
  minutes: Array.from({ length: 9 }, (_, i) => ({ ...demoChat(i + 2), at: '2026-12-19T09:00:00Z', messages: 90 - i, emotes: 4 })),
  schedule: Array.from({ length: 7 }, (_, i) => ({ ...demoChat(i + 1), within: 9, total: 10 })), eligible: 10,
  excluded: [{ ...demoChat(1), from: 'minutes', at: '2026-12-13T12:36:00Z', messages: 9000, emotes: 12 }, { ...demoChat(2), from: 'viewers', at: '2026-12-16T12:00:00Z', viewers: 900_000, nextHighest: 2100, medianWithout: 990 }], ...change })
