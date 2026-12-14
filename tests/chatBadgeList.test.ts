// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { CHAT_BADGE_BACKOFF_MS, CHAT_BADGE_NOT_FOUND_MS, CHAT_BADGE_OWN_TTL_MS, CHAT_BADGE_REFRESH_MS, ChatBadgeList, expectedChatBadgeETag, type StoredChatBadgeList } from '../src/background/chatBadgeList.ts'
import { CHAT_BADGE_LIST_PATH, tenureCode, verifyChatBadgeList, waveCode, type ChatBadgeKey } from '../src/shared/chatBadges.ts'
import { makeDoc, publicKeyFor, signList, syntheticEntries, TEST_KID, type Entry } from './helpers/chatBadgeSigner.ts'
import { ChatBadgeOptIn } from '../src/background/chatBadgeOptIn.ts'
const fixtures = resolve(__dirname, 'fixtures/chat-badges')
const KEYS: ChatBadgeKey[] = [{ kid: TEST_KID, key: publicKeyFor() }]
const NOW_S = 1_800_000_000
const subtle = globalThis.crypto.subtle

const verify = (body: string | Uint8Array, overrides: Partial<Parameters<typeof verifyChatBadgeList>[1]> = {}) => verifyChatBadgeList(body, {
  keys: KEYS, environments: ['live', 'sandbox'], minSeq: () => 0, nowS: NOW_S, subtle, ...overrides,
})

const ENTRIES: Entry[] = [['12345678', 'somelogin', 3, 2, 0], ['98765432', 'other_user', 0, 0, 0]]
const list = (entries: Entry[] = ENTRIES, doc: Parameters<typeof makeDoc>[1] = {}) => signList(makeDoc(entries, { iat: NOW_S - 60, ...doc }))
/** The ETag the backend's badgeDocETag gives this exact body. */
function honestETag(body: string): string {
  const doc = JSON.parse(body.slice(body.indexOf('\n') + 1)) as { env: string; seq: number }
  return `"spb1-${doc.env}-${doc.seq}-${createHash('sha256').update(body).digest('hex').slice(0, 16)}"`
}

