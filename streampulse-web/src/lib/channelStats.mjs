import { mergeRecapMoments, streamEdgesFor } from '@streampulse/pulse-core'

const count = value => Number.isSafeInteger(value) && value >= 0
const time = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value) ? Date.parse(value) : NaN
const validId = value => typeof value === 'string' && /^\d{1,30}$/.test(value)
const sameTime = (a, b) => time(a) === time(b)
const hasEnd = stream => Number.isFinite(time(stream?.endedAt)) &&
  (!stream.lifecycleState || stream.lifecycleState === 'confirmed_ended')

// Only these public aggregates can enter an automatic channel update.
export function measureChannelStream(login, stream, recap, summary, series) {
  const id = stream?.streamId
  if (!validId(id) || !/^[a-z0-9_]{1,25}$/.test(login) || stream?.login !== login ||
      ![undefined, 'twitch'].includes(stream.platform) || ![undefined, 'twitch'].includes(summary?.stream?.platform) ||
      recap?.login !== login || recap.streamId !== id || summary?.channel !== login ||
      summary.stream?.login !== login || summary.stream.streamId !== id || series?.channel !== login ||
      series.streamId !== id || !sameTime(stream.startedAt, summary.stream.startedAt) || !sameTime(stream.startedAt, series.startedAt)) return null
  if (summary.analyticsQuality !== 'full_pulse' || !Array.isArray(series.minutes)) return null
  const minutes = series.minutes.filter(m => m && !m.missing).sort((a, b) => a.offsetSeconds - b.offsetSeconds)
  const measured = minutes.length
  if (!measured || recap.nonMissingRollupMinutes !== measured || summary.metrics?.minutesWithData !== measured ||
      minutes.some((m, i) => !count(m.offsetSeconds) || (i > 0 && m.offsetSeconds - minutes[i - 1].offsetSeconds < 60) ||
        !count(m.chatCount === undefined ? 0 : m.chatCount) || !count(m.totalEmoteCount === undefined ? 0 : m.totalEmoteCount))) return null
  const first = minutes[0].offsetSeconds
  const last = minutes[measured - 1].offsetSeconds
  const messages = minutes.reduce((total, m) => total + (m.chatCount ?? 0), 0)
  const emoteUses = minutes.reduce((total, m) => total + (m.totalEmoteCount ?? 0), 0)
  const peak = minutes.reduce((max, m) => Math.max(max, m.chatCount ?? 0), 0)
  if (!messages || !count(messages) || !count(emoteUses) || messages !== recap.totalMessages || peak !== recap.peakChatPerMin ||
      (stream.chatMessages !== undefined && stream.chatMessages !== messages) || (last + 60 < 3600 && measured < 30)) return null

  const endedAt = stream.endedAt || summary.stream.endedAt
  if (endedAt && (!hasEnd(stream) || !hasEnd(summary.stream) || !sameTime(stream.endedAt, summary.stream.endedAt) ||
      time(endedAt) <= time(stream.startedAt) || time(endedAt) > Date.now() ||
      Math.abs((time(endedAt) - time(stream.startedAt)) / 1000 - last) > 1800)) return null
  if (!Array.isArray(summary.topEmotes) || !Array.isArray(recap.topMoments) ||
      (recap.clipCandidates != null && !Array.isArray(recap.clipCandidates)) ||
      [...recap.topMoments, ...(recap.clipCandidates ?? [])].some(m => !m || !count(m.offsetSeconds))) return null
  const byOffset = new Map(minutes.map(m => [m.offsetSeconds, m]))
  const moments = mergeRecapMoments(recap, undefined, 20, true, streamEdgesFor(last, true)).flatMap(m => {
    const bucket = byOffset.get(m.offsetSeconds)
    if (m.streamEdge || !bucket || !Number.isFinite(m.score) || m.score < 0 || m.score > 100) return []
    const chatCount = bucket.chatCount ?? 0
    const emoteCount = bucket.totalEmoteCount ?? 0
    if ((!chatCount && !emoteCount) || (m.chatCount !== undefined && m.chatCount !== chatCount) ||
        (m.emoteCount !== undefined && m.emoteCount !== emoteCount)) return []
    return [{ offsetSeconds: m.offsetSeconds, score: m.score, chatCount, emoteCount }]
  }).slice(0, 3)
  const topEmotes = summary.topEmotes.slice(0, 5).map(e => ({ code: e?.name, count: e?.count }))
  if (moments.length < 3 || !topEmotes.length || topEmotes.some(e => typeof e.code !== 'string' || !e.code.trim() ||
      e.code.length > 100 || !count(e.count) || !e.count) || topEmotes.reduce((sum, e) => sum + e.count, 0) > emoteUses) return null
  return { login, streamId: id, startedAt: stream.startedAt, endedAt: endedAt ?? null,
    firstOffset: first, lastOffset: last, measured, messages, peak, emoteUses, moments, topEmotes }
}

