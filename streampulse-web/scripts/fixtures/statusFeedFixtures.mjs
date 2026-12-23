/**
 * status-feed v1 snapshots for /status, one per scenario, built relative to `now`.
 * Used by tests/Status.test.tsx and by scripts/dev-status-feed-fixture.mjs for a local preview.
 * Made-up times and counts only: no real readings.
 */

const MIN = 60_000
const DAY = 1440 * MIN

export const STATUS_FEED_SCENARIOS = /** @type {const} */ (['healthy', 'unreachable', 'errors', 'chat-behind', 'checks-stopped', 'stale', 'none'])

const iso = ms => new Date(ms).toISOString()
const run = (key, state, from, to, extra = {}) => ({ from: iso(from), to: iso(to), n: Math.round((to - from) / MIN) + 1, key, state, ...extra })
const part = (state, since) => ({ state, since: since == null ? null : iso(since) })
const allParts = (state, since) => ({ site: part(state, since), api: part(state, since), chat: part(state, since), moments: part(state, since), signin: part(state, since) })

/** Minutes a day, by UTC day: everything Working, apart from the marked stretches. */
function days(now, historyDays, marks) {
  const today = Math.floor(now / DAY) * DAY
  const rows = []
  for (let back = historyDays - 1; back >= 0; back -= 1) {
    const start = today - back * DAY
    const minutes = back === 0 ? Math.max(1, Math.floor((now - start) / MIN)) : 1440
    let down = 0
    let unknown = 0
    for (const mark of marks) {
      const from = Math.max(mark.from, start)
      const to = Math.min(mark.to, start + minutes * MIN)
      if (to <= from) continue
      if (mark.kind === 'down') down += Math.round((to - from) / MIN)
      else unknown += Math.round((to - from) / MIN)
    }
    rows.push({ day: iso(start).slice(0, 10), up: Math.max(0, minutes - down - unknown), down, unknown })
  }
  return rows
}

