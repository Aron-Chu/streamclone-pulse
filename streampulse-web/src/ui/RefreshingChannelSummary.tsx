import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../lib/apiClient'
import { advancesChannelStats, latestChannelStats, publishedChannelStats, type ChannelStatsBaseline, type FinishedChannelStats } from '../lib/channelStats.mjs'
import { FinishedChannelSummary } from './FinishedChannelSummary'

export interface ReviewedChannel {
  heading: string
  baseline: ChannelStatsBaseline
  html: string
}

function embeddedStats(baseline: ChannelStatsBaseline) {
  const text = document.getElementById('published-channel-stats')?.textContent
  if (!text) return null
  try { return publishedChannelStats(JSON.parse(text), baseline) } catch { return null }
}

export function RefreshingChannelSummary({ channel, fallbackHtml }: { channel: ReviewedChannel; fallbackHtml: string }) {
  const { baseline, heading } = channel
  const key = ['channel-stats', baseline.login, baseline.startedAt, baseline.lastOffset]
  const release = useQuery({
    queryKey: [...key, 'release'],
    initialData: () => embeddedStats(baseline) ?? undefined,
    staleTime: Infinity, retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/_channel-stats/${baseline.login}.json`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]), credentials: 'omit',
      })
      return response.ok ? publishedChannelStats(await response.json(), baseline) : null
    },
  })
  const current = useQuery({
    queryKey: [...key, 'finished'],
    enabled: release.isFetched || !!release.data,
    refetchInterval: 5 * 60_000, staleTime: 60_000, retry: false,
    queryFn: async ({ signal, client, queryKey }): Promise<FinishedChannelStats | null> => {
      const previous = client.getQueryData<FinishedChannelStats | null>(queryKey)
      const saved = release.data ?? baseline
      const best = previous && advancesChannelStats(previous, saved) ? previous : release.data ?? null
      const result = await latestChannelStats(best ?? baseline, async path =>
        (await apiClient(`/v1/portal/analytics${path}`, { signal })).data, signal)
      return result ?? best
    },
  })
  const best = current.data && advancesChannelStats(current.data, release.data ?? baseline) ? current.data : release.data
  return best ? <FinishedChannelSummary heading={heading} stats={best} /> : <div dangerouslySetInnerHTML={{ __html: fallbackHtml }} />
}
