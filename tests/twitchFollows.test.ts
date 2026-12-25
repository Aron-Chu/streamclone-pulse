import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FOLLOWS_MS, parseKeptFollows, TwitchFollows, VALIDATE_MS, type FollowsPorts, type KeptFollows } from '../src/background/twitchFollows.ts'
import { chatPace, clearStreamerFeeds, loadYourStreamers, type YourStreamersDeps } from '../src/background/yourStreamers.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import type { HubLive } from '../src/shared/hubSnapshot.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { TWITCH_FOLLOWS_KEY, TWITCH_FOLLOWS_SCOPE, TWITCH_FOLLOWS_STATE_KEY } from '../src/shared/twitchFollows.ts'

// The worker's private IndexedDB (where the token lives), as a map.
const vault = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../src/background/privateExtensionStorage.ts', () => ({
  readPrivateRecord: async (key: string) => vault.get(key),
  writePrivateRecord: async (key: string, value: unknown) => { if (value == null) vault.delete(key); else vault.set(key, value) },
}))

// Your Twitch follows (board widget-ideas ★T1 with ★U1). Every Twitch answer
// here is a mock: no real sign-in window, token or Twitch request.

const CLIENT = 'testclient0123456789'
const REDIRECT = 'https://abcdefghijklmnop.chromiumapp.org/'
const TOKEN = 'testtoken0123456789abcdef'
const TWITCH_HOSTS = new Set(['id.twitch.tv', 'api.twitch.tv'])

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Call = { url: string; init: RequestInit }

const stream = (login: string, viewers: number, extra: Record<string, unknown> = {}) => ({
  user_login: login, user_name: login.toUpperCase(), game_name: 'Just Chatting', viewer_count: viewers, started_at: '2026-12-07T10:00:00Z', ...extra,
})

/** A stand-in for Twitch: what validate, revoke and Helix answer. */
function fakeTwitch(opts: {
  scopes?: string[]
  clientId?: string
  validate?: number
  helix?: number
  pages?: unknown[][]
  total?: number
  users?: unknown[]
} = {}) {
  const calls: Call[] = []
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    const u = new URL(url)
    if (u.origin === 'https://id.twitch.tv' && u.pathname === '/oauth2/validate') {
      if (opts.validate && opts.validate !== 200) return json({ status: opts.validate, message: 'invalid access token' }, opts.validate)
      return json({ client_id: opts.clientId ?? CLIENT, login: 'Viewer', user_id: '42', scopes: opts.scopes ?? [TWITCH_FOLLOWS_SCOPE], expires_in: 5_000 })
    }
    if (u.origin === 'https://id.twitch.tv' && u.pathname === '/oauth2/revoke') return new Response('', { status: 200 })
    if (u.origin === 'https://api.twitch.tv') {
      if (opts.helix && opts.helix !== 200) return json({ status: opts.helix }, opts.helix)
      if (u.pathname === '/helix/channels/followed') return json({ total: opts.total ?? 120, data: [] })
      if (u.pathname === '/helix/streams/followed') {
        const pages = opts.pages ?? [[stream('caedrel', 41_200)]]
        const at = Number(u.searchParams.get('after')?.replace('page', '') ?? 0)
        return json({ data: pages[at] ?? [], pagination: at + 1 < pages.length ? { cursor: `page${at + 1}` } : {} })
      }
      if (u.pathname === '/helix/users') return json({ data: opts.users ?? [] })
      if (u.pathname === '/helix/streams') return json({ data: u.searchParams.getAll('user_login').map(login => stream(login, 900)) })
    }
    return new Response('', { status: 404 })
  })
  return { fetch, calls }
}

