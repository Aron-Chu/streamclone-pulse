import { latestChannelStats, publishedChannelStats } from '../src/lib/channelStats.mjs'

const apiOrigin = 'https://api.streampulse.stream/v1/portal/analytics'
const siteOrigin = 'https://streampulse.stream'

export async function releaseChannelStats(baseline, request = fetch, warn = console.warn) {
  let previous = null
  // One deadline per channel keeps slow or temporarily unavailable sources from holding up the site build.
  const signal = AbortSignal.timeout(25_000)
  try {
    const prior = await request(`${siteOrigin}/_channel-stats/${baseline.login}.json`, { signal })
    if (prior.ok && prior.headers.get('content-type')?.includes('application/json')) {
      previous = publishedChannelStats(await prior.json(), baseline)
    }
  } catch { warn(`Channel stats: could not read the previous release for ${baseline.login}.`) }
  try {
    const updated = await latestChannelStats(previous ?? baseline, async path => {
      const response = await request(apiOrigin + path, { signal })
      if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
      return response.json()
    }, signal)
    return updated ?? previous
  } catch {
    warn(`Channel stats: using the available saved sample for ${baseline.login}.`)
    return previous
  }
}
