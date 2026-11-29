/** Print aggregate evidence for a channel review. Never changes the publication manifest. */
import { measureChannelStream } from '../src/lib/channelStats.mjs'

const login = process.argv[2]?.trim().toLowerCase()
if (!login || !/^[a-z0-9_]{1,25}$/.test(login)) throw new Error('Usage: node scripts/inspect-channel-stats.mjs <twitch-login>')
const api = 'https://api.streampulse.stream/v1/portal/analytics'
async function read(path) {
  const response = await fetch(api + path, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`)
  return response.json()
}
const sourcePath = `/channels/${login}/live`
const channel = await read(sourcePath)
const id = channel.stream?.streamId
if (channel.channel !== login || !/^\d{1,30}$/.test(id ?? '')) throw new Error('No matching broadcast to review.')
const parts = await Promise.all(['recap', 'summary', 'minutes'].map(part => read(`/streams/${id}/${part}`)))
const sample = measureChannelStream(login, channel.stream, ...parts)
if (!sample) throw new Error('The public sources do not qualify for a channel sample.')
console.log(JSON.stringify({ ...sample, displayName: channel.stream.displayName, sourceUrl: api + sourcePath,
  coverage: channel.availability?.coverageMessage }, null, 2))