/** What Twitch's sign-in window hands back: its fragment, from the authorize URL it was opened with. */
const answerWith = (edit: (params: URLSearchParams, asked: URLSearchParams) => void = () => undefined) =>
  vi.fn(async ({ url }: { url: string; interactive: boolean }) => {
    const asked = new URL(url).searchParams
    const params = new URLSearchParams({ access_token: TOKEN, scope: asked.get('scope') ?? '', state: asked.get('state') ?? '', token_type: 'bearer' })
    edit(params, asked)
    return `${REDIRECT}#${params}`
  })

function setup(over: Partial<FollowsPorts> & { twitch?: ReturnType<typeof fakeTwitch>; kept?: KeptFollows | null; at?: number } = {}) {
  const twitch = over.twitch ?? fakeTwitch()
  let kept: unknown = over.kept ?? null
  let now = over.at ?? Date.parse('2026-12-07T12:00:00Z')
  let n = 0
  const ports: FollowsPorts = {
    clientId: CLIENT,
    fetch: twitch.fetch as unknown as typeof fetch,
    launchWebAuthFlow: answerWith(),
    redirectUrl: () => REDIRECT,
    read: async () => kept,
    write: vi.fn(async (value: KeptFollows | null) => { kept = value }),
    now: () => now,
    state: () => `state-${++n}-0123456789`,
    ...over,
  }
  return {
    follows: new TwitchFollows(ports),
    ports,
    twitch,
    kept: () => kept,
    later: (ms: number) => { now += ms },
  }
}

const connected: KeptFollows = { v: 1, token: TOKEN, userId: '42', login: 'viewer', checkedAt: Date.parse('2026-12-07T12:00:00Z') }
const validations = (calls: Call[]) => calls.filter(call => call.url === 'https://id.twitch.tv/oauth2/validate')
const revokes = (calls: Call[]) => calls.filter(call => call.url === 'https://id.twitch.tv/oauth2/revoke')

