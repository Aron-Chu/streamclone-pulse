import { afterEach, describe, expect, it, vi } from 'vitest'
import { accountRequest } from '../src/lib/accountApi'
import { listHistory, listSaves } from '../src/lib/accountMoments'
import { normalizeNewsroomEnvelope } from '../src/lib/newsroom'
import { normalizePublicHub } from '../src/lib/publicHub'
import responses from './fixtures/go_client_responses_v1.json'

/*
 * The server and the site name eight fields differently. These run what the Go
 * routes really wrote through the site's own readers, so a rename on either
 * side fails here instead of emptying a page.
 */
vi.mock('../src/lib/accountApi', async importOriginal => ({ ...await importOriginal<typeof import('../src/lib/accountApi')>(), accountRequest: vi.fn() }))
afterEach(() => { vi.mocked(accountRequest).mockReset() })

type Json = Record<string, any>
const copy = (value: unknown): Json => JSON.parse(JSON.stringify(value))
const reply = (value: unknown) => vi.mocked(accountRequest).mockResolvedValue(value as Json)
const DAY = 86_400_000

describe('watched history as the server sends it', () => {
  it.each([[7, responses.historyOn7], [30, responses.historyOn30], [90, responses.historyOn90]] as const)('reads the switch, %s-day retention and every date', async (days, sent) => {
    reply(sent)
    const page = await listHistory()
    expect(page).toMatchObject({ syncEnabled: true, retentionDays: days })
    expect(page.entries.map(e => [e.key, e.title])).toEqual([['fixture_one:4100:90', 'Opening'], ['fixture_two:2100000001:0', '']])
    page.entries.forEach((entry, i) => {
      expect(entry.at).toBe(Date.parse(sent.entries[i]!.jumpedAt))
      expect(entry.expiresAt! - entry.at).toBe(days * DAY)
      expect(entry).not.toHaveProperty('jumpedAt')
    })
  })

  it.each([['never turned on', responses.historyNeverOn, 30], ['turned off', responses.historyTurnedOff, 90]] as const)('keeps an explicit off: %s', async (_name, sent, days) => {
    reply(sent)
    expect(await listHistory()).toEqual({ syncEnabled: false, retentionDays: days, entries: [] })
  })

  const badSettings: Array<[string, Json]> = [
    ['no switch', { retentionDays: 30 }], ['a switch as text', { syncEnabled: 'false', retentionDays: 30 }], ['a null switch', { syncEnabled: null, retentionDays: 30 }],
    ['no retention', { syncEnabled: true }], ['retention as text', { syncEnabled: true, retentionDays: '30' }],
    ...[0, 6, 8, 14, 31, 89, 91, -7, 30.5].map((days): [string, Json] => [`${days} days`, { syncEnabled: true, retentionDays: days }]),
  ]
  it.each(badSettings)('refuses settings with %s', async (_name, settings) => {
    reply({ ...responses.historyOn30, settings })
    await expect(listHistory()).rejects.toMatchObject({ status: 503 })
  })

  it.each([['missing', undefined], ['empty', ''], ['null', null], ['not a date', 'yesterday']])('drops only the watch whose date is %s', async (_name, jumpedAt) => {
    const sent = copy(responses.historyOn30)
    sent.entries[0].jumpedAt = jumpedAt
    reply(sent)
    expect((await listHistory()).entries.map(e => e.key)).toEqual(['fixture_two:2100000001:0'])
  })

  it('does not take a date from the name the site uses', async () => {
    const sent = copy(responses.historyOn30)
    sent.entries[0].at = 1
    delete sent.entries[1].jumpedAt
    sent.entries[1].at = 1
    reply(sent)
    expect((await listHistory()).entries.map(e => e.at)).toEqual([Date.parse(responses.historyOn30.entries[0]!.jumpedAt)])
  })
})

describe('saved moments as the server sends them', () => {
  it('reads the id, label and saved date of every row', async () => {
    reply(responses.saves)
    expect((await listSaves()).saves).toEqual([
      { key: 'fix-1', login: 'fixture_one', streamId: '4100', vodId: '2100000001', offsetSeconds: 754, title: 'Chat erupts', notes: 'the clutch', at: Date.parse(responses.saves.saves[0]!.createdAt) },
      { key: 'fix-2', login: 'fixture_two', streamId: '4200', offsetSeconds: 0, title: 'Start', at: Date.parse(responses.saves.saves[1]!.createdAt) },
    ])
  })

  it.each([['id', undefined], ['id', ''], ['id', 7], ['label', undefined], ['label', null], ['createdAt', undefined], ['createdAt', 'soon']])('drops only the row with %s = %s', async (field, value) => {
    const sent = copy(responses.saves)
    sent.saves[0][field] = value
    reply(sent)
    expect((await listSaves()).saves.map(s => s.key)).toEqual(['fix-2'])
  })

  it('keeps the server field when a row also carries the site name', async () => {
    const sent = copy(responses.saves)
    Object.assign(sent.saves[0], { key: 'other', title: 'other', at: 1 })
    reply(sent)
    expect((await listSaves()).saves[0]).toMatchObject({ key: 'fix-1', title: 'Chat erupts', at: Date.parse(responses.saves.saves[0]!.createdAt) })
  })
})