describe('Seen in chat list format v1', () => {
  it('verifies the cross-repo golden vector byte for byte (the backend signs the same bytes)', async () => {
    // Copied verbatim from streampulse-backend internal/billing/testdata/chat-badges/:
    // the Go signer's output for the fixed test seed (32 bytes of 0x07) under kid
    // spb-live-1. The public key file is hex, as the backend writes it.
    const body = readFileSync(resolve(fixtures, 'golden-v1.txt'), 'utf8')
    const hex = readFileSync(resolve(fixtures, 'golden-v1.pub'), 'utf8').trim()
    const key = Buffer.from(hex, 'hex').toString('base64url')
    expect(key).toBe(publicKeyFor())
    const keys = [{ kid: 'spb-live-1', key }]
    // The golden list expired in 2025; verify it at its own issue time.
    const result = await verifyChatBadgeList(body, { keys, environments: ['live'], minSeq: () => 0, nowS: 1760054400, subtle })
    expect(result).toMatchObject({ ok: true, kid: 'spb-live-1', doc: { v: 1, env: 'live', seq: 1760054400, n: 2, u: [['12345678', 'somelogin', 3, 2, 0], ['98765432', 'other_user', 0, 0, 0]] } })
    // One flipped byte anywhere in the document fails.
    const flipped = body.replace('somelogin', 'somelogim')
    expect(await verifyChatBadgeList(flipped, { keys, environments: ['live'], minSeq: () => 0, nowS: 1760054400, subtle })).toEqual({ ok: false, reason: 'signature' })
    // A build that honours only sandbox lists refuses it.
    expect(await verifyChatBadgeList(body, { keys, environments: ['sandbox'], minSeq: () => 0, nowS: 1760054400, subtle })).toEqual({ ok: false, reason: 'unknown_kid' })
  })

  it('signs the domain-prefixed bytes, not the bare document', async () => {
    const { createPrivateKey, sign } = await import('node:crypto')
    const doc = makeDoc(ENTRIES, { iat: NOW_S })
    const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' })
    const bare = sign(null, Buffer.from(doc), key).toString('base64url')
    expect(await verify(`SPB1 ${TEST_KID} ${bare}\n${doc}`)).toEqual({ ok: false, reason: 'signature' })
    expect((await verify(signList(doc))).ok).toBe(true)
  })

  it('rejects every malformed or untrusted list as a whole', async () => {
    const doc = (fields: Record<string, unknown>) => JSON.stringify({ v: 1, env: 'sandbox', seq: NOW_S, iat: NOW_S - 60, exp: NOW_S + 3600, n: ENTRIES.length, u: ENTRIES, ...fields })
    const cases: Array<[string, string | Uint8Array, string, Partial<Parameters<typeof verifyChatBadgeList>[1]>?]> = [
      ['unknown kid', signList(makeDoc(ENTRIES, { iat: NOW_S }), { kid: 'spb-sandbox-8' }), 'unknown_kid'],
      ['kid of an environment this build does not honour', list(), 'unknown_kid', { environments: ['live'] }],
      ['store build with no pinned keys', list(), 'unknown_kid', { keys: [] }],
      ['another key', signList(makeDoc(ENTRIES, { iat: NOW_S }), { seed: Buffer.alloc(32, 9) }), 'signature'],
      ['environment mismatch', signList(doc({ env: 'live' })), 'environment'],
      ['seq rollback', list(ENTRIES, { seq: 5 }), 'seq', { minSeq: () => 6 }],
      ['expired', signList(doc({ exp: NOW_S - 1 })), 'time'],
      ['issued in the future', signList(doc({ iat: NOW_S + 3600, exp: NOW_S + 7200 })), 'time'],
      ['lifetime over 7 days', signList(doc({ exp: NOW_S - 60 + 8 * 86_400 })), 'time'],
      ['count mismatch', signList(doc({ n: 3 })), 'count'],
      ['bad id', signList(doc({ u: [['0123', 'x', 0, 0, 0]], n: 1 })), 'entry'],
      ['bad login', signList(doc({ u: [['123', 'Bad Login', 0, 0, 0]], n: 1 })), 'entry'],
      ['tier out of range', signList(doc({ u: [['123', 'ok', 5, 0, 0]], n: 1 })), 'entry'],
      ['extra field in an entry', signList(doc({ u: [['123', 'ok', 0, 0, 0, 'x']], n: 1 })), 'entry'],
      ['duplicate id', signList(doc({ u: [['123', 'a', 0, 0, 0], ['123', 'b', 0, 0, 0]], n: 2 })), 'entry'],
      ['wrong version', signList(doc({ v: 2 })), 'version'],
      ['not JSON', signList('{not json'), 'json'],
      ['malformed header', `SPB2 ${TEST_KID} x\n{}`, 'header'],
      ['no header line', '{"v":1}', 'header'],
      ['oversize', new Uint8Array(4 * 1024 * 1024 + 1), 'too_large'],
    ]
    for (const [name, body, reason, overrides] of cases) {
      expect(await verify(body, overrides), name).toEqual({ ok: false, reason })
    }
  })

  it('reports a browser without Ed25519 instead of guessing', async () => {
    expect(await verify(list(), { subtle: undefined })).toEqual({ ok: false, reason: 'no_ed25519' })
  })

  it('maps tenure and wave to the same codes the server publishes', () => {
    expect([0, 2, 3, 5, 6, 11, 12, 23, 24, 100].map(tenureCode)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
    expect(['smooth', 'ripple', 'chrome', 'aurora'].map(wave => waveCode(wave as 'smooth'))).toEqual([0, 1, 2, 3])
  })
})

type Responder = (init: RequestInit) => { status: number; body?: string | Uint8Array | ReadableStream<Uint8Array>; headers?: Record<string, string> } | Promise<never>

function harness(options: { enabled?: boolean; stored?: unknown; respond?: Responder; now?: number; random?: number } = {}) {
  let now = options.now ?? NOW_S * 1000
  let enabled = options.enabled ?? true
  let stored: unknown = options.stored
  let respond: Responder = options.respond ?? (() => ({ status: 200, body: list(), headers: { ETag: honestETag(list()) } }))
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const answer = await respond(init ?? {})
    const headers = new Headers(answer.headers)
    return new Response(answer.status === 304 ? null : answer.body ?? '', { status: answer.status, headers })
  })
  const changed = vi.fn()
  const rejected = vi.fn()
  const make = () => new ChatBadgeList({
    fetch: fetch as unknown as typeof globalThis.fetch,
    origin: 'https://api.streampulse.stream',
    keys: () => KEYS,
    environments: ['live', 'sandbox'],
    subtle,
    now: () => now,
    random: () => options.random ?? 0.5,
    read: async () => stored,
    write: async value => { stored = JSON.parse(JSON.stringify(value)) },
    enabled: async () => enabled,
    changed,
    rejected,
  })
  return {
    make, fetch, changed, rejected,
    get stored() { return stored as StoredChatBadgeList },
    advance: (ms: number) => { now += ms },
    setEnabled: (value: boolean) => { enabled = value },
    setRespond: (next: Responder) => { respond = next },
  }
}

