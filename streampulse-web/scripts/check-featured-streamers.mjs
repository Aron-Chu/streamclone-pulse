#!/usr/bin/env node
/**
 * Names on "Twitch chat stats by streamer" that would open "hasn't recorded … yet".
 * Asks the hosted API whether each listed channel has a recorded stream.
 *
 * Run by hand when the list changes and before a site release:
 *   npm run check:featured-streamers
 * It needs the network, so it is not part of the build or CI.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { HOSTED_API_ORIGIN } from '../../scripts/lib/hosted-api-origin.mjs'

const LIST = resolve(dirname(fileURLToPath(import.meta.url)), '../src/ui/components/StreamerChatStats.tsx')

/** The logins in the component's own list, so there is no second copy to forget. */
export function featuredLogins(source = readFileSync(LIST, 'utf8')) {
  const list = source.match(/const STREAMERS[^=]*= \[([\s\S]*?)\n\]/)?.[1] ?? ''
  return [...list.matchAll(/login: ['"]([a-z0-9_]+)['"]/g)].map((m) => m[1])
}

/** `empty` has no recording; `unknown` could not be checked, which is not the same thing. */
export async function checkFeatured(logins, fetchImpl = fetch) {
  const empty = []
  const unknown = []
  for (const login of logins) {
    try {
      const res = await fetchImpl(`${HOSTED_API_ORIGIN}/v1/portal/analytics/channels/${login}/streams?limit=1`, { signal: AbortSignal.timeout(20_000) })
      const items = res.ok ? (await res.json()).items : null
      if (!Array.isArray(items)) unknown.push(login)
      else if (items.length === 0) empty.push(login)
    } catch {
      unknown.push(login)
    }
  }
  return { empty, unknown }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const logins = featuredLogins()
  const { empty, unknown } = await checkFeatured(logins)
  if (empty.length) console.error(`No recording: ${empty.join(', ')}. Remove the name or start recording the channel.`)
  if (unknown.length) console.error(`Could not check: ${unknown.join(', ')}. Try again.`)
  if (!logins.length || empty.length || unknown.length) process.exitCode = 1
  else console.log(`All ${logins.length} listed channels have a recorded stream.`)
}