describe('Connect Twitch (★T1)', () => {
  it('opens Twitch’s own window with the implicit grant, exactly user:read:follows, a fresh state and the approve page forced', async () => {
    const { follows, ports, kept } = setup()
    expect(await follows.connect()).toEqual({ state: 'on', login: 'viewer' })
    const [[details]] = vi.mocked(ports.launchWebAuthFlow!).mock.calls
    expect(details.interactive).toBe(true)
    const url = new URL(details.url)
    expect(`${url.origin}${url.pathname}`).toBe('https://id.twitch.tv/oauth2/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CLIENT, redirect_uri: REDIRECT, response_type: 'token', scope: 'user:read:follows', state: 'state-1-0123456789', force_verify: 'true',
    })
    expect(kept()).toMatchObject({ v: 1, token: TOKEN, userId: '42', login: 'viewer' })
    expect(await follows.status()).toEqual({ state: 'on', login: 'viewer' })
  })

  it('refuses an answer whose state does not match, keeps nothing and revokes what came back', async () => {
    for (const edit of [
      (params: URLSearchParams) => params.set('state', 'someone-else'),
      (params: URLSearchParams) => params.delete('state'),
    ]) {
      const { follows, ports, twitch, kept } = setup({ launchWebAuthFlow: answerWith(edit) })
      expect(await follows.connect()).toEqual({ state: 'off', error: 'state_mismatch' })
      expect(ports.write).not.toHaveBeenCalled()
      expect(kept()).toBeNull()
      expect(validations(twitch.calls)).toEqual([])
      expect(revokes(twitch.calls)).toHaveLength(1)
    }
  })

  it('refuses a wrong or extra scope, in the answer or as Twitch validates it', async () => {
    const cases: Array<[Parameters<typeof setup>[0], string]> = [
      [{ launchWebAuthFlow: answerWith(params => params.set('scope', 'user:read:email')) }, 'scope_mismatch'],
      [{ launchWebAuthFlow: answerWith(params => params.set('scope', 'user:read:follows user:read:email')) }, 'scope_mismatch'],
      [{ launchWebAuthFlow: answerWith(params => params.set('scope', '')) }, 'scope_mismatch'],
      [{ twitch: fakeTwitch({ scopes: [TWITCH_FOLLOWS_SCOPE, 'chat:read'] }) }, 'client_mismatch'],
      [{ twitch: fakeTwitch({ scopes: [] }) }, 'client_mismatch'],
      [{ twitch: fakeTwitch({ clientId: 'anotherapp' }) }, 'client_mismatch'],
    ]
    for (const [over, error] of cases) {
      const { follows, ports, twitch } = setup(over)
      expect(await follows.connect()).toEqual({ state: 'off', error })
      expect(ports.write).not.toHaveBeenCalled()
      expect(revokes(twitch.calls)).toHaveLength(1)
    }
  })

  it('says cancelled when the window is closed or Twitch says no, and asks Twitch nothing', async () => {
    for (const launchWebAuthFlow of [
      vi.fn(async () => { throw new Error('The user did not approve access.') }),
      vi.fn(async () => undefined),
      vi.fn(async () => 'https://evil.example/#access_token=x'),
      answerWith(params => { params.delete('access_token'); params.set('error', 'access_denied') }),
    ]) {
      const { follows, ports, twitch } = setup({ launchWebAuthFlow })
      expect(await follows.connect()).toEqual({ state: 'off', error: 'cancelled' })
      expect(ports.write).not.toHaveBeenCalled()
      expect(twitch.calls).toEqual([])
    }
  })

  it('validates at the first use after the worker starts and again every hour', async () => {
    const { follows, twitch, later } = setup({ kept: connected })
    await follows.status()
    await follows.status()
    expect(validations(twitch.calls)).toHaveLength(1)
    later(VALIDATE_MS - 1)
    await follows.status()
    expect(validations(twitch.calls)).toHaveLength(1)
    later(1)
    await follows.status()
    expect(validations(twitch.calls)).toHaveLength(2)
  })

  it('moves to "Twitch ended it" on a 401, deleting the token', async () => {
    const { follows, kept } = setup({ kept: connected, twitch: fakeTwitch({ validate: 401 }) })
    expect(await follows.status()).toEqual({ state: 'ended', login: 'viewer' })
    expect(kept()).toEqual({ v: 1, ended: true, login: 'viewer' })
    expect(JSON.stringify(kept())).not.toContain(TOKEN)
    expect(await follows.liveFollows()).toBeNull()
  })

  it('moves to "Twitch ended it" when Helix answers 401', async () => {
    const { follows, kept, later } = setup({ kept: connected, twitch: fakeTwitch({ helix: 401 }) })
    await follows.status()
    later(1)
    expect(await follows.liveFollows()).toBeNull()
    expect(kept()).toEqual({ v: 1, ended: true, login: 'viewer' })
    expect(await follows.answer([])).toEqual({ state: 'ended' })
  })

  it('keeps the token through a network failure and checks again next time', async () => {
    const twitch = fakeTwitch()
    const failing = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const { follows, ports, kept } = setup({ kept: connected, twitch, fetch: failing as unknown as typeof fetch })
    expect(await follows.status()).toEqual({ state: 'on', login: 'viewer' })
    expect(kept()).toEqual(connected)
    expect(ports.write).not.toHaveBeenCalled()
  })

  it('Disconnect revokes the token at Twitch, then deletes it', async () => {
    const { follows, ports, twitch, kept } = setup({ kept: connected })
    expect(await follows.disconnect()).toEqual({ state: 'off' })
    const [revoke] = revokes(twitch.calls)
    expect(revoke.init.method).toBe('POST')
    expect(Object.fromEntries(new URLSearchParams(String(revoke.init.body)))).toEqual({ client_id: CLIENT, token: TOKEN })
    expect(ports.write).toHaveBeenLastCalledWith(null)
    expect(kept()).toBeNull()
    expect(await follows.status()).toEqual({ state: 'off' })
  })

  it('Disconnect after Twitch ended it only forgets', async () => {
    const { follows, twitch, kept } = setup({ kept: { v: 1, ended: true, login: 'viewer' } })
    expect(await follows.disconnect()).toEqual({ state: 'off' })
    expect(revokes(twitch.calls)).toEqual([])
    expect(kept()).toBeNull()
  })

  it('with no client ID in the build, offers nothing and asks nobody', async () => {
    const { follows, ports, twitch } = setup({ clientId: '', kept: connected })
    expect(follows.enabled).toBe(false)
    expect(await follows.status()).toEqual({ state: 'none' })
    expect(await follows.connect()).toEqual({ state: 'none' })
    expect(await follows.liveFollows()).toBeNull()
    expect(await follows.answer(['caedrel'])).toEqual({ state: 'none' })
    expect(ports.launchWebAuthFlow).not.toHaveBeenCalled()
    expect(twitch.calls).toEqual([])
  })

  it('reads every live follow 100 a page, past 100 with Twitch’s cursor, and the follow count', async () => {
    const first = Array.from({ length: 100 }, (_, i) => stream(`streamer${i}`, 1_000 + i))
    const twitch = fakeTwitch({ pages: [first, [stream('last1', 5), stream('last2', 4), stream('streamer0', 1)]], total: 340 })
    const { follows } = setup({ kept: connected, twitch })
    const read = await follows.liveFollows()
    expect(read!.rows).toHaveLength(102)
    expect(read!.total).toBe(340)
    expect(read!.rows[0]).toEqual({ login: 'streamer0', name: 'STREAMER0', category: 'Just Chatting', viewers: 1_000, startedAt: Date.parse('2026-12-07T10:00:00Z') })
    const pages = twitch.calls.filter(call => call.url.includes('/helix/streams/followed'))
    expect(pages.map(call => new URL(call.url).search)).toEqual(['?user_id=42&first=100', '?user_id=42&first=100&after=page1'])
    // Shared across tabs for two minutes.
    await follows.liveFollows()
    expect(twitch.calls.filter(call => call.url.includes('/helix/streams/followed'))).toHaveLength(2)
  })

  it('asks Twitch again after two minutes', async () => {
    const { follows, twitch, later } = setup({ kept: connected })
    await follows.liveFollows()
    later(FOLLOWS_MS)
    await follows.liveFollows()
    expect(twitch.calls.filter(call => call.url.includes('/helix/streams/followed'))).toHaveLength(2)
  })

  it('sends the token to Twitch only, in a header, never in a URL, and without cookies', async () => {
    const { follows, twitch } = setup()
    await follows.connect()
    await follows.answer(['caedrel', 'not a login!'])
    await follows.disconnect()
    expect(twitch.calls.length).toBeGreaterThan(4)
    for (const call of twitch.calls) {
      expect(TWITCH_HOSTS.has(new URL(call.url).hostname)).toBe(true)
      expect(call.url).not.toContain(TOKEN)
      expect(call.init.credentials).toBe('omit')
    }
    const streams = twitch.calls.find(call => new URL(call.url).pathname === '/helix/streams')!
    expect(new URL(streams.url).searchParams.getAll('user_login')).toEqual(['caedrel'])
    expect(streams.init.headers).toEqual({ Authorization: `Bearer ${TOKEN}`, 'Client-Id': CLIENT })
  })

  it('keeps only a well-formed record', () => {
    expect(parseKeptFollows(connected)).toEqual(connected)
    expect(parseKeptFollows({ ...connected, token: 'x' })).toBeNull()
    expect(parseKeptFollows({ ...connected, userId: 'abc' })).toBeNull()
    expect(parseKeptFollows({ v: 1, ended: true, login: 'bad login' })).toEqual({ v: 1, ended: true })
    expect(parseKeptFollows('token')).toBeNull()
  })
})