describe('Seen in chat list scheduling', () => {
  it('stops an oversized streaming response without trusting Content-Length and keeps the previous list', async () => {
    const h = harness()
    const store = h.make()
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
    let pulls = 0
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1
        controller.enqueue(new Uint8Array(1024 * 1024))
        if (pulls === 32) controller.close()
      },
      cancel() { cancelled = true },
    })
    h.setRespond(() => ({ status: 200, body: stream }))
    h.advance(CHAT_BADGE_REFRESH_MS * 2)
    await store.refresh()
    expect(h.rejected).toHaveBeenCalledWith('too_large')
    expect(cancelled).toBe(true)
    expect(pulls).toBeLessThan(32)
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
  })

  it('downloads once with no credentials, channel or query, then serves tabs from the cache', async () => {
    const h = harness()
    const store = h.make()
    const reply = await store.ask()
    expect(reply).toMatchObject({ type: 'CHAT_BADGES', u: ENTRIES })
    expect(h.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = h.fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`https://api.streampulse.stream${CHAT_BADGE_LIST_PATH}`)
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' })
    expect(init.headers).toEqual({})
    // Same version: the tab keeps what it has, and nothing is fetched.
    const ver = 'ver' in reply ? reply.ver : ''
    expect(await store.ask(ver)).toEqual({ type: 'CHAT_BADGES', unchanged: true })
    h.advance(30 * 60_000)
    await store.ask(ver)
    expect(h.fetch).toHaveBeenCalledTimes(1)
    expect(h.stored).toMatchObject({ etag: honestETag(list()), received: true, failures: 0, floor: { sandbox: NOW_S - 60 } })
    expect(h.changed).toHaveBeenCalled()
  })

  it('refreshes about hourly with ±10% jitter and sends If-None-Match; 304 keeps the list', async () => {
    for (const [random, expected] of [[0, 0.9], [1, 1.1], [0.5, 1]] as const) {
      const h = harness({ random })
      await h.make().ask()
      expect(h.stored.nextAt - NOW_S * 1000).toBe(Math.round(CHAT_BADGE_REFRESH_MS * expected))
    }
    const h = harness()
    const store = h.make()
    await store.ask()
    h.advance(CHAT_BADGE_REFRESH_MS + 1)
    h.setRespond(() => ({ status: 304 }))
    await store.ask()
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => expect(h.stored.nextAt).toBeGreaterThan(NOW_S * 1000 + CHAT_BADGE_REFRESH_MS))
    expect((h.fetch.mock.calls[1][1] as RequestInit).headers).toEqual({ 'If-None-Match': honestETag(list()) })
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
  })

  it('404 is the kill switch: clear, tell tabs, and ask again only after 6 hours', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    // Your own entry, shown locally after opting in, goes with the kill switch too.
    await store.patchOwn({ kind: 'on', entry: ['55555555', 'me_myself', 1, 1, 2], at: NOW_S * 1000 + CHAT_BADGE_REFRESH_MS })
    h.advance(CHAT_BADGE_REFRESH_MS * 2)
    h.setRespond(() => ({ status: 404, body: '{"error":"not_found"}' }))
    await store.refresh()
    expect(await store.ask()).toEqual({ type: 'CHAT_BADGES', off: true })
    expect(await store.wanted()).toBe(false)
    expect(h.stored.text).toBeUndefined()
    expect(h.stored.own).toBeUndefined()
    expect(h.stored.nextAt).toBe(NOW_S * 1000 + CHAT_BADGE_REFRESH_MS * 2 + CHAT_BADGE_NOT_FOUND_MS)
    // The rollback floor survives the 404.
    expect(h.stored.floor.sandbox).toBe(NOW_S - 60)
    await store.ask()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('says when someone on the list has a name effect, so the effects setting shows only then', async () => {
    const h = harness({ respond: () => ({ status: 200, body: list([...ENTRIES, ['77777777', 'flare_fan', 1, 0, 0, 1]]) }) })
    const store = h.make()
    await store.ask()
    expect(await store.status()).toEqual({ listReceived: true, keysPinned: true, nameEffects: true })
    // A 6-field entry of your own still confirms against a list that carries it.
    await store.patchOwn({ kind: 'on', entry: ['77777777', 'flare_fan', 1, 0, 0], at: (NOW_S - 120) * 1000 })
    await store.status()
    expect(h.stored.own).toBeUndefined()
  })

  it('names your own name effect from the signed list for the In chat tab, and none once you are off it', async () => {
    const h = harness({ respond: () => ({ status: 200, body: list([...ENTRIES, ['77777777', 'flare_fan', 1, 0, 0, 3]]) }) })
    const store = h.make()
    await store.ask()
    expect(await store.ownEffect('flare_fan')).toBe(3)
    expect(await store.ownEffect('somelogin')).toBe(0)
    expect(await store.ownEffect('nobody_here')).toBe(0)
    expect(await store.ownEffect(undefined)).toBe(0)
    // Your own opt-out hides your entry, and its effect with it.
    await store.patchOwn({ kind: 'off', id: '77777777', login: 'flare_fan', at: NOW_S * 1000 })
    expect(await store.ownEffect('flare_fan')).toBe(0)
  })

  it('after the 404 kill switch the feature is no longer called live: the perk, offer and viewer settings go', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    expect(await store.status()).toEqual({ listReceived: true, keysPinned: true, nameEffects: false })
    h.advance(2 * 3600_000)
    h.setRespond(() => ({ status: 404, body: '{"error":"not_found"}' }))
    await store.refresh()
    expect(await store.status()).toEqual({ listReceived: false, keysPinned: true, nameEffects: false })
    expect(h.stored.received).toBe(false)
    // A new worker reads the same from storage.
    expect(await h.make().status()).toEqual({ listReceived: false, keysPinned: true, nameEffects: false })
    // Switched back on: the next verified list makes it live again.
    h.advance(CHAT_BADGE_NOT_FOUND_MS + 1)
    h.setRespond(() => ({ status: 200, body: list(ENTRIES, { seq: NOW_S }) }))
    await store.refresh()
    expect(await store.status()).toEqual({ listReceived: true, keysPinned: true, nameEffects: false })
  })

  it('keeps a local opt-out through a kill switch and stale list after restart', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    await store.patchOwn({ kind: 'off', id: '12345678', login: 'somelogin', at: NOW_S * 1000 })
    h.setRespond(() => ({ status: 404 }))
    await store.refresh()
    expect(await store.ask()).toEqual({ type: 'CHAT_BADGES', off: true })
    expect(await store.ownOverlay()).toMatchObject({ kind: 'off' })

    h.advance(CHAT_BADGE_NOT_FOUND_MS + 1)
    h.setRespond(() => ({ status: 200, body: list() }))
    const restarted = h.make()
    expect(await restarted.ask()).toMatchObject({ u: [ENTRIES[1]] })
  })

  it('a list that expires after failed refreshes is no longer live; one that was simply not asked for stays live', async () => {
    const failing = harness()
    const store = failing.make()
    await store.ask()
    failing.setRespond(() => ({ status: 503 }))
    failing.advance(CHAT_BADGE_REFRESH_MS + 1)
    await store.refresh()
    failing.advance(37 * 3600_000)
    expect(await store.status()).toEqual({ listReceived: false, keysPinned: true, nameEffects: false })
    // No Twitch tab for two days: nothing was tried, so the settings stay.
    const idle = harness()
    await idle.make().ask()
    idle.advance(48 * 3600_000)
    expect(await idle.make().status()).toEqual({ listReceived: true, keysPinned: true, nameEffects: false })
  })

  it('stores and echoes only the ETag computed from the verified body, never one a relay made up', async () => {
    // A relay hands this install its own tag: not stored, never sent back.
    const tagged = harness({ respond: () => ({ status: 200, body: list(), headers: { ETag: '"install-7f3a9c"' } }) })
    const store = tagged.make()
    await store.ask()
    expect(tagged.stored.etag).toBeUndefined()
    tagged.advance(CHAT_BADGE_REFRESH_MS * 2)
    await store.refresh()
    expect((tagged.fetch.mock.calls[1][1] as RequestInit).headers).toEqual({})
    // A tag stored by an older build is dropped before it is sent.
    const old = harness()
    await old.make().ask()
    const legacy = harness({ stored: { ...old.stored, etag: '"install-7f3a9c"' } })
    legacy.advance(CHAT_BADGE_REFRESH_MS * 2)
    await legacy.make().refresh()
    expect((legacy.fetch.mock.calls[0][1] as RequestInit).headers).toEqual({})
    // The honest value matches the backend's badgeDocETag format.
    const verified = await verify(list())
    expect(verified.ok && await expectedChatBadgeETag(verified.doc, verified.text, subtle)).toBe(honestETag(list()))
    expect(await expectedChatBadgeETag({ env: 'live', seq: 1 }, 'x', undefined)).toBeNull()
  })

  it('a build that pins no key for an environment it accepts reports keysPinned false and never calls the feature live', async () => {
    for (const [keys, environments] of [[[], ['live']], [KEYS, ['live']]] as Array<[ChatBadgeKey[], Array<'live' | 'sandbox'>]>) {
      let stored: unknown
      const store = new ChatBadgeList({
        fetch: (async () => new Response(list(), { status: 200 })) as unknown as typeof fetch,
        origin: 'https://api.streampulse.stream', keys: () => keys, environments, subtle,
        now: () => NOW_S * 1000, read: async () => stored, write: async value => { stored = value }, enabled: async () => true,
      })
      await store.ask()
      expect(await store.status()).toEqual({ listReceived: false, keysPinned: false, nameEffects: false })
    }
  })

  it('backs off 15 → 30 → 60 minutes on 5xx, 429 and network errors, keeping the last good list', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    let at = NOW_S * 1000
    for (const [respond, wait] of [
      [() => ({ status: 503 }), CHAT_BADGE_BACKOFF_MS[0]],
      [() => ({ status: 429, headers: { 'Retry-After': '60' } }), CHAT_BADGE_BACKOFF_MS[1]],
      [() => Promise.reject(new TypeError('offline')), CHAT_BADGE_BACKOFF_MS[2]],
      [() => ({ status: 500 }), CHAT_BADGE_BACKOFF_MS[2]],
    ] as Array<[Responder, number]>) {
      h.setRespond(respond)
      h.advance(CHAT_BADGE_REFRESH_MS * 2)
      at += CHAT_BADGE_REFRESH_MS * 2
      await store.refresh()
      expect(h.stored.nextAt).toBe(at + wait)
      expect(await store.ask()).toMatchObject({ u: ENTRIES })
    }
  })

  it('a bad signature keeps the previous list and reports only the reason', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    h.advance(CHAT_BADGE_REFRESH_MS * 2)
    h.setRespond(() => ({ status: 200, body: signList(makeDoc([['1', 'evil', 4, 3, 3]], { iat: NOW_S }), { seed: Buffer.alloc(32, 9) }) }))
    await store.refresh()
    expect(h.rejected).toHaveBeenCalledWith('signature')
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
  })

  it('downloads nothing and serves nothing while the viewer setting is off', async () => {
    const h = harness({ enabled: false })
    const store = h.make()
    expect(await store.ask()).toEqual({ type: 'CHAT_BADGES', off: true })
    await store.bootstrap()
    expect(await store.wanted()).toBe(false)
    expect(h.fetch).not.toHaveBeenCalled()
  })

  it('without a tab asking, only a Twitch page load (bootstrap) fetches, and only when due', async () => {
    const h = harness()
    const store = h.make()
    await store.bootstrap()
    await store.bootstrap()
    expect(h.fetch).toHaveBeenCalledTimes(1)
  })

  it('an empty verified list can discover new crests on a later Twitch page load', async () => {
    const h = harness({ respond: () => ({ status: 200, body: list([]) }) })
    const store = h.make()
    await store.bootstrap()
    expect(await store.wanted()).toBe(false)
    h.advance(CHAT_BADGE_REFRESH_MS + 1)
    h.setRespond(() => ({ status: 200, body: list(ENTRIES, { iat: NOW_S + 3600, seq: NOW_S + 3600 }) }))
    await store.bootstrap()
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })

  it('withdrawing the last visible crest does not stop later scheduled refreshes on Twitch', async () => {
    const h = harness({ respond: () => ({ status: 200, body: list([ENTRIES[0]]) }) })
    const store = h.make()
    await store.ask()
    await store.patchOwn({ kind: 'off', id: ENTRIES[0][0], login: ENTRIES[0][1], at: NOW_S * 1000 })
    expect(await store.wanted()).toBe(false)
    h.advance(CHAT_BADGE_REFRESH_MS + 1)
    h.setRespond(() => ({ status: 200, body: list([ENTRIES[1]], { iat: NOW_S + 3600, seq: NOW_S + 3600 }) }))
    await store.bootstrap()
    expect(await store.ask()).toMatchObject({ u: [ENTRIES[1]] })
    expect(await store.ownOverlay()).toBeUndefined()
  })

  it('re-verifies the cached list when the worker wakes, and drops it once expired', async () => {
    const h = harness()
    await h.make().ask()
    // A new worker: the stored text is verified again before use.
    const woken = h.make()
    expect(await woken.ask()).toMatchObject({ u: ENTRIES })
    expect(h.fetch).toHaveBeenCalledTimes(1)
    // A tampered cache is refused (never trusted because it came from storage).
    const tampered = harness({ stored: { ...h.stored, text: h.stored.text!.replace('somelogin', 'someoneelse') } })
    expect(await tampered.make().wanted()).toBe(false)
    // Past exp (iat + 36 h) every crest goes, even with no successful refresh.
    h.setRespond(() => ({ status: 503 }))
    h.advance(37 * 3600_000)
    const late = h.make()
    expect(await late.ask()).toEqual({ type: 'CHAT_BADGES', off: true })
  })

  it('your own opt-out stays hidden through stale lists until a newer list confirms removal', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    await store.patchOwn({ kind: 'on', entry: ['55555555', 'me_myself', 1, 1, 2], at: NOW_S * 1000 })
    const on = await store.ask()
    expect('u' in on && on.u.map(entry => entry[1])).toEqual(['somelogin', 'other_user', 'me_myself'])
    await store.patchOwn({ kind: 'off', id: '12345678', login: 'somelogin', at: NOW_S * 1000 })
    const off = await store.ask()
    expect('u' in off && off.u.map(entry => entry[1])).toEqual(['other_user'])
    h.advance(CHAT_BADGE_OWN_TTL_MS + 10)
    h.setRespond(() => ({ status: 304 }))
    await store.refresh()
    const later = await store.ask()
    expect('u' in later && later.u.map(entry => entry[1])).toEqual(['other_user'])
    expect((await h.make().ask())).toMatchObject({ u: [ENTRIES[1]] })

    h.advance(2_000)
    const updatedAt = NOW_S + Math.floor(CHAT_BADGE_OWN_TTL_MS / 1000) + 1
    h.setRespond(() => ({ status: 200, body: list([ENTRIES[1]], { iat: updatedAt, seq: updatedAt }) }))
    await store.refresh()
    expect(await store.ownOverlay()).toBeUndefined()
    expect(await store.ask()).toMatchObject({ u: [ENTRIES[1]] })
  })

  it('withdrawal with no account cache hides the old signed entry across retries and worker restarts', async () => {
    const h = harness()
    const store = h.make()
    expect(await store.ask()).toMatchObject({ u: ENTRIES })
    expect(await store.ownOverlay()).toBeUndefined()
    let receipt = true
    const withdrawal = new ChatBadgeOptIn({
      confirm: async () => { throw new Error('Opt-out must not start Twitch') },
      request: async () => {
        const body = receipt ? { withdrawn: { twitchUserId: ENTRIES[0][0], login: ENTRIES[0][1] } } : {}
        receipt = false
        return { status: 200, body }
      },
      list: store, invalidate: async () => {}, wave: async () => 'smooth',
      snapshot: async () => undefined, now: () => NOW_S * 1000,
    })
    expect(await withdrawal.off()).toMatchObject({ ok: true, own: 'off' })
    expect(await store.ask()).toMatchObject({ u: [ENTRIES[1]] })
    expect(await withdrawal.off()).toMatchObject({ ok: true, own: 'off' })
    expect(await h.make().ask()).toMatchObject({ u: [ENTRIES[1]] })
    expect(h.fetch).toHaveBeenCalledTimes(1)
  })

  it('keeps a pending opt-in until the signed list catches up, then accepts later cosmetic changes', async () => {
    const h = harness()
    const store = h.make()
    await store.ask()
    const entry: Entry = ['55555555', 'me_myself', 1, 1, 2]
    await store.patchOwn({ kind: 'on', entry, at: NOW_S * 1000 })

    h.advance(2_000)
    const oldPaint: Entry = [entry[0], entry[1], entry[2], 0, entry[4]]
    h.setRespond(() => ({ status: 200, body: list([...ENTRIES, oldPaint], { iat: NOW_S + 1, seq: NOW_S + 1 }) }))
    await store.refresh()
    expect(await store.ownOverlay()).toMatchObject({ kind: 'on', entry })
    expect(await store.ask()).toMatchObject({ u: [...ENTRIES, entry] })

    h.advance(2_000)
    h.setRespond(() => ({ status: 200, body: list([...ENTRIES, entry], { iat: NOW_S + 3, seq: NOW_S + 3 }) }))
    await store.refresh()
    expect(await store.ownOverlay()).toBeUndefined()

    h.advance(2_000)
    const newPaint: Entry = [entry[0], entry[1], entry[2], 3, entry[4]]
    h.setRespond(() => ({ status: 200, body: list([...ENTRIES, newPaint], { iat: NOW_S + 5, seq: NOW_S + 5 }) }))
    await store.refresh()
    expect(await store.ask()).toMatchObject({ u: [...ENTRIES, newPaint] })
  })

  it('an empty list registers nothing; your own entry alone still shows to you', async () => {
    const h = harness({ respond: () => ({ status: 200, body: list([]) }) })
    const store = h.make()
    expect(await store.ask()).toEqual({ type: 'CHAT_BADGES', off: true })
    expect(await store.status()).toEqual({ listReceived: true, keysPinned: true, nameEffects: false })
    await store.patchOwn({ kind: 'on', entry: ['55555555', 'me_myself', 1, 1, 2], at: NOW_S * 1000 })
    expect(await store.wanted()).toBe(true)
  })

  it('10k entries verify and serve quickly', async () => {
    const entries = syntheticEntries(10_000)
    const h = harness({ respond: () => ({ status: 200, body: list(entries) }) })
    const started = performance.now()
    const reply = await h.make().ask()
    expect('u' in reply && reply.u.length).toBe(10_000)
    expect(performance.now() - started).toBeLessThan(1_000)
  })
})
