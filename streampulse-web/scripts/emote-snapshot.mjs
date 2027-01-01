/**
 * The dated seven-day emote ranking on /analytics/emotes. content/emote-snapshot.json holds the last one saved;
 * a build shows it only while it is fresh and long enough to be worth a page (emoteSnapshotShown), and the app
 * reads the same copy from src/generated/emote-snapshot.json. No network and no chat text.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SNAPSHOT_MIN_EMOTES = 20
export const SNAPSHOT_MAX_EMOTES = 25
export const SNAPSHOT_MAX_AGE_HOURS = 48
/** Names a made-up snapshot for a local demo (never set for a deploy). */
export const LOCAL_SNAPSHOT_ENV = 'EMOTE_SNAPSHOT_LOCAL'
const PROVIDERS = new Set(['twitch', 'seventv', 'ffz', 'bttv'])
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const IMAGE = /^https:\/\/(?:static-cdn\.jtvnw\.net\/emoticons\/|cdn\.7tv\.app\/emote\/|cdn\.betterttv\.net\/emote\/|cdn\.frankerfacez\.com\/)/
const CHANNEL_PATH = /^\/analytics\/[a-z0-9_]{1,25}$/
const MOMENT_PATH = /^\/analytics\/[a-z0-9_]{1,25}\/\d{1,30}$/

function fail(message) { throw new Error(`Emote snapshot: ${message}`) }
function keys(value, label, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`)
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${label}: unsupported field ${key}`)
}
function whole(value, label, minimum = 0) { if (!Number.isSafeInteger(value) || value < minimum) fail(`${label} must be a whole number of at least ${minimum}`) }
function words(value, label, maximum) { if (typeof value !== 'string' || !value.trim() || value.length > maximum) fail(`${label} must be text of at most ${maximum} characters`) }
function when(value, label) { if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value))) fail(`${label} must be a UTC timestamp`) }

export function validateEmoteSnapshot(input) {
  keys(input, 'snapshot', ['schemaVersion', 'takenAt', 'windowDays', 'channels', 'emotes', 'moments'])
  if (input.schemaVersion !== 1) fail('expected schemaVersion 1')
  when(input.takenAt, 'takenAt')
  if (input.windowDays !== 7) fail('windowDays must be 7: the page says "the last 7 days"')
  whole(input.channels, 'channels', 1)
  if (!Array.isArray(input.emotes) || input.emotes.length < 1 || input.emotes.length > SNAPSHOT_MAX_EMOTES) fail(`needs 1-${SNAPSHOT_MAX_EMOTES} emotes`)
  const seen = new Set()
  let above = Infinity
  input.emotes.forEach((emote, index) => {
    const label = `emotes[${index}]`
    keys(emote, label, ['code', 'provider', 'uses', 'channels', 'previousRank', 'imageUrl', 'meaning', 'topChannel'])
    words(emote.code, `${label}.code`, 100)
    if (!PROVIDERS.has(emote.provider)) fail(`${label}: unsupported provider`)
    const key = `${emote.provider}:${emote.code}`
    if (seen.has(key)) fail(`${label}: ${emote.code} is listed twice`)
    seen.add(key)
    whole(emote.uses, `${label}.uses`, 1)
    if (emote.uses > above) fail(`${label}: emotes must run from most to least used`)
    above = emote.uses
    whole(emote.channels, `${label}.channels`, 1)
    if (emote.channels > input.channels || emote.channels > emote.uses) fail(`${label}: more channels than were counted`)
    if (emote.previousRank !== null) whole(emote.previousRank, `${label}.previousRank`, 1)
    if (emote.imageUrl !== undefined && (typeof emote.imageUrl !== 'string' || !IMAGE.test(emote.imageUrl))) fail(`${label}: imageUrl must be the provider's own picture`)
    if (emote.meaning !== undefined) {
      keys(emote.meaning, `${label}.meaning`, ['text', 'sourceUrl'])
      words(emote.meaning.text, `${label}.meaning.text`, 140)
      if (typeof emote.meaning.sourceUrl !== 'string' || !emote.meaning.sourceUrl.startsWith('https://')) fail(`${label}: a meaning needs its source`)
    }
    if (emote.topChannel !== undefined) {
      keys(emote.topChannel, `${label}.topChannel`, ['name', 'path', 'uses'])
      words(emote.topChannel.name, `${label}.topChannel.name`, 60)
      if (!CHANNEL_PATH.test(emote.topChannel.path)) fail(`${label}: invalid topChannel.path`)
      whole(emote.topChannel.uses, `${label}.topChannel.uses`, 1)
      if (emote.topChannel.uses > emote.uses) fail(`${label}: one channel used it more than all of them`)
    }
  })
  if (!Array.isArray(input.moments) || input.moments.length > 3) fail('moments must be a list of at most 3')
  for (const moment of input.moments) {
    keys(moment, 'moment', ['code', 'provider', 'name', 'path', 'at', 'offsetSeconds', 'uses'])
    if (!seen.has(`${moment.provider}:${moment.code}`)) fail(`moment: ${moment.code} is not in the ranking`)
    words(moment.name, 'moment.name', 60)
    if (!MOMENT_PATH.test(moment.path)) fail('moment: invalid path')
    when(moment.at, 'moment.at')
    whole(moment.offsetSeconds, 'moment.offsetSeconds')
    whole(moment.uses, 'moment.uses', 1)
    const age = Date.parse(input.takenAt) - Date.parse(moment.at)
    if (age < 0 || age > input.windowDays * 86_400_000) fail('moment: outside the counted days')
  }
  return input
}