describe('the worker’s Twitch follows (runtime)', () => {
  // The runtime reads the build's client ID once, when it loads.
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const stub = (clientId: string | undefined) => {
    vault.clear()
    const local: Record<string, unknown> = {}
    const twitch = fakeTwitch()
    const sync = { get: vi.fn(), set: vi.fn(), remove: vi.fn() }
    if (clientId !== undefined) vi.stubGlobal('__TWITCH_FOLLOWS_CLIENT_ID__', clientId)
    vi.stubGlobal('fetch', twitch.fetch)
    const launchWebAuthFlow = answerWith()
    vi.stubGlobal('chrome', {
      identity: { launchWebAuthFlow, getRedirectURL: () => REDIRECT },
      storage: {
        sync,
        local: {
          get: vi.fn(async (key: string) => ({ [key]: local[key] })),
          set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(local, items) }),
          remove: vi.fn(async (keys: string[]) => { for (const key of keys) delete local[key] }),
        },
      },
    })
    return { local, twitch, sync, launchWebAuthFlow }
  }

  it('keeps the token in the worker’s private store only, never in storage.local, and clears it and the flag on Disconnect', async () => {
    const { local, twitch, sync, launchWebAuthFlow } = stub(CLIENT)
    const { twitchFollows } = await import('../src/background/twitchFollowsRuntime.ts')
    expect(await twitchFollows.connect()).toEqual({ state: 'on', login: 'viewer' })
    expect(launchWebAuthFlow).toHaveBeenCalledTimes(1)
    expect(vault.get(TWITCH_FOLLOWS_KEY)).toMatchObject({ token: TOKEN })
    // Twitch tabs can read storage.local: it holds only the flag.
    expect(local).toEqual({ [TWITCH_FOLLOWS_STATE_KEY]: 'on' })
    expect(JSON.stringify(local)).not.toContain(TOKEN)
    await twitchFollows.answer(['caedrel'])
    expect(sync.set).not.toHaveBeenCalled()
    expect(sync.get).not.toHaveBeenCalled()
    for (const call of twitch.calls) expect(TWITCH_HOSTS.has(new URL(call.url).hostname)).toBe(true)
    await twitchFollows.disconnect()
    expect(local).toEqual({})
    expect(vault.size).toBe(0)
  })

  it('writes the ended flag without the token after a 401', async () => {
    const { local } = stub(CLIENT)
    vault.set(TWITCH_FOLLOWS_KEY, connected)
    local[TWITCH_FOLLOWS_STATE_KEY] = 'on'
    vi.stubGlobal('fetch', fakeTwitch({ validate: 401 }).fetch)
    const { twitchFollows } = await import('../src/background/twitchFollowsRuntime.ts')
    expect(await twitchFollows.status()).toEqual({ state: 'ended', login: 'viewer' })
    expect(vault.get(TWITCH_FOLLOWS_KEY)).toEqual({ v: 1, ended: true, login: 'viewer' })
    expect(local).toEqual({ [TWITCH_FOLLOWS_STATE_KEY]: 'ended' })
  })

  it('with no client ID set at build time, never opens a window', async () => {
    const { launchWebAuthFlow, twitch } = stub(undefined)
    const { twitchFollows } = await import('../src/background/twitchFollowsRuntime.ts')
    expect(await twitchFollows.connect()).toEqual({ state: 'none' })
    expect(launchWebAuthFlow).not.toHaveBeenCalled()
    expect(twitch.calls).toEqual([])
  })

  it('takes a client ID only in Twitch’s shape', async () => {
    const { launchWebAuthFlow } = stub('not a client id!')
    const { twitchFollows } = await import('../src/background/twitchFollowsRuntime.ts')
    expect(await twitchFollows.connect()).toEqual({ state: 'none' })
    expect(launchWebAuthFlow).not.toHaveBeenCalled()
  })
})