const hub = (value: unknown) => normalizePublicHub(value as Parameters<typeof normalizePublicHub>[0]).livePulseMoments
const withHubEvidence = (row: 0 | 1, change: (evidence: Json) => void) => {
  const sent = copy(responses.hub)
  change(sent.livePulseMoments[row].comparison.evidence)
  return hub(sent)
}
describe('Hub comparisons as the server sends them', () => {
  it('reads a measured and an unmeasured chat, keeping the explicit false', () => {
    const rows = hub(responses.hub)
    expect(rows.map(row => row.login)).toEqual(['fixture_one', 'fixture_two'])
    expect(rows.map(row => row.comparison?.evidence.chatAvailable)).toEqual([true, false])
    expect(rows[0]!.comparison?.chat).toMatchObject({ state: 'ready', currentPerMin: 400, baselinePerMin: 40, multiplier: 10 })
    expect(rows[1]!.comparison?.chat).toMatchObject({ state: 'unavailable', reason: 'rollup_unavailable' })
    expect(rows[0]!.comparison?.eventAt).toBe(responses.hub.livePulseMoments[0]!.comparison.eventAt)
  })

  it('lets the newer name win when both are sent, false included', () => {
    expect(withHubEvidence(1, e => { e.chatAvailable = false; e.ircBound = true })[1]!.comparison?.evidence.chatAvailable).toBe(false)
    expect(withHubEvidence(0, e => { e.chatAvailable = true; e.ircBound = false })[0]!.comparison?.evidence.chatAvailable).toBe(true)
  })

  it('makes no comparison from a rate whose chat is said to be unavailable', () => {
    expect(withHubEvidence(0, e => { e.chatAvailable = false })[0]!.comparison ?? null).toBeNull()
    expect(withHubEvidence(0, e => { e.ircBound = false })[0]!.comparison ?? null).toBeNull()
  })

  it.each([['missing', undefined], ['null', null], ['text', 'true'], ['a number', 1]])('keeps the moment but makes no comparison when the value is %s', (_name, value) => {
    const rows = withHubEvidence(0, e => { e.ircBound = value })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ login: 'fixture_one', chatPerMin: 400 })
    expect(rows[0]!.comparison ?? null).toBeNull()
    expect(rows[1]!.comparison?.evidence.chatAvailable).toBe(false)
  })

  it('does not fall back to the older name when the newer one is malformed', () => {
    expect(withHubEvidence(0, e => { e.chatAvailable = null })[0]!.comparison ?? null).toBeNull()
  })
})

const story = (value: unknown) => normalizeNewsroomEnvelope(value)?.stories[0]
describe('Newsroom evidence as the server sends it', () => {
  it.each([['measured', responses.newsroomChat, true], ['unmeasured', responses.newsroomNoChat, false]] as const)('keeps the %s story', (_name, sent, available) => {
    const update = story(sent)?.leadUpdate
    expect(update?.evidence.chatAvailable).toBe(available)
    expect(update?.comparison.evidence.chatAvailable).toBe(available)
    expect(update?.occurredAt).toBe(sent.stories[0]!.leadUpdate.occurredAt)
  })

  const change = (sent: unknown, edit: (evidence: Json, comparison: Json) => void) => {
    const next = copy(sent)
    edit(next.stories[0].leadUpdate.evidence, next.stories[0].leadUpdate.comparison.evidence)
    return next
  }
  it('lets the newer name win in both copies', () => {
    const update = story(change(responses.newsroomNoChat, (e, c) => { e.chatAvailable = c.chatAvailable = false; e.ircBound = c.ircBound = true }))?.leadUpdate
    expect(update?.evidence.chatAvailable).toBe(false)
  })

  it.each([
    ['the two copies disagree', (e: Json) => { e.ircBound = false }],
    ['it is missing', (e: Json, c: Json) => { delete e.ircBound; delete c.ircBound }],
    ['it is text', (e: Json, c: Json) => { e.ircBound = c.ircBound = 'true' }],
    ['the newer name is null', (e: Json, c: Json) => { e.chatAvailable = c.chatAvailable = null }],
  ])('drops the story when %s', (_name, edit) => {
    expect(story(change(responses.newsroomChat, edit))).toBeUndefined()
  })
})
