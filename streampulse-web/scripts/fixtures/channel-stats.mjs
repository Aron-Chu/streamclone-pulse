/** Synthetic portal aggregates for refresh and release tests. */
export function channelBroadcast(login, streamId, startedAt) {
  const stream = { login, streamId, startedAt, endedAt: new Date(Date.parse(startedAt) + 3600_000).toISOString(), lifecycleState: 'confirmed_ended', chatMessages: 120 }
  const minutes = Array.from({ length: 60 }, (_, i) => ({ offsetSeconds: i * 60, chatCount: 2, totalEmoteCount: 1 }))
  return { stream, minutes: { channel: login, streamId, startedAt, minutes },
    recap: { login, streamId, totalMessages: 120, peakChatPerMin: 2, nonMissingRollupMinutes: 60,
      topMoments: [15, 27, 41].map((m, i) => ({ offsetSeconds: m * 60, score: 80 - i, chatCount: 2, emoteCount: 1 })) },
    summary: { channel: login, stream: { ...stream }, analyticsQuality: 'full_pulse', metrics: { minutesWithData: 60 },
      topEmotes: [{ name: 'FixtureEmote', count: 55 }] },
  }
}
export function channelSource(login, broadcasts) {
  return async path => {
    if (path === `/channels/${login}/streams?limit=20`) return { channel: login, items: broadcasts.map(s => s.stream) }
    const [, , id, part] = path.split('/')
    return broadcasts.find(s => s.stream.streamId === id)?.[part] ?? null
  }
}
