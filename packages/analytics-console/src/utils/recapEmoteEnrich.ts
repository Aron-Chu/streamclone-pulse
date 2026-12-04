import type { AnalyticsMinuteRollup, AnalyticsTopEmote, PulseRecapEmote, PulseRecapMoment } from '../apiTypes.ts'
import type { ReplayHeatmapPoint } from '../types/heatmap.ts'
import { heatmapEmoteToRollupHit, normalizeMinuteBucket, topEmotesFromRollup } from '@streampulse/pulse-core'
import { parseEmoteKey } from '../emoteUtils.ts'
import { getEmoteImageUrl } from './consoleFormat.ts'
import { isBackendEmoteProxyUrl } from './emoteImageUrl.ts'
import { findNearestRollupByOffset } from './momentSelection.ts'

function recapEmoteLookupKey(code: string, provider?: string): string {
  const name = code.trim().toLowerCase()
  const prov = (provider ?? 'seventv').trim().toLowerCase()
  return `${prov}:${name}`
}

function catalogEntryForRecap(
  emote: PulseRecapEmote,
  catalog: AnalyticsTopEmote[],
): AnalyticsTopEmote | undefined {
  const keys = new Set<string>()
  keys.add(recapEmoteLookupKey(emote.code, emote.provider))
  keys.add(emote.code.trim().toLowerCase())
  for (const entry of catalog) {
    const name = entry.name.trim().toLowerCase()
    if (!name) continue
    const provider = (entry.provider ?? parseEmoteKey(entry.key).provider).toLowerCase()
    if (keys.has(recapEmoteLookupKey(entry.name, provider)) || keys.has(name)) {
      return entry
    }
  }
  return undefined
}

function hasResolvableEmoteUrl(emote: Pick<PulseRecapEmote, 'provider' | 'id' | 'imageUrl'>): boolean {
  const resolved = getEmoteImageUrl({
    provider: emote.provider,
    id: emote.id,
    imageUrl: emote.imageUrl,
  })
  return Boolean(resolved && !isBackendEmoteProxyUrl(resolved))
}

export function enrichRecapEmoteFromCatalog(
  emote: PulseRecapEmote,
  catalog: AnalyticsTopEmote[] | undefined,
): PulseRecapEmote {
  if (!catalog?.length || hasResolvableEmoteUrl(emote)) {
    return emote
  }
  const match = catalogEntryForRecap(emote, catalog)
  if (!match) return emote
  const parsed = parseEmoteKey(match.key)
  const id = match.id?.trim() || parsed.id || emote.id?.trim() || undefined
  const imageUrl = match.imageUrl?.trim() || emote.imageUrl?.trim() || undefined
  const provider = emote.provider ?? match.provider ?? parsed.provider
  if (!id && !imageUrl) return emote
  return {
    ...emote,
    id,
    imageUrl,
    provider: provider === 'unknown' ? emote.provider : provider,
  }
}

export function enrichRecapEmotesFromCatalog(
  emotes: PulseRecapEmote[],
  catalog: AnalyticsTopEmote[] | undefined,
): PulseRecapEmote[] {
  if (!emotes.length) return emotes
  return emotes.map((emote) => enrichRecapEmoteFromCatalog(emote, catalog))
}

function rollupHitsToRecapEmotes(
  hits: ReturnType<typeof topEmotesFromRollup>,
  catalog?: AnalyticsTopEmote[],
): PulseRecapEmote[] {
  return hits.map((hit) => {
    const parsed = parseEmoteKey(hit.key)
    const emote: PulseRecapEmote = {
      code: hit.name,
      count: hit.count,
      provider: hit.provider,
      id: parsed.id || undefined,
      imageUrl: hit.image_url,
    }
    return enrichRecapEmoteFromCatalog(emote, catalog)
  })
}

export function resolveMomentEmotesForOffset(args: {
  moment: PulseRecapMoment
  rollups?: AnalyticsMinuteRollup[]
  streamStartedAt?: string
  heatmapPoints?: ReplayHeatmapPoint[]
  topEmotesCatalog?: AnalyticsTopEmote[]
  limit?: number
}): PulseRecapEmote[] {
  const {
    moment,
    rollups,
    streamStartedAt,
    heatmapPoints,
    topEmotesCatalog,
    limit = 3,
  } = args

  if (moment.topEmotes?.length) {
    return enrichRecapEmotesFromCatalog(moment.topEmotes, topEmotesCatalog).slice(0, limit)
  }

  const rollup =
    rollups?.length && streamStartedAt
      ? findNearestRollupByOffset(rollups, streamStartedAt, moment.offsetSeconds)
      : null

  if (rollup) {
    const fromRollup = topEmotesFromRollup(rollup, limit, topEmotesCatalog)
    if (fromRollup.length > 0) {
      return rollupHitsToRecapEmotes(fromRollup, topEmotesCatalog)
    }
  }

  if (heatmapPoints?.length && rollup) {
    const bucket = normalizeMinuteBucket(rollup.minuteTs)
    const point = heatmapPoints.find(
      (entry) =>
        entry.minuteTs === rollup.minuteTs
        || normalizeMinuteBucket(entry.minuteTs) === bucket,
    )
    if (point?.topEmotes?.length) {
      return point.topEmotes.slice(0, limit).map((emote) => {
        const hit = heatmapEmoteToRollupHit(emote, topEmotesCatalog)
        if (!hit) {
          return enrichRecapEmoteFromCatalog(
            {
              code: emote.name,
              count: emote.count,
              provider: emote.provider,
              id: emote.id,
              imageUrl: emote.imageUrl,
            },
            topEmotesCatalog,
          )
        }
        return rollupHitsToRecapEmotes([hit], topEmotesCatalog)[0]
      })
    }
  }

  return []
}
