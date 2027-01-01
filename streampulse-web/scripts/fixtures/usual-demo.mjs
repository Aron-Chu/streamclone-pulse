/**
 * Made-up streamers and emote counts for a local look at the usual-times pages and the emote ranking, and for
 * their tests. Nobody here is real. `node scripts/fixtures/usual-demo.mjs <folder>` writes both files; build with
 * RECAP_PILOT_LOCAL_EXTRA=<folder>/usual-pages.json EMOTE_SNAPSHOT_LOCAL=<folder>/emotes.json
 * (scripts/pages-deploy-prod.mjs refuses such a build).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DAY = 86_400_000
/** The same "random" numbers every run. */
function dice(seed) {
  let state = seed
  return () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }
}

export const DEMO_CHANNELS = [
  // Evenings, Monday to Friday, and one odd Saturday.
  { login: 'maplepixel', name: 'MaplePixel', seed: 7, startHourEt: 19, days: [1, 2, 3, 4, 5], extra: [[6, 1, 14]], late: [3, 11], spread: 22, hours: 5.2, rate: 310, curve: [0.8, 1.02, 1.2, 1.05, 0.92], viewers: 8400, game: 'Just Chatting',
    emotes: [['maplepComfy', 'twitch', 41200], ['LUL', 'twitch', 30480], ['KEKW', 'seventv', 22910], ['Clap', 'seventv', 12050], ['monkaS', 'bttv', 7630]] },
  { login: 'briarfoxtv', name: 'BriarFoxTV', seed: 21, startHourEt: 18.5, days: [0, 2, 4, 6], extra: [], late: [], spread: 28, hours: 3.6, rate: 95, curve: [1.1, 1.05, 0.9, 0.8], viewers: 1900, game: 'Stardew Valley',
    emotes: [['briarfWave', 'twitch', 6120], ['LUL', 'twitch', 4870], ['catJAM', 'seventv', 3990], ['Clap', 'seventv', 1420], ['FeelsGoodMan', 'bttv', 980]] },
  // Goes live whenever: the page must say so.
  { login: 'junodrift', name: 'JunoDrift', seed: 42, startHourEt: 15, days: [0, 1, 3, 4, 6], extra: [], late: [], spread: 540, hours: 7.4, rate: 640, curve: [0.7, 0.85, 0.95, 1.05, 1.15, 1.2, 1.1], viewers: 21500, game: 'VALORANT',
    emotes: [['OMEGALUL', 'seventv', 98110], ['junodrGG', 'twitch', 61240], ['KEKW', 'seventv', 55030], ['Pog', 'bttv', 21780], ['LUL', 'twitch', 18900]] },
]

/** `now`: the four weeks end the day before it. */
export function demoPage(channel, now) {
  const roll = dice(channel.seed)
  const today = Math.floor(now.getTime() / DAY)
  const due = []
  for (let back = 28; back >= 1; back--) {
    const weekday = (today - back + 4) % 7
    if (channel.days.includes(weekday)) due.push([today - back, channel.startHourEt])
    for (const [day, week, hour] of channel.extra) if (day === weekday && Math.ceil(back / 7) === week) due.push([today - back, hour])
  }
  const streams = due.map(([day, hour], index) => {
    const minutesOff = Math.round((roll() - 0.5) * 2 * channel.spread) + (channel.late.includes(index) ? 105 : 0)
    // Eastern Standard Time is UTC-5 across these December weeks.
    const start = day * DAY + (hour + 5) * 3_600_000 + minutesOff * 60_000
    const durationSeconds = Math.round(channel.hours * 3600 * (0.88 + roll() * 0.24))
    const measuredMinutes = Math.floor(durationSeconds / 60 * (0.95 + roll() * 0.05))
    const lift = 0.85 + roll() * 0.3
    const hourlyRates = channel.curve.slice(0, Math.floor(durationSeconds / 3600)).map(part => Math.round(channel.rate * part * lift * (0.94 + roll() * 0.12)))
    return { streamId: String(900000000 + channel.seed * 1000 + index), startedAt: new Date(start).toISOString().replace('.000', ''), durationSeconds, measuredMinutes,
      messages: Math.round(channel.rate * lift * measuredMinutes), averageViewers: Math.round(channel.viewers * (0.8 + roll() * 0.4)), hourlyRates }
  })
  const last = streams.at(-1)
  const rate = last.messages / last.measuredMinutes
  const moment = (part, score, times) => ({ offsetSeconds: Math.floor(last.durationSeconds * part), score, chatCount: Math.round(rate * times), emoteCount: Math.round(rate * times * 0.6) })
  const topEmotes = channel.emotes.map(([code, provider, count]) => ({ code, count: Math.round(count / streams.length), provider }))
  const reviewedAt = new Date(Date.parse(last.startedAt) + last.durationSeconds * 1000 + 3_600_000).toISOString().replace('.000', '')
  return {
    kind: 'channel', login: channel.login, displayName: channel.name, game: channel.game,
    title: `${channel.name} Twitch chat stats — StreamPulse`,
    description: `Made-up example: how fast ${channel.name}’s chat moves, its emotes and the last stream’s best moments.`,
    summary: `Made-up example page for ${channel.name}.`,
    startedAt: last.startedAt, durationSeconds: last.durationSeconds, nonMissingRollupMinutes: last.measuredMinutes,
    channelSample: { streamId: last.streamId, firstMinuteOffsetSeconds: 0, messages: last.messages, peakPerMinute: Math.round(rate * 3.4) },
    coverage: { state: 'partial', description: 'Made-up example.' },
    moments: [moment(0.41, 88, 3.4), moment(0.72, 79, 2.8), moment(0.18, 71, 2.5)],
    topEmotes,
    usual: { streams, emotes: channel.emotes.map(([code, provider, count]) => ({ code, count, services: [{ provider, count }] })), emotesPartial: true, madeUp: true },
    replay: { state: 'unavailable' },
    review: { approved: false, reviewedAt, expiresAt: new Date(Date.parse(reviewedAt) + 30 * DAY).toISOString().replace('.000', ''),
      sourceUrl: `https://api.streampulse.stream/v1/portal/analytics/channels/${channel.login}/live`, notes: 'Made up for a local look. Not a real person.' },
  }
}