/** The snapshot a scenario serves at `now`, or null for "no snapshot". */
export function statusFeedFixture(scenario, now = Date.now()) {
  if (scenario === 'none') return null
  if (scenario === 'stale') {
    // The probe stopped writing 10.5 minutes ago, while everything was working.
    const feed = statusFeedFixture('healthy', now - 10 * MIN - 30_000)
    return feed
  }
  const t = Math.floor(now / MIN) * MIN
  // History every scenario shares: a 3-minute gap in our checks yesterday, and an older outage.
  const blip = t - 22 * 60 * MIN
  const old = t - 17 * DAY - 3 * 60 * MIN
  const shared = [
    { id: `checks-${iso(blip)}`, parts: ['checks'], state: 'resolved', start: iso(blip), end: iso(blip + 3 * MIN), events: [
      { at: iso(blip + 3 * MIN), kind: 'back', key: 'checks_back' },
      { at: iso(blip), kind: 'no_check', key: 'no_check', n: 3 },
    ] },
    { id: `api-${iso(old)}`, parts: ['api', 'chat', 'moments', 'signin'], state: 'resolved', start: iso(old), end: iso(old + 25 * MIN), events: [
      { at: iso(old + 25 * MIN), kind: 'back', key: 'back' },
      { at: iso(old), kind: 'down', key: 'unreachable' },
    ] },
  ]
  const pastMarks = [{ kind: 'unknown', from: blip, to: blip + 3 * MIN }, { kind: 'down', from: old, to: old + 25 * MIN }]
  const before = (to, extra = {}) => run('all_ok', 'up', blip + 4 * MIN, to, { chatAge: 1, ...extra })
  const pastLog = [run('checks_back', 'up', blip + 3 * MIN, blip + 3 * MIN), run('no_check', 'unknown', blip, blip + 2 * MIN), run('all_ok', 'up', blip - 600 * MIN, blip - MIN, { chatAge: 1 })]
  const base = { v: 1, generatedAt: iso(t), stoppedAt: null }

  if (scenario === 'healthy') {
    return { ...base, overall: 'up', since: null, passingSince: iso(blip + 3 * MIN), cause: null,
      chat: { newestMinute: iso(t - MIN), behindMinutes: 1, reading: true },
      components: allParts('up', blip + 3 * MIN),
      log: [before(t), ...pastLog],
      days: days(t, 60, pastMarks), incidents: shared }
  }
  if (scenario === 'unreachable') {
    const s = t - 47 * MIN
    return { ...base, overall: 'down', since: iso(s), passingSince: null, cause: 'unreachable',
      chat: { newestMinute: iso(s - MIN), behindMinutes: 48, reading: false },
      components: { site: part('up', blip + 3 * MIN), api: part('down', s), chat: part('down', s), moments: part('down', s), signin: part('down', s) },
      log: [run('unreachable', 'down', s + MIN, t), run('marked_down', 'down', s, s, { alerted: true }), run('first_fail', 'first', s - MIN, s - MIN), before(s - 2 * MIN), ...pastLog],
      days: days(t, 60, [...pastMarks, { kind: 'down', from: s, to: t }]),
      incidents: [{ id: `api-${iso(s)}`, parts: ['api', 'chat', 'moments', 'signin'], state: 'ongoing', start: iso(s), end: null, events: [
        { at: iso(s), kind: 'down', key: 'unreachable' },
      ] }, ...shared] }
  }
  if (scenario === 'errors') {
    const s = t - 32 * MIN
    const cs = s + 10 * MIN
    const newest = t - 20 * MIN
    return { ...base, overall: 'down', since: iso(s), passingSince: null, cause: 'api_errors',
      chat: { newestMinute: iso(newest), behindMinutes: 20, reading: true },
      components: { site: part('up', blip + 3 * MIN), api: part('down', s), chat: part('down', cs), moments: part('down', s), signin: part('down', s) },
      log: [
        run('api_errors', 'down', cs + MIN, t, { chatMinute: iso(newest) }),
        run('chat_marked_down', 'down', cs, cs, { chatAge: 10 }),
        run('api_errors', 'down', s + 6 * MIN, cs - MIN),
        run('alert_api_errors', 'down', s + 5 * MIN, s + 5 * MIN, { minutes: 5, alerted: true }),
        run('api_errors', 'down', s + MIN, s + 4 * MIN),
        run('api_errors_marked_down', 'down', s, s),
        run('first_api_error', 'first', s - MIN, s - MIN),
        before(s - 2 * MIN), ...pastLog,
      ],
      days: days(t, 60, [...pastMarks, { kind: 'down', from: s, to: t }]),
      incidents: [{ id: `api-${iso(s)}`, parts: ['api', 'moments', 'signin', 'chat'], state: 'ongoing', start: iso(s), end: null, events: [
        { at: iso(cs), kind: 'update', key: 'chat_down' },
        { at: iso(s), kind: 'down', key: 'api_errors' },
      ] }, ...shared] }
  }
  if (scenario === 'chat-behind') {
    const s = t - 25 * MIN
    const newest = t - 21 * MIN
    return { ...base, overall: 'partial', since: iso(s), passingSince: null, cause: 'chat_behind',
      chat: { newestMinute: iso(newest), behindMinutes: 21, reading: true },
      components: { ...allParts('up', blip + 3 * MIN), chat: part('down', s) },
      log: [
        run('chat_behind', 'down', s + 16 * MIN, t, { chatMinute: iso(newest) }),
        run('alert_chat_behind', 'down', s + 15 * MIN, s + 15 * MIN, { minutes: 15, alerted: true }),
        run('chat_behind', 'down', s + MIN, s + 14 * MIN, { chatMinute: iso(newest) }),
        run('chat_marked_down', 'down', s, s, { chatAge: 10 }),
        run('chat_lag', 'up', s - 5 * MIN, s - MIN, { chatAge: 7 }),
        before(s - 6 * MIN), ...pastLog,
      ],
      days: days(t, 60, [...pastMarks, { kind: 'down', from: s, to: t }]),
      incidents: [{ id: `chat-${iso(s)}`, parts: ['chat'], state: 'ongoing', start: iso(s), end: null, events: [
        { at: iso(s), kind: 'down', key: 'chat_behind' },
      ] }, ...shared] }
  }
  if (scenario === 'checks-stopped') {
    // The probe runs, but its requests can't reach StreamPulse: nothing is known, so every part is Unknown.
    const s = t - 6 * MIN
    return { ...base, overall: 'unknown', since: iso(s), passingSince: null, cause: 'checks_stopped', stoppedAt: iso(s),
      chat: { newestMinute: iso(s - MIN), behindMinutes: null, reading: false },
      components: allParts('unknown', s),
      log: [run('blocked', 'unknown', s, t), before(s - MIN), ...pastLog],
      days: days(t, 60, [...pastMarks, { kind: 'unknown', from: s, to: t }]),
      incidents: [{ id: `checks-${iso(s)}`, parts: ['checks'], state: 'ongoing', start: iso(s), end: null, events: [
        { at: iso(s), kind: 'no_check', key: 'blocked' },
      ] }, ...shared] }
  }
  throw new Error(`unknown status feed scenario: ${scenario}`)
}
