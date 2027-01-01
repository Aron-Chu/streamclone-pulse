/**
 * Finding a channel by a name that isn't typed exactly: spaces, dots, dashes and underscores never matter
 * ("Kai Cenat", "kai.cenat", "caseoh" for caseoh_), and a typo is offered the nearest names.
 */
import reviewedMetadata from '../generated/recap-page-metadata.json'

export function looseName(name: string): string {
  return name.toLowerCase().replace(/[\s._-]+/g, '')
}

export interface NamedChannel { login: string; displayName?: string }

/** The login or the display name, run together, is this text run together. */
export function sameName(channel: NamedChannel, text: string): boolean {
  const key = looseName(text)
  return key !== '' && (looseName(channel.login) === key || looseName(channel.displayName ?? '') === key)
}

export interface RecapChannel { login: string; displayName: string; href: string }

/** The channels with a recap, from the page titles the build already ships. One row each, its stats page before a single stream's. */
export const RECAP_CHANNELS: readonly RecapChannel[] = (() => {
  const byLogin = new Map<string, RecapChannel>()
  for (const [href, { title }] of Object.entries(reviewedMetadata as Record<string, { title: string }>)) {
    const [, login, streamId] = /^\/analytics\/([a-z0-9_]+)(?:\/(\d+))?$/.exec(href) ?? []
    if (!login || (streamId && byLogin.has(login))) continue
    byLogin.set(login, { login, displayName: /^(.+?)(?::| Twitch )/.exec(title)?.[1] ?? login, href })
  }
  return [...byLogin.values()]
})()

/** Edits between two short names, a swapped pair counting as one. */
function edits(a: string, b: string): number {
  let before: number[] = []
  let above = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1]
      row[j] = Math.min(above[j]! + 1, row[j - 1]! + 1, above[j - 1]! + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1)
    }
    before = above
    above = row
  }
  return above[b.length]!
}

/** The one or two channels a mistyped name is nearest to: one letter off, or two in a longer name. The list's own order settles a tie. */
export function nearestChannels<T extends NamedChannel>(channels: readonly T[], text: string, limit = 2): T[] {
  const key = looseName(text)
  if (key.length < 3 || key.length > 30) return []
  const most = key.length < 7 ? 1 : 2
  const seen = new Set<string>()
  return channels
    .map((channel) => {
      const names = [channel.login, channel.displayName ?? ''].map(looseName).filter((name) => name && Math.abs(name.length - key.length) <= most)
      return { channel, off: Math.min(Infinity, ...names.map((name) => edits(name, key))) }
    })
    .filter(({ channel, off }) => off > 0 && off <= most && !seen.has(channel.login) && Boolean(seen.add(channel.login)))
    .sort((a, b) => a.off - b.off)
    .slice(0, limit)
    .map(({ channel }) => channel)
}