describe('Twitch follows messages', () => {
  it('takes only the three actions, and nothing a tab could use to steer the sign-in', () => {
    for (const action of ['status', 'connect', 'disconnect']) expect(parseBackgroundRequest({ type: 'TWITCH_FOLLOWS', action })).toEqual({ type: 'TWITCH_FOLLOWS', action })
    expect(parseBackgroundRequest({ type: 'TWITCH_FOLLOWS', action: 'token' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'TWITCH_FOLLOWS' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'TWITCH_FOLLOWS', action: 'connect', url: 'https://evil.example/' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'TWITCH_FOLLOWS', action: 'connect', scope: 'chat:edit' })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.TWITCH_FOLLOWS).toBe('twitch-any')
  })
})

describe('Your streamers with Twitch follows (★U1)', () => {
  afterEach(() => clearStreamerFeeds())

  const hub = (login: string, viewers: number, name = login): HubLive => ({ login, displayName: name, category: 'Just Chatting', viewers })
  const follow = (login: string, viewers: number, startedAt: number | null = Date.parse('2026-12-07T10:00:00Z')) => ({ login, name: login.toUpperCase(), category: 'VALORANT', viewers, startedAt })
  const feed = { isLive: true, startedAt: '2026-12-07T10:00:00Z', vodId: '2001', peaks: [{ offsetSeconds: 600, reasons: ['chat_spike'] }] }

  const deps = (extra: Partial<YourStreamersDeps>): YourStreamersDeps => ({
    now: () => Date.parse('2026-12-07T12:00:00Z'),
    list: async () => ['added1', 'added2'],
    live: async () => [hub('added1', 50, 'Added One'), hub('f1', 900), hub('hid', 800)],
    feed: vi.fn(async () => feed),
    read: async () => ({}),
    write: async () => undefined,
    hidden: async () => ['hid'],
    ...extra,
  })

  it('lists live follows and the names added in one list, busiest first, tagging added and marking hidden', async () => {
    const d = deps({
      twitch: async () => ({ state: 'on', follows: [follow('f1', 900), follow('hid', 800), follow('f2', 10, null)], total: 40, added: [follow('added1', 60)] }),
    })
    const answer = await loadYourStreamers(undefined, d)
    expect(answer.live!.map(row => [row.login, row.added ?? false, row.hidden ?? false])).toEqual([
      ['f1', false, false], ['hid', false, true], ['added1', true, false], ['f2', false, false],
    ])
    expect(answer.live![0].startedAt).toBe(Date.parse('2026-12-07T10:00:00Z'))
    expect(answer.live![3].startedAt).toBeUndefined()
    expect(answer.follows).toEqual({ state: 'on', notLive: 37 })
    // Moments only for channels StreamPulse charts, never for a hidden follow.
    expect(vi.mocked(d.feed).mock.calls.map(([login]) => login).sort()).toEqual(['added1', 'f1'])
    expect(answer.live!.find(row => row.login === 'hid')!.moment).toBeUndefined()
  })

  it('keeps moments to the five busiest shown rows', async () => {
    const follows = Array.from({ length: 9 }, (_, i) => follow(`c${i}`, 100 - i))
    const d = deps({ live: async () => follows.map(row => hub(row.login, row.viewers)), hidden: async () => [], twitch: async () => ({ state: 'on', follows, total: 9, added: [] }) })
    const answer = await loadYourStreamers(undefined, d)
    expect(answer.live!.filter(row => row.moment).map(row => row.login)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4'])
  })

  it('falls back to the names added, tagged, when Twitch cannot be read this time', async () => {
    const d = deps({ twitch: async () => ({ state: 'on' }) })
    const answer = await loadYourStreamers(undefined, d)
    expect(answer.live!.map(row => [row.login, row.added])).toEqual([['added1', true]])
    expect(answer.follows).toEqual({ state: 'on' })
  })

  it('works as before when Twitch is not connected', async () => {
    const d = deps({ twitch: async () => ({ state: 'off' }) })
    const answer = await loadYourStreamers(undefined, d)
    expect(answer.live).toEqual([{ login: 'added1', name: 'Added One', category: 'Just Chatting', viewers: 50, moment: expect.any(Object) }])
    expect(answer.follows).toEqual({ state: 'off' })
  })

  it('still answers from the hub when the Twitch read throws', async () => {
    const d = deps({ twitch: async () => { throw new Error('boom') } })
    const answer = await loadYourStreamers(undefined, d)
    expect(answer.live!.map(row => row.login)).toEqual(['added1'])
    expect(answer.follows).toBeUndefined()
  })
})

describe('profile pictures for Following', () => {
  const pic = (path: string): string => `https://static-cdn.jtvnw.net/jtv_user_pictures/${path}`

  it('asks Twitch once for each channel, with the token in the header only, and keeps small pictures from its own host', async () => {
    const twitch = fakeTwitch({ users: [
      { login: 'caedrel', profile_image_url: pic('a-profile_image-300x300.png') },
      { login: 'tarik', profile_image_url: 'https://evil.example/a-300x300.png' },
      { login: 'notasked', profile_image_url: pic('b-300x300.png') },
    ] })
    const { follows } = setup({ kept: connected, twitch })
    expect([...await follows.pictures(['caedrel', 'tarik', 'not a login'])]).toEqual([['caedrel', pic('a-profile_image-70x70.png')]])
    const users = () => twitch.calls.filter(call => new URL(call.url).pathname === '/helix/users')
    expect(users()).toHaveLength(1)
    expect(new URL(users()[0].url).searchParams.getAll('login')).toEqual(['caedrel', 'tarik'])
    expect(users()[0].url).not.toContain(TOKEN)
    expect(new Headers(users()[0].init.headers).get('Authorization')).toBe(`Bearer ${TOKEN}`)
    // The one Twitch gave no usable picture for is not asked for again either.
    expect((await follows.pictures(['caedrel', 'tarik'])).size).toBe(1)
    expect(users()).toHaveLength(1)
  })

  it('asks nothing when Twitch is not connected', async () => {
    const twitch = fakeTwitch()
    expect((await setup({ twitch }).follows.pictures(['caedrel'])).size).toBe(0)
    expect(twitch.calls).toHaveLength(0)
  })
})

describe('how busy a followed chat is', () => {
  const start = Date.parse('2026-12-07T10:00:00Z')
  const minutes = (counts: number[]) => counts.map((chatCount, i) => ({ offsetSeconds: i * 60, chatCount, finalized: true }))
  const at = (n: number): number => start + n * 60_000
  const read = (rollups: unknown[], now: number, extra: object = {}) => chatPace({ isLive: true, startedAt: '2026-12-07T10:00:00Z', rollups, ...extra }, now)

  it('says how far the newest minute is above the usual one, from 15 minutes on', () => {
    expect(read(minutes([...Array(19).fill(100), 240]), at(20)).ratio).toBe(2.4)
    expect(read(minutes([...Array(19).fill(100), 170]), at(20)).ratio).toBeUndefined()
    expect(read(minutes([...Array(10).fill(100), 900]), at(11)).ratio).toBeUndefined()
  })

  it('draws the last 30 minutes and leaves unrecorded ones out', () => {
    const rows = minutes(Array.from({ length: 40 }, (_, i) => 100 + i))
    expect(read(rows, at(40)).spark).toEqual(Array.from({ length: 30 }, (_, i) => 110 + i))
    expect(read(rows.map((row, i) => i === 20 ? { ...row, chatCount: 0, missing: true } : row), at(40)).spark).toHaveLength(29)
  })

  it('says nothing for a chat that is old, over or unreadable', () => {
    const rows = minutes(Array(20).fill(100))
    expect(read(rows, at(30))).toEqual({})
    expect(read(rows, at(20), { isLive: false })).toEqual({})
    for (const bad of [null, 'x', {}, { isLive: true, startedAt: 'never', rollups: rows }]) expect(chatPace(bad, at(20))).toEqual({})
  })
})