const TWITCH = id => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`
const DEMO_EMOTES = [
  ['LUL', 'twitch', 212000, 640, 2, '425618'], ['o7', 'seventv', 148000, 410, 5], ['KEKW', 'seventv', 139400, 388, 1], ['maplepComfy', 'twitch', 121800, 3, null, , ['MaplePixel', 'maplepixel', 119600]],
  ['OMEGALUL', 'seventv', 118200, 301, 4], ['Kappa', 'twitch', 96100, 512, 6, '25'], ['Clap', 'seventv', 90300, 366, 7], ['junodrGG', 'twitch', 88700, 2, 3, , ['JunoDrift', 'junodrift', 88100]],
  ['catJAM', 'seventv', 74900, 290, 11], ['monkaS', 'bttv', 70200, 275, 9], ['BibleThump', 'twitch', 61800, 344, 10, '86'], ['NotLikeThis', 'twitch', 60500, 398, 12, '58765'],
  ['Pog', 'bttv', 58800, 233, 8], ['WutFace', 'twitch', 49700, 301, 15, '28087'], ['EZ', 'seventv', 47100, 262, 14], ['AYAYA', 'seventv', 41300, 140, 13],
  ['LETSGO', 'seventv', 39800, 171, 21], ['Kreygasm', 'twitch', 34600, 257, 17, '41'], ['ZreknarF', 'ffz', 30900, 88, 16], ['SeemsGood', 'twitch', 28400, 263, 18, '64138'],
  ['briarfWave', 'twitch', 27700, 1, null, , ['BriarFoxTV', 'briarfoxtv', 27700]], ['Sadge', 'seventv', 26900, 158, 19], ['ResidentSleeper', 'twitch', 22100, 219, 20, '245'], ['PepeLaugh', 'seventv', 20600, 121, 24], ['HeyGuys', 'twitch', 19800, 304, 22, '30259'],
]
const MEANINGS = {
  LUL: 'Laughing. A Twitch emote anyone can use.',
  Kappa: 'Sarcasm: the message isn’t meant seriously.',
}
export function demoSnapshot(now, pages = []) {
  const takenAt = new Date(Math.floor((now.getTime() - 3 * 3_600_000) / 3_600_000) * 3_600_000).toISOString().replace('.000', '')
  const took = [['maplepComfy', 'twitch', 412], ['OMEGALUL', 'seventv', 690], ['LUL', 'twitch', 128]]
  return {
    schemaVersion: 1, takenAt, windowDays: 7, channels: 812,
    emotes: DEMO_EMOTES.map(([code, provider, uses, channels, previousRank, id, top]) => ({ code, provider, uses, channels, previousRank,
      ...(id ? { imageUrl: TWITCH(id) } : {}),
      ...(MEANINGS[code] ? { meaning: { text: MEANINGS[code], sourceUrl: 'https://example.com/made-up-source' } } : {}),
      ...(top ? { topChannel: { name: top[0], path: `/analytics/${top[1]}`, uses: top[2] } } : {}) })),
    moments: pages.length < 3 ? [] : took.map(([code, provider, uses], index) => {
      const page = pages[[0, 2, 1][index]]
      const offsetSeconds = page.moments[0].offsetSeconds
      return { code, provider, uses, name: page.displayName, path: `/analytics/${page.login}/${page.channelSample.streamId}`, offsetSeconds,
        at: new Date(Date.parse(page.startedAt) + offsetSeconds * 1000).toISOString().replace('.000', '') }
    }),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]
  if (!out) throw new Error('usage: node scripts/fixtures/usual-demo.mjs <folder>')
  const now = new Date()
  mkdirSync(out, { recursive: true })
  const pages = DEMO_CHANNELS.map(channel => demoPage(channel, now))
  writeFileSync(join(out, 'usual-pages.json'), `${JSON.stringify({ schemaVersion: 1, pages }, null, 2)}\n`)
  writeFileSync(join(out, 'emotes.json'), `${JSON.stringify(demoSnapshot(now, pages), null, 2)}\n`)
}