/** Fresh, and long enough to be a ranking: only then is the table drawn, and only then may the page be listed. */
export function emoteSnapshotShown(snapshot, { now }) {
  if (!snapshot || snapshot.emotes.length < SNAPSHOT_MIN_EMOTES) return false
  const age = now.getTime() - Date.parse(snapshot.takenAt)
  return age >= 0 && age <= SNAPSHOT_MAX_AGE_HOURS * 3_600_000
}

const generatedFile = root => join(root, 'src', 'generated', 'emote-snapshot.json')

/** Writes the copy the app and the prerender read: the snapshot, or null when there is none to show. */
export function prepareEmoteSnapshot(root, { now = new Date(), local = process.env[LOCAL_SNAPSHOT_ENV] } = {}) {
  const source = local || join(root, 'content', 'emote-snapshot.json')
  const snapshot = existsSync(source) ? validateEmoteSnapshot(JSON.parse(readFileSync(source, 'utf8'))) : null
  const shown = emoteSnapshotShown(snapshot, { now }) ? { ...snapshot, ...(local ? { localOnly: true } : {}) } : null
  writeFileSync(generatedFile(root), `${JSON.stringify(shown, null, 2)}\n`)
  return shown
}
export function readEmoteSnapshot(root) { return JSON.parse(readFileSync(generatedFile(root), 'utf8')) }

/** Why a production deploy must not run: made-up numbers are set, or already in the generated copy. */
export function localSnapshotBlockers(root, env = process.env) {
  return [
    ...(env[LOCAL_SNAPSHOT_ENV] ? [`${LOCAL_SNAPSHOT_ENV} is set; made-up emote numbers are for local demos only`] : []),
    ...(existsSync(generatedFile(root)) && readEmoteSnapshot(root)?.localOnly ? ['src/generated/emote-snapshot.json holds made-up numbers'] : []),
  ]
}

const PROVIDER_NAMES = { twitch: 'Twitch', seventv: '7TV', ffz: 'FFZ', bttv: 'BTTV' }
/** WebPage, its breadcrumb, and the ranking exactly as the table lists it. */
export function emotesStructuredData({ title, description, url }, snapshot) {
  const origin = new URL(url).origin
  return {
    '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url,
    ...(snapshot ? { dateModified: snapshot.takenAt } : {}),
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Analytics', item: `${origin}/analytics` },
      { '@type': 'ListItem', position: 3, name: 'Most used Twitch emotes', item: url },
    ] },
    ...(snapshot ? { mainEntity: { '@type': 'ItemList', name: 'Most used Twitch emotes, last 7 days', numberOfItems: snapshot.emotes.length,
      itemListElement: snapshot.emotes.map((emote, index) => ({ '@type': 'ListItem', position: index + 1, name: `${emote.code} (${PROVIDER_NAMES[emote.provider]})` })) } } : {}),
  }
}