// A reviewed open window can graduate to its finished broadcast without losing measured coverage.
export function advancesChannelStats(candidate, baseline) {
  if (!candidate?.endedAt || candidate.login !== baseline.login) return false
  if (time(candidate.startedAt) > time(baseline.startedAt)) return candidate.streamId !== baseline.streamId
  return !baseline.endedAt && candidate.streamId === baseline.streamId && sameTime(candidate.startedAt, baseline.startedAt) &&
    candidate.firstOffset <= baseline.firstOffset && candidate.lastOffset >= baseline.lastOffset &&
    candidate.measured >= baseline.measured && candidate.messages >= baseline.messages
}

// A release can carry forward the last published aggregate if the history API is temporarily down.
// The same-origin JSON is data, never markup. Check it again before rendering or re-publishing it.
export function publishedChannelStats(data, baseline) {
  if (!data || !validId(data.streamId) || !Number.isFinite(time(data.startedAt)) || !Number.isFinite(time(data.endedAt)) ||
      time(data.endedAt) > Date.now() || time(data.endedAt) <= time(data.startedAt) ||
      !['firstOffset', 'lastOffset', 'measured', 'messages', 'peak', 'emoteUses'].every(k => count(data[k])) ||
      !data.measured || !data.messages || !data.peak || data.peak > data.messages || data.messages > data.measured * data.peak ||
      data.measured > Math.floor((data.lastOffset - data.firstOffset) / 60) + 1 ||
      (data.lastOffset + 60 < 3600 && data.measured < 30) ||
      Math.abs((time(data.endedAt) - time(data.startedAt)) / 1000 - data.lastOffset) > 1800 ||
      !Array.isArray(data.moments) || data.moments.length !== 3 ||
      !data.moments.every(m => m && count(m.offsetSeconds) && m.offsetSeconds >= data.firstOffset && m.offsetSeconds <= data.lastOffset &&
        Number.isFinite(m.score) && m.score >= 0 && m.score <= 100 && count(m.chatCount) && count(m.emoteCount)) ||
      new Set(data.moments.map(m => m.offsetSeconds)).size !== 3 ||
      !Array.isArray(data.topEmotes) || data.topEmotes.length < 1 || data.topEmotes.length > 5 ||
      !data.topEmotes.every(e => e && typeof e.code === 'string' && e.code.trim() && e.code.length <= 100 && count(e.count) && e.count > 0) ||
      data.topEmotes.reduce((sum, e) => sum + e.count, 0) > data.emoteUses || !advancesChannelStats(data, baseline)) return null
  const { login, streamId, startedAt, endedAt, firstOffset, lastOffset, measured, messages, peak, emoteUses } = data
  return { login, streamId, startedAt, endedAt, firstOffset, lastOffset, measured, messages, peak, emoteUses,
    moments: data.moments.map(({ offsetSeconds, score, chatCount, emoteCount }) => ({ offsetSeconds, score, chatCount, emoteCount })),
    topEmotes: data.topEmotes.map(({ code, count }) => ({ code, count })) }
}

export async function latestChannelStats(baseline, read, signal) {
  const history = await read(`/channels/${baseline.login}/streams?limit=20`)
  if (history?.channel !== baseline.login || !Array.isArray(history.items)) return null
  const candidates = history.items.filter(s => s?.login === baseline.login && validId(s.streamId) && hasEnd(s) &&
    time(s.endedAt) <= Date.now() && time(s.endedAt) > time(s.startedAt) &&
    (time(s.startedAt) > time(baseline.startedAt) || (!baseline.endedAt && s.streamId === baseline.streamId && sameTime(s.startedAt, baseline.startedAt))))
    .sort((a, b) => time(b.startedAt) - time(a.startedAt))
  for (const stream of candidates) {
    signal?.throwIfAborted()
    // An unavailable source is retried on the next refresh. Never replace known data with a failed read.
    let parts
    try {
      parts = await Promise.all(['recap', 'summary', 'minutes'].map(part => read(`/streams/${stream.streamId}/${part}`)))
    } catch (error) {
      if (!signal?.aborted && [404, 410].includes(error?.status)) continue
      throw error
    }
    const result = measureChannelStream(baseline.login, stream, ...parts)
    if (advancesChannelStats(result, baseline)) return result
  }
  return null
}
