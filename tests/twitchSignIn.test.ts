import { describe, expect, it, vi } from 'vitest'

// The switch-on build: Download and Delete are compiled in. tests/accountSelfServiceOff.test.ts
// covers the switch-off build.
vi.mock('../src/shared/accountSelfService.ts', () => ({
  ACCOUNT_SELF_SERVICE_ENABLED: true,
  ACCOUNT_DELETE_PHRASE: 'delete my account',
}))
import { SupporterAccountCoordinator } from '../src/background/supporterAccount.ts'
import {
  EXPORT_MAX_BYTES,
  parseAuthorizeRedirect,
  parseTwitchProfile,
  requiresStepUp,
  TwitchSignIn,
  twitchSurface,
  type TwitchSignInPorts,
  type WebAuthFlowDetails,
} from '../src/background/twitchSignIn.ts'
import { TWITCH_SIGNIN_ENABLED } from '../src/shared/twitchSignIn.ts'

const API = 'https://api.streampulse.stream'
const REDIRECT = 'https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/'
const FLOW_ID = '0123456789abcdef0123456789abcdef'
const FLOW_SECRET = 'd'.repeat(64)
// A stand-in JWT shape ({"alg":"RS256"}.{"sub":"123"}.signature), built so no token-like literal sits in source.
const ID_TOKEN = [{ alg: 'RS256' }, { sub: '123' }].map(part => btoa(JSON.stringify(part)).replace(/=+$/, '')).concat(btoa('signature')).join('.')
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222'
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
const EXPIRES = future(30)
const REFRESH_EXPIRES = future(90)
const pair = (overrides: Record<string, unknown> = {}) => ({
  state: 'approved', deviceId: '11111111-1111-4111-8111-111111111111', accountId: ACCOUNT_ID,
  token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), expiresAt: EXPIRES, refreshExpiresAt: REFRESH_EXPIRES,
  created: false, profile: { displayName: 'PulseFan', picture: 'https://static-cdn.jtvnw.net/jtv_user_pictures/fan.png' }, ...overrides,
})
const authorizeUrl = (state = FLOW_ID, redirect = REDIRECT, host = 'id.twitch.tv') =>
  `https://${host}/oauth2/authorize?client_id=abc&redirect_uri=${encodeURIComponent(redirect)}&response_type=id_token&scope=openid&nonce=n&state=${state}&force_verify=false`
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

type Route = (body: Record<string, unknown>, init: RequestInit) => Response | Promise<Response>

function fixture(options: {
  stored?: unknown
  meta?: unknown
  routes?: Record<string, Route>
  launch?: (details: WebAuthFlowDetails) => Promise<string | undefined>
  ports?: Partial<TwitchSignInPorts>
} = {}) {
  let stored = options.stored ?? null
  let meta = options.meta ?? null
  let profile: unknown = null
  const accountRequest = vi.fn<(path: string, body?: Record<string, unknown>, bearer?: string) => Promise<{ status: number; body: unknown }>>(async () => ({ status: 204, body: null }))
  const identityChanged = vi.fn(async () => {})
  const account = new SupporterAccountCoordinator({ read: async () => stored, write: async next => { stored = next }, request: accountRequest, identityChanged })
  const routes: Record<string, Route> = {
    '/v1/account/auth/twitch/start-device': () => json(201, { flowId: FLOW_ID, flowSecret: FLOW_SECRET, authorizeUrl: authorizeUrl(), expiresAt: future(0.002) }),
    '/v1/account/auth/twitch/device': () => json(200, pair()),
    '/v1/account/auth/twitch/stepup': () => json(200, { status: 'step_up_granted', expiresAt: future(0.007) }),
    ...options.routes,
  }
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const route = routes[url.pathname]
    if (!route) return json(404, { error: 'not_found' })
    return route(JSON.parse(String(init?.body ?? '{}')), init ?? {})
  })
  const launch = vi.fn(options.launch ?? (async () => `${REDIRECT}#id_token=${ID_TOKEN}&state=${FLOW_ID}`))
  const signIn = new TwitchSignIn({
    enabled: true,
    account,
    fetch: fetchMock as unknown as typeof fetch,
    launchWebAuthFlow: launch,
    redirectUrl: () => REDIRECT,
    surface: 'chrome',
    chromium: true,
    apiOrigin: API,
    hosted: async () => true,
    meta: { read: async () => meta, write: async value => { meta = value } },
    profile: { read: async () => profile, write: async value => { profile = value } },
    ...options.ports,
  })
  const calls = (path: string) => fetchMock.mock.calls.filter(([input]) => new URL(String(input)).pathname === path)
  const bodyOf = (path: string, index = 0) => JSON.parse(String(calls(path)[index]?.[1]?.body))
  return { signIn, account, accountRequest, identityChanged, fetchMock, launch, calls, bodyOf, stored: () => stored, meta: () => meta as Record<string, unknown> | null, profile: () => profile }
}
const linkedRecord = { kind: 'linked', ...pair(), token: 'c'.repeat(64), refreshToken: 'e'.repeat(64), deviceId: '33333333-3333-4333-8333-333333333333' }

describe('Sign in with Twitch worker flow', () => {
  it('ships off by default', () => {
    expect(TWITCH_SIGNIN_ENABLED).toBe(false)
  })

  it('signs in interactively and stores the device pair through the account coordinator', async () => {
    const f = fixture()
    const response = await f.signIn.signIn('interactive')
    expect(response.outcome).toBe('signed_in')
    expect(response.account).toEqual({ state: 'linked', accountId: ACCOUNT_ID, expiresAt: pair().expiresAt, twitch: true })
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toEqual({ surface: 'chrome', purpose: 'signin', mode: 'interactive', forceVerify: false })
    const [, init] = f.calls('/v1/account/auth/twitch/start-device')[0]
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store' })
    expect((init!.headers as Record<string, string>).Authorization).toBeUndefined()
    // Interactive mode passes no Chromium non-interactive fields.
    expect(f.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: true })
    expect(f.bodyOf('/v1/account/auth/twitch/device')).toEqual({ flowId: FLOW_ID, flowSecret: FLOW_SECRET, idToken: ID_TOKEN })
    expect(f.stored()).toMatchObject({ kind: 'linked', token: 'a'.repeat(64), refreshToken: 'b'.repeat(64), accountId: ACCOUNT_ID })
    expect(f.identityChanged).toHaveBeenCalled()
    expect(response.status.profile).toEqual({ displayName: 'PulseFan', picture: 'https://static-cdn.jtvnw.net/jtv_user_pictures/fan.png' })
    // Secrets never reach the page.
    const visible = JSON.stringify(response)
    for (const secret of [FLOW_SECRET, ID_TOKEN, 'a'.repeat(64), 'b'.repeat(64)]) expect(visible).not.toContain(secret)
    // Existing paths keep working with the adopted pair.
    expect(await f.account.run('status')).toMatchObject({ state: 'linked', accountId: ACCOUNT_ID })
    await f.account.withCredential(async token => { expect(token).toBe('a'.repeat(64)); return { status: 200 } })
  })

  it('names a development build at device link and leaves the field out on store builds', async () => {
    const development = fixture({ ports: { buildTarget: 'development' } })
    expect((await development.signIn.signIn('interactive')).outcome).toBe('signed_in')
    expect(development.calls('/v1/account/auth/twitch/device')).toHaveLength(1)
    expect(development.bodyOf('/v1/account/auth/twitch/device')).toEqual({ flowId: FLOW_ID, flowSecret: FLOW_SECRET, idToken: ID_TOKEN, buildTarget: 'development' })
    // start-device is unchanged.
    expect(development.bodyOf('/v1/account/auth/twitch/start-device')).toEqual({ surface: 'chrome', purpose: 'signin', mode: 'interactive', forceVerify: false })
    for (const buildTarget of ['store', undefined] as const) {
      const store = fixture({ ports: { buildTarget } })
      expect((await store.signIn.signIn('interactive')).outcome).toBe('signed_in')
      expect(store.bodyOf('/v1/account/auth/twitch/device')).toEqual({ flowId: FLOW_ID, flowSecret: FLOW_SECRET, idToken: ID_TOKEN })
    }
  })

  it('retries the device link once without buildTarget when an older server rejects the field', async () => {
    const old = fixture({ ports: { buildTarget: 'development' }, routes: { '/v1/account/auth/twitch/device': body => 'buildTarget' in body ? json(400, { error: 'invalid_request' }) : json(200, pair()) } })
    expect((await old.signIn.signIn('interactive')).outcome).toBe('signed_in')
    expect(old.calls('/v1/account/auth/twitch/device')).toHaveLength(2)
    expect(old.bodyOf('/v1/account/auth/twitch/device', 0)).toMatchObject({ buildTarget: 'development' })
    expect(old.bodyOf('/v1/account/auth/twitch/device', 1)).toEqual({ flowId: FLOW_ID, flowSecret: FLOW_SECRET, idToken: ID_TOKEN })
    expect(old.stored()).toMatchObject({ kind: 'linked', accountId: ACCOUNT_ID })
    // Only once, and only for that answer: a second refusal or another error is reported as is.
    const refused = fixture({ ports: { buildTarget: 'development' }, routes: { '/v1/account/auth/twitch/device': () => json(400, { error: 'invalid_request' }) } })
    expect((await refused.signIn.signIn('interactive')).outcome).toBe('error')
    expect(refused.calls('/v1/account/auth/twitch/device')).toHaveLength(2)
    const expired = fixture({ ports: { buildTarget: 'development' }, routes: { '/v1/account/auth/twitch/device': () => json(401, { error: 'flow_invalid_or_expired' }) } })
    expect((await expired.signIn.signIn('interactive')).outcome).toBe('flow_expired')
    expect(expired.calls('/v1/account/auth/twitch/device')).toHaveLength(1)
    // A store build never retries: it sent no field to drop.
    const store = fixture({ ports: { buildTarget: 'store' }, routes: { '/v1/account/auth/twitch/device': () => json(400, { error: 'invalid_request' }) } })
    expect((await store.signIn.signIn('interactive')).outcome).toBe('error')
    expect(store.calls('/v1/account/auth/twitch/device')).toHaveLength(1)
  })

  it('treats a closed window as a cancel and stores nothing', async () => {
    const f = fixture({ launch: async () => { throw new Error('The user did not approve access.') } })
    const response = await f.signIn.signIn('interactive')
    expect(response.outcome).toBe('cancelled')
    expect(f.calls('/v1/account/auth/twitch/device')).toHaveLength(0)
    expect(f.stored()).toBeNull()
  })

  it('treats a Twitch access_denied redirect as a cancel', async () => {
    const f = fixture({ launch: async () => `${REDIRECT}?error=access_denied&error_description=denied&state=${FLOW_ID}` })
    expect((await f.signIn.signIn('interactive')).outcome).toBe('cancelled')
    expect(f.calls('/v1/account/auth/twitch/device')).toHaveLength(0)
  })

  it('rejects a redirect whose state is not this flow', async () => {
    const f = fixture({ launch: async () => `${REDIRECT}#id_token=${ID_TOKEN}&state=${'f'.repeat(32)}` })
    expect((await f.signIn.signIn('interactive')).outcome).toBe('state_mismatch')
    expect(f.calls('/v1/account/auth/twitch/device')).toHaveLength(0)
    expect(f.stored()).toBeNull()
  })

  it('maps each server error code from the device route and never stores credentials', async () => {
    const cases: Array<[number, string, string, Record<string, string>?]> = [
      [403, 'interaction_required', 'interaction_required'],
      [403, 'revoked', 'revoked'],
      [403, 'pilot_only', 'pilot_only'],
      [403, 'link_required', 'link_required'],
      [409, 'identity_in_use', 'identity_in_use'],
      [403, 'account_deleted', 'account_deleted'],
      [503, 'signup_unavailable', 'signup_unavailable', { 'Retry-After': '120' }],
      [401, 'flow_invalid_or_expired', 'flow_expired'],
      [401, 'token_invalid', 'token_invalid'],
      [429, 'try_later', 'try_later', { 'Retry-After': '60' }],
      [503, 'request_unavailable', 'unavailable'],
      [404, 'not_found', 'unavailable'],
      [400, 'invalid_request', 'error'],
      [403, 'recent_auth_required', 'error'],
    ]
    for (const [status, code, outcome, headers] of cases) {
      const f = fixture({ routes: { '/v1/account/auth/twitch/device': () => json(status, { error: code }, headers) } })
      const response = await f.signIn.signIn('interactive')
      expect(response.outcome, code).toBe(outcome)
      if (headers?.['Retry-After']) expect(response.retryAfterSeconds).toBe(Number(headers['Retry-After']))
      expect(f.stored(), code).toBeNull()
    }
  })

  it('maps start-device failures without opening a window', async () => {
    for (const [status, code, outcome] of [[400, 'surface_unavailable', 'surface_unavailable'], [404, 'not_found', 'unavailable'], [429, 'try_later', 'try_later'], [503, 'request_unavailable', 'unavailable']] as const) {
      const f = fixture({ routes: { '/v1/account/auth/twitch/start-device': () => json(status, { error: code }) } })
      expect((await f.signIn.signIn('interactive')).outcome).toBe(outcome)
      expect(f.launch).not.toHaveBeenCalled()
    }
  })

  it('refuses an authorize URL that is not Twitch or not this flow', async () => {
    for (const url of [authorizeUrl(FLOW_ID, REDIRECT, 'evil.example'), authorizeUrl('f'.repeat(32)), 'javascript:alert(1)']) {
      const f = fixture({ routes: { '/v1/account/auth/twitch/start-device': () => json(201, { flowId: FLOW_ID, flowSecret: FLOW_SECRET, authorizeUrl: url }) } })
      expect((await f.signIn.signIn('interactive')).outcome).toBe('error')
      expect(f.launch).not.toHaveBeenCalled()
    }
  })

  it('refuses a redirect configured for another extension ID before opening a window', async () => {
    const f = fixture({ routes: { '/v1/account/auth/twitch/start-device': () => json(201, { flowId: FLOW_ID, flowSecret: FLOW_SECRET, authorizeUrl: authorizeUrl(FLOW_ID, 'https://otherextensionidotherextensionid.chromiumapp.org/') }) } })
    expect((await f.signIn.signIn('interactive')).outcome).toBe('redirect_mismatch')
    expect(f.launch).not.toHaveBeenCalled()
  })

  it('reports a network failure on either request', async () => {
    const start = fixture({ routes: { '/v1/account/auth/twitch/start-device': () => { throw new TypeError('Failed to fetch') } } })
    expect((await start.signIn.signIn('interactive')).outcome).toBe('network')
    const device = fixture({ routes: { '/v1/account/auth/twitch/device': () => { throw new TypeError('Failed to fetch') } } })
    expect((await device.signIn.signIn('interactive')).outcome).toBe('network')
    expect(device.stored()).toBeNull()
  })

  it('never sends account requests to a developer backend override', async () => {
    const f = fixture({ ports: { hosted: async () => false } })
    expect((await f.signIn.signIn('interactive')).outcome).toBe('hosted_only')
    expect(f.fetchMock).not.toHaveBeenCalled()
  })

  it('does nothing while the build flag is off or the identity API is missing', async () => {
    const off = fixture({ ports: { enabled: false } })
    expect((await off.signIn.signIn('interactive')).outcome).toBe('disabled')
    await off.signIn.markFirstInstall()
    await off.signIn.markSignedOutByUser()
    expect(off.meta()).toBeNull()
    expect((await off.signIn.status()).status).toMatchObject({ enabled: false, silentEligible: false })
    const android = fixture({ ports: { launchWebAuthFlow: undefined } })
    expect((await android.signIn.signIn('interactive')).outcome).toBe('unsupported')
    expect((await android.signIn.status()).status.available).toBe(false)
    expect(off.fetchMock).not.toHaveBeenCalled()
    expect(android.fetchMock).not.toHaveBeenCalled()
  })

  it('runs one sign-in at a time', async () => {
    let finish!: (url: string) => void
    const f = fixture({ launch: () => new Promise(resolve => { finish = resolve }) })
    const first = f.signIn.signIn('interactive')
    await vi.waitFor(() => expect(f.launch).toHaveBeenCalled())
    expect((await f.signIn.signIn('interactive')).outcome).toBe('busy')
    expect((await f.signIn.stepUp('interactive'))).toEqual({ ok: false, error: 'busy' })
    finish(`${REDIRECT}#id_token=${ID_TOKEN}&state=${FLOW_ID}`)
    expect((await first).outcome).toBe('signed_in')
  })

  it('is a no-op when already signed in, and gives way to a device-link code in progress', async () => {
    const linked = fixture({ stored: linkedRecord })
    expect((await linked.signIn.signIn('interactive')).outcome).toBe('already_signed_in')
    expect(linked.fetchMock).not.toHaveBeenCalled()
    const pending = fixture({ stored: { kind: 'pending', secret: 'f'.repeat(64), code: 'ABCDE-12345', expiresAt: future(0.005), nextPoll: Date.now() + 5000 } })
    expect((await pending.signIn.signIn('interactive')).outcome).toBe('signed_in')
    expect(pending.stored()).toMatchObject({ kind: 'linked', token: 'a'.repeat(64) })
  })

  it('asks for a retried sign-out before signing in over an unconfirmed revocation', async () => {
    const f = fixture({ stored: { kind: 'revoking', token: 'c'.repeat(64) } })
    expect((await f.signIn.signIn('interactive')).outcome).toBe('revocation_pending')
    expect(f.fetchMock).not.toHaveBeenCalled()
  })

  it('revokes the new pair when the user signs out while the Twitch window is open', async () => {
    let finish!: (url: string) => void
    const f = fixture({ launch: () => new Promise(resolve => { finish = resolve }) })
    const pendingSignIn = f.signIn.signIn('interactive')
    await vi.waitFor(() => expect(f.launch).toHaveBeenCalled())
    await f.signIn.markSignedOutByUser()
    await f.account.run('disconnect')
    finish(`${REDIRECT}#id_token=${ID_TOKEN}&state=${FLOW_ID}`)
    const response = await pendingSignIn
    expect(response.outcome).not.toBe('signed_in')
    expect(f.accountRequest).toHaveBeenCalledWith('/v1/account/devices/disconnect', { token: 'a'.repeat(64) })
    expect(f.stored()).toBeNull()
  })

  it('"Not you?" signs the current identity out, then forces the Twitch account chooser', async () => {
    const f = fixture({ stored: linkedRecord, routes: { '/v1/account/auth/twitch/device': () => json(200, pair({ accountId: '44444444-4444-4444-8444-444444444444', profile: { displayName: 'OtherFan' } })) } })
    const response = await f.signIn.signIn('interactive', true)
    expect(response.outcome).toBe('signed_in')
    expect(f.accountRequest).toHaveBeenCalledWith('/v1/account/devices/disconnect', { token: 'c'.repeat(64) })
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toMatchObject({ mode: 'interactive', forceVerify: true })
    expect(f.stored()).toMatchObject({ accountId: '44444444-4444-4444-8444-444444444444' })
    expect(response.status.profile).toEqual({ displayName: 'OtherFan' })
    expect(f.meta()).toMatchObject({ signedOutByUser: false })
  })

  it('"Not you?" sends unsent changes before it signs the current identity out', async () => {
    const order: string[] = []
    const f = fixture({ stored: linkedRecord, ports: { flushAccount: async () => { order.push('flush') } } })
    f.accountRequest.mockImplementation(async path => { order.push(path); return { status: 204, body: null } })
    const response = await f.signIn.signIn('interactive', true)
    expect(response.outcome).toBe('signed_in')
    expect(order[0]).toBe('flush')
    expect(order).toContain('/v1/account/devices/disconnect')
  })

  it('"Not you?" still signs out when sending unsent changes fails', async () => {
    const f = fixture({ stored: linkedRecord, ports: { flushAccount: async () => { throw new Error('offline') } } })
    const response = await f.signIn.signIn('interactive', true)
    expect(response.outcome).toBe('signed_in')
    expect(f.accountRequest).toHaveBeenCalledWith('/v1/account/devices/disconnect', { token: 'c'.repeat(64) })
  })

  it('a plain sign-in sends nothing first, and each account that signs in is noted for this browser', async () => {
    const flushAccount = vi.fn(async () => {})
    const accountSeen = vi.fn(async (_accountId: string) => {})
    const f = fixture({ ports: { flushAccount, accountSeen } })
    const response = await f.signIn.signIn('interactive')
    expect(response.outcome).toBe('signed_in')
    expect(flushAccount).not.toHaveBeenCalled()
    expect(accountSeen).toHaveBeenCalledWith((f.stored() as { accountId: string }).accountId)
  })

  it('leaves the user signed out when "Not you?" is cancelled', async () => {
    const f = fixture({ stored: linkedRecord, launch: async () => { throw new Error('The user did not approve access.') } })
    const response = await f.signIn.signIn('interactive', true)
    expect(response.outcome).toBe('cancelled')
    expect(response.account.state).toBe('signed_out')
    expect(f.meta()).toMatchObject({ signedOutByUser: true })
  })

  it('refuses silent mode with forceVerify', async () => {
    const f = fixture({ meta: { v: 1, firstInstallPending: true, signedOutByUser: false, serverRevoked: false } })
    expect((await f.signIn.signIn('silent', true)).outcome).toBe('error')
    expect(f.fetchMock).not.toHaveBeenCalled()
  })
})

describe('silent sign-in rules', () => {
  it('never runs silent outside a true first install', async () => {
    const f = fixture()
    expect((await f.signIn.status()).status.silentEligible).toBe(false)
    expect((await f.signIn.signIn('silent')).outcome).toBe('interaction_required')
    expect(f.fetchMock).not.toHaveBeenCalled()
    expect(f.launch).not.toHaveBeenCalled()
  })

  it('tries non-interactive exactly once on first install and signs in a returning identity', async () => {
    const f = fixture()
    await f.signIn.markFirstInstall()
    expect((await f.signIn.status()).status.silentEligible).toBe(true)
    const response = await f.signIn.signIn('silent')
    expect(response.outcome).toBe('signed_in')
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toEqual({ surface: 'chrome', purpose: 'signin', mode: 'silent', forceVerify: false })
    expect(f.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: false, abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 5000 })
    expect(f.meta()).toMatchObject({ firstInstallPending: false })
    expect(response.status.silentEligible).toBe(false)
  })

  it('spends the attempt even when it needs a click, and never retries silently', async () => {
    const f = fixture({ launch: async () => { throw new Error('User interaction required.') } })
    await f.signIn.markFirstInstall()
    expect((await f.signIn.signIn('silent')).outcome).toBe('interaction_required')
    expect(f.calls('/v1/account/auth/twitch/device')).toHaveLength(0)
    expect((await f.signIn.signIn('silent')).outcome).toBe('interaction_required')
    expect(f.calls('/v1/account/auth/twitch/start-device')).toHaveLength(1)
    expect(f.launch).toHaveBeenCalledTimes(1)
  })

  it('passes no Chromium-only fields to Firefox', async () => {
    const f = fixture({ ports: { surface: 'firefox', chromium: false } })
    await f.signIn.markFirstInstall()
    await f.signIn.signIn('silent')
    expect(f.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: false })
  })

  it('does not create an account silently: a new identity gets interaction_required', async () => {
    const f = fixture({ routes: { '/v1/account/auth/twitch/device': () => json(403, { error: 'interaction_required' }) } })
    await f.signIn.markFirstInstall()
    const response = await f.signIn.signIn('silent')
    expect(response.outcome).toBe('interaction_required')
    expect(response.account.state).toBe('signed_out')
    expect(f.stored()).toBeNull()
  })

  it('never tries silent after a user sign-out', async () => {
    const f = fixture()
    await f.signIn.markFirstInstall()
    await f.signIn.markSignedOutByUser()
    expect((await f.signIn.status()).status.silentEligible).toBe(false)
    expect((await f.signIn.signIn('silent')).outcome).toBe('interaction_required')
    expect(f.fetchMock).not.toHaveBeenCalled()
  })

  it('a server revoke blocks silent sign-in until a click signs in', async () => {
    let revoked = true
    const f = fixture({ routes: { '/v1/account/auth/twitch/device': () => revoked ? json(403, { error: 'revoked' }) : json(200, pair()) } })
    await f.signIn.markFirstInstall()
    const response = await f.signIn.signIn('silent')
    expect(response.outcome).toBe('revoked')
    expect(f.meta()).toMatchObject({ serverRevoked: true, firstInstallPending: false })
    expect(response.status.silentEligible).toBe(false)
    expect(f.stored()).toBeNull()
    // Only a click recovers; it clears the revoke marker.
    revoked = false
    expect((await f.signIn.signIn('interactive')).outcome).toBe('signed_in')
    expect(f.meta()).toMatchObject({ serverRevoked: false, signedOutByUser: false })
  })

  it('ends the first-install window when a connection already exists', async () => {
    const f = fixture({ stored: linkedRecord })
    await f.signIn.markFirstInstall()
    expect((await f.signIn.signIn('silent')).outcome).toBe('already_signed_in')
    expect(f.fetchMock).not.toHaveBeenCalled()
    expect(f.meta()).toMatchObject({ firstInstallPending: false })
  })

  it('forgets the session profile once signed out', async () => {
    const f = fixture()
    await f.signIn.signIn('interactive')
    expect(f.profile()).toMatchObject({ accountId: ACCOUNT_ID, displayName: 'PulseFan' })
    await f.signIn.markSignedOutByUser()
    await f.account.run('disconnect')
    expect((await f.signIn.status()).status.profile).toBeNull()
    expect(f.profile()).toBeNull()
  })
})

describe('step-up', () => {
  it('proves the account identity with the device bearer on both requests', async () => {
    const f = fixture({ stored: linkedRecord })
    const result = await f.signIn.stepUp()
    expect(result).toMatchObject({ ok: true })
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toEqual({ surface: 'chrome', purpose: 'stepup', mode: 'silent', forceVerify: false })
    expect((f.calls('/v1/account/auth/twitch/start-device')[0][1]!.headers as Record<string, string>).Authorization).toBe(`Bearer ${'c'.repeat(64)}`)
    expect(f.launch).toHaveBeenCalledWith(expect.objectContaining({ interactive: false }))
    expect(f.bodyOf('/v1/account/auth/twitch/stepup')).toEqual({ flowId: FLOW_ID, flowSecret: FLOW_SECRET, idToken: ID_TOKEN })
    expect((f.calls('/v1/account/auth/twitch/stepup')[0][1]!.headers as Record<string, string>).Authorization).toBe(`Bearer ${'c'.repeat(64)}`)
    expect(f.stored()).toMatchObject({ token: 'c'.repeat(64) })
  })

  it('needs a click when silent step-up cannot finish', async () => {
    const f = fixture({ stored: linkedRecord, launch: async () => { throw new Error('User interaction required.') } })
    expect(await f.signIn.stepUp('silent')).toEqual({ ok: false, error: 'interaction_required' })
    expect(f.calls('/v1/account/auth/twitch/stepup')).toHaveLength(0)
  })

  it('keeps the link on a flow or token failure and on an identity mismatch', async () => {
    for (const [status, code, error] of [[401, 'token_invalid', 'token_invalid'], [401, 'flow_invalid_or_expired', 'flow_expired'], [403, 'identity_mismatch', 'identity_mismatch']] as const) {
      const f = fixture({ stored: linkedRecord, routes: { '/v1/account/auth/twitch/stepup': () => json(status, { error: code }) } })
      expect(await f.signIn.stepUp('interactive')).toEqual({ ok: false, error })
      expect(f.stored(), code).toMatchObject({ kind: 'linked', token: 'c'.repeat(64) })
    }
  })

  it('drops a device bearer the server refuses and marks the link for relinking', async () => {
    const f = fixture({ stored: linkedRecord, routes: { '/v1/account/auth/twitch/start-device': () => json(401, { error: 'sign_in_required' }) } })
    expect(await f.signIn.stepUp()).toEqual({ ok: false, error: 'sign_in_required' })
    // The account store keeps no credential, only the pay-first relink marker.
    expect(f.stored()).toEqual({ kind: 'relink_required' })
    expect(f.launch).not.toHaveBeenCalled()
  })

  it('requires a signed-in device and reports network failures', async () => {
    const signedOut = fixture()
    expect(await signedOut.signIn.stepUp()).toEqual({ ok: false, error: 'sign_in_required' })
    expect(signedOut.fetchMock).not.toHaveBeenCalled()
    const offline = fixture({ stored: linkedRecord, routes: { '/v1/account/auth/twitch/stepup': () => { throw new TypeError('Failed to fetch') } } })
    expect(await offline.signIn.stepUp()).toEqual({ ok: false, error: 'network' })
    expect(offline.stored()).toMatchObject({ kind: 'linked' })
  })

  it('recognizes the step-up-gated refusal', () => {
    expect(requiresStepUp({ status: 403, body: { error: 'recent_auth_required' } })).toBe(true)
    expect(requiresStepUp({ status: 401, body: { error: 'recent_auth_required' } })).toBe(false)
    expect(requiresStepUp({ status: 403, body: { error: 'identity_mismatch' } })).toBe(false)
  })
})

describe('Sign in with Twitch parsing helpers', () => {
  it('names the store listing for store builds and the browser for development builds', () => {
    expect(twitchSurface('cws', 'chrome-extension://id/', 'Mozilla/5.0 Chrome/129.0 Edg/129.0')).toBe('chrome')
    expect(twitchSurface('edge', 'chrome-extension://id/', 'Mozilla/5.0 Chrome/129.0')).toBe('edge')
    expect(twitchSurface('firefox', 'moz-extension://id/', '')).toBe('firefox')
    expect(twitchSurface('development', 'moz-extension://id/', 'Firefox/131.0')).toBe('firefox')
    expect(twitchSurface('development', 'chrome-extension://id/', 'Mozilla/5.0 Chrome/129.0 Edg/129.0')).toBe('edge')
    expect(twitchSurface('development', 'chrome-extension://id/', 'Mozilla/5.0 Chrome/129.0')).toBe('chrome')
  })

  it('takes the ID token from the fragment only', () => {
    const flow = { flowId: FLOW_ID, redirectUri: REDIRECT }
    expect(parseAuthorizeRedirect(`${REDIRECT}#id_token=${ID_TOKEN}&state=${FLOW_ID}`, flow, 'interactive')).toBe(ID_TOKEN)
    expect(parseAuthorizeRedirect(`${REDIRECT}?id_token=${ID_TOKEN}&state=${FLOW_ID}`, flow, 'interactive')).toEqual({ outcome: 'error' })
    expect(parseAuthorizeRedirect(`https://elsewhere.example/#id_token=${ID_TOKEN}&state=${FLOW_ID}`, flow, 'interactive')).toEqual({ outcome: 'error' })
    expect(parseAuthorizeRedirect(`${REDIRECT}#id_token=not-a-jwt&state=${FLOW_ID}`, flow, 'interactive')).toEqual({ outcome: 'error' })
    expect(parseAuthorizeRedirect(undefined, flow, 'silent')).toEqual({ outcome: 'interaction_required' })
    expect(parseAuthorizeRedirect(`${REDIRECT}#error=login_required&state=${FLOW_ID}`, flow, 'silent')).toEqual({ outcome: 'interaction_required' })
  })

  it('keeps only a Twitch-hosted avatar and a plain display name', () => {
    expect(parseTwitchProfile({ displayName: 'Fan', picture: 'https://evil.example/a.png' })).toEqual({ displayName: 'Fan' })
    expect(parseTwitchProfile({ displayName: 'Fan', picture: 'http://static-cdn.jtvnw.net/a.png' })).toEqual({ displayName: 'Fan' })
    expect(parseTwitchProfile({ displayName: '', picture: 'https://static-cdn.jtvnw.net/a.png' })).toBeNull()
    expect(parseTwitchProfile({ displayName: 'x'.repeat(65) })).toBeNull()
    expect(parseTwitchProfile(null)).toBeNull()
  })
})

describe('account coordinator adopt', () => {
  const coordinator = (stored: unknown, disconnect: () => Promise<{ status: number; body: unknown }> = async () => ({ status: 204, body: null })) => {
    let value = stored
    const request = vi.fn(async (path: string, _body?: Record<string, unknown>) => {
      if (path === '/v1/account/devices/disconnect') return disconnect()
      return { status: 404, body: null }
    })
    const account = new SupporterAccountCoordinator({ read: async () => value, write: async next => { value = next }, request })
    return { account, request, stored: () => value }
  }

  it('refuses a malformed or unapproved pair without writing', async () => {
    for (const body of [null, { ...pair(), state: 'pending' }, { ...pair(), token: 'short' }, { ...pair(), accountId: 'not-a-uuid' }]) {
      const c = coordinator(null)
      expect(await c.account.adopt(body, c.account.identityGeneration)).toEqual({ adopted: false, account: { state: 'error' } })
      expect(c.stored()).toBeNull()
    }
  })

  it('keeps a connection that appeared meanwhile and revokes the new pair', async () => {
    const c = coordinator(linkedRecord)
    const result = await c.account.adopt(pair(), c.account.identityGeneration)
    expect(result.adopted).toBe(false)
    expect(result.account).toMatchObject({ state: 'linked' })
    expect(c.request).toHaveBeenCalledWith('/v1/account/devices/disconnect', { token: 'a'.repeat(64) })
    expect(c.stored()).toMatchObject({ token: 'c'.repeat(64) })
  })

  it('finishes a pending revocation before adopting, and never overwrites one it cannot finish', async () => {
    const ok = coordinator({ kind: 'revoking', token: 'c'.repeat(64) })
    expect((await ok.account.adopt(pair(), ok.account.identityGeneration)).adopted).toBe(true)
    expect(ok.request).toHaveBeenCalledWith('/v1/account/devices/disconnect', { token: 'c'.repeat(64) })
    expect(ok.stored()).toMatchObject({ kind: 'linked', token: 'a'.repeat(64) })
    const failing = coordinator({ kind: 'revoking', token: 'c'.repeat(64) }, async () => ({ status: 503, body: null }))
    expect(await failing.account.adopt(pair(), failing.account.identityGeneration)).toEqual({ adopted: false, account: { state: 'error', revocationPending: true } })
    expect(failing.stored()).toEqual({ kind: 'revoking', token: 'c'.repeat(64) })
  })

  it('revokes through a tombstone when a disconnect happened since the flow began', async () => {
    const c = coordinator(null, async () => ({ status: 503, body: null }))
    const generation = c.account.identityGeneration
    await c.account.run('disconnect')
    const result = await c.account.adopt(pair(), generation)
    expect(result).toEqual({ adopted: false, account: { state: 'error', revocationPending: true } })
    // The tombstone keeps the authority to retry revoking the unwanted pair.
    expect(c.stored()).toEqual({ kind: 'revoking', token: 'a'.repeat(64) })
  })
})

describe('Sign out everywhere', () => {
  const REVOKE_ALL = '/v1/account/sessions/revoke-all'
  const stepUpNeeded = () => json(403, { error: 'recent_auth_required' })
  const done = () => new Response(null, { status: 204 })
  /** Answers revoke-all from a queue, the last answer repeating. */
  const answers = (...queue: Array<() => Response>): Route => () => (queue.length > 1 ? queue.shift()! : queue[0])()

  it('posts revoke-all with the device bearer, then signs this extension out with silent sign-in kept off', async () => {
    const f = fixture({ stored: linkedRecord, meta: { v: 1, firstInstallPending: true, signedOutByUser: false, serverRevoked: false }, routes: { [REVOKE_ALL]: done } })
    const response = await f.signIn.signOutEverywhere()
    expect(response.everywhere).toBe('signed_out_everywhere')
    expect(response.account).toEqual({ state: 'signed_out' })
    expect(f.calls(REVOKE_ALL)).toHaveLength(1)
    const [, init] = f.calls(REVOKE_ALL)[0]
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', body: '{}' })
    expect((init!.headers as Record<string, string>).Authorization).toBe(`Bearer ${'c'.repeat(64)}`)
    // No step-up was needed, and no second revocation request was made for a dead credential.
    expect(f.calls('/v1/account/auth/twitch/start-device')).toHaveLength(0)
    expect(f.accountRequest).not.toHaveBeenCalled()
    expect(f.stored()).toBeNull()
    expect(f.identityChanged).toHaveBeenCalled()
    expect(f.meta()).toMatchObject({ signedOutByUser: true, firstInstallPending: false })
    expect(response.status.silentEligible).toBe(false)
    expect(response.status.profile).toBeNull()
    // Silent sign-in stays blocked: no network, no window.
    f.fetchMock.mockClear(); f.launch.mockClear()
    expect((await f.signIn.signIn('silent')).outcome).toBe('interaction_required')
    expect(f.fetchMock).not.toHaveBeenCalled()
    expect(f.launch).not.toHaveBeenCalled()
    // Secrets never reach the page.
    expect(JSON.stringify(response)).not.toContain('c'.repeat(64))
  })

  it('on recent_auth_required tries one silent Twitch check and retries once', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: answers(stepUpNeeded, done) } })
    const response = await f.signIn.signOutEverywhere()
    expect(response.everywhere).toBe('signed_out_everywhere')
    expect(f.calls(REVOKE_ALL)).toHaveLength(2)
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toEqual({ surface: 'chrome', purpose: 'stepup', mode: 'silent', forceVerify: false })
    expect(f.launch).toHaveBeenCalledWith(expect.objectContaining({ interactive: false }))
    expect(f.stored()).toBeNull()
  })

  it('asks for a click when the silent check cannot finish, and signs nothing out', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: stepUpNeeded }, launch: async () => { throw new Error('User interaction required.') } })
    const response = await f.signIn.signOutEverywhere()
    expect(response.everywhere).toBe('step_up_required')
    expect(response.account).toMatchObject({ state: 'linked', accountId: ACCOUNT_ID })
    expect(f.calls(REVOKE_ALL)).toHaveLength(1)
    expect(f.calls('/v1/account/auth/twitch/stepup')).toHaveLength(0)
    expect(f.stored()).toMatchObject({ kind: 'linked', token: 'c'.repeat(64) })
    expect(f.meta()).toBeNull()
  })

  it('opens the Twitch window from a click, then retries once', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: answers(stepUpNeeded, done) } })
    const response = await f.signIn.signOutEverywhere('interactive')
    expect(response.everywhere).toBe('signed_out_everywhere')
    expect(f.bodyOf('/v1/account/auth/twitch/start-device')).toMatchObject({ purpose: 'stepup', mode: 'interactive' })
    expect(f.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: true })
    expect(f.calls(REVOKE_ALL)).toHaveLength(2)
  })

  it('never loops: a second recent-auth refusal after a check asks again', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: stepUpNeeded } })
    expect((await f.signIn.signOutEverywhere('interactive')).everywhere).toBe('step_up_required')
    expect(f.calls(REVOKE_ALL)).toHaveLength(2)
    expect(f.calls('/v1/account/auth/twitch/stepup')).toHaveLength(1)
    expect(f.stored()).toMatchObject({ kind: 'linked' })
  })

  it('signs nothing out when the check names a different Twitch account', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: stepUpNeeded, '/v1/account/auth/twitch/stepup': () => json(403, { error: 'identity_mismatch' }) } })
    const response = await f.signIn.signOutEverywhere('interactive')
    expect(response.everywhere).toBe('wrong_account')
    expect(f.calls(REVOKE_ALL)).toHaveLength(1)
    expect(f.stored()).toMatchObject({ kind: 'linked', token: 'c'.repeat(64) })
  })

  it.each([
    [404, { error: 'not_found' }, 'not_available'],
    // The service answered: an outage, not the connection.
    [503, { error: 'request_unavailable' }, 'unavailable'],
    [500, null, 'unavailable'],
    [400, { error: 'invalid_request' }, 'unavailable'],
  ] as const)('keeps this extension signed in on %i', async (status, body, everywhere) => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: () => json(status, body) } })
    const response = await f.signIn.signOutEverywhere()
    expect(response.everywhere).toBe(everywhere)
    expect(response.account).toMatchObject({ state: 'linked' })
    expect(f.stored()).toMatchObject({ kind: 'linked', token: 'c'.repeat(64) })
    expect(f.calls('/v1/account/auth/twitch/start-device')).toHaveLength(0)
    expect(f.meta()).toBeNull()
  })

  it('passes a rate limit through with its wait', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: () => json(429, { error: 'try_later' }, { 'Retry-After': '900' }) } })
    const response = await f.signIn.signOutEverywhere()
    expect(response).toMatchObject({ everywhere: 'try_later', retryAfterSeconds: 900 })
    expect(f.stored()).toMatchObject({ kind: 'linked' })
  })

  it('reports a network failure as unconfirmed and keeps the sign-in', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: () => { throw new TypeError('Failed to fetch') } } })
    expect((await f.signIn.signOutEverywhere()).everywhere).toBe('failed')
    expect(f.stored()).toMatchObject({ kind: 'linked' })
  })

  it('reports a Twitch check from a click that did not finish as step_up_failed, without a retry', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: stepUpNeeded, '/v1/account/auth/twitch/stepup': () => json(400, { error: 'flow_expired' }) } })
    const response = await f.signIn.signOutEverywhere('interactive')
    expect(response.everywhere).toBe('step_up_failed')
    expect(f.calls(REVOKE_ALL)).toHaveLength(1)
    expect(f.stored()).toMatchObject({ kind: 'linked', token: 'c'.repeat(64) })
  })

  it('reports an unavailable step-up service as unavailable, without a retry', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: stepUpNeeded, '/v1/account/auth/twitch/stepup': () => json(503, { error: 'request_unavailable' }) } })
    const response = await f.signIn.signOutEverywhere('interactive')
    expect(response.everywhere).toBe('unavailable')
    expect(f.calls(REVOKE_ALL)).toHaveLength(1)
    expect(f.stored()).toMatchObject({ kind: 'linked' })
  })

  it('answers busy while another Twitch sign-in is open, and sends nothing', async () => {
    let release!: () => void
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: done }, launch: () => new Promise(resolve => { release = () => resolve(undefined) }) })
    const pending = f.signIn.stepUp('interactive')
    await vi.waitFor(() => expect(f.launch).toHaveBeenCalled())
    expect((await f.signIn.signOutEverywhere()).everywhere).toBe('busy')
    expect(f.calls(REVOKE_ALL)).toHaveLength(0)
    release()
    await pending
  })

  it('treats a refused bearer as an ended sign-in', async () => {
    const f = fixture({ stored: linkedRecord, routes: { [REVOKE_ALL]: () => json(401, { error: 'sign_in_required' }) } })
    const response = await f.signIn.signOutEverywhere()
    expect(response.everywhere).toBe('sign_in_required')
    expect(f.stored()).toEqual({ kind: 'relink_required' })
  })

  it('needs a signed-in extension and the build flag', async () => {
    const signedOut = fixture()
    expect((await signedOut.signIn.signOutEverywhere()).everywhere).toBe('sign_in_required')
    expect(signedOut.fetchMock).not.toHaveBeenCalled()
    const off = fixture({ stored: linkedRecord, ports: { enabled: false } })
    expect((await off.signIn.signOutEverywhere()).everywhere).toBe('disabled')
    expect(off.fetchMock).not.toHaveBeenCalled()
    expect(off.stored()).toMatchObject({ kind: 'linked' })
  })

  it('the coordinator forgets only the account that was signed out everywhere', async () => {
    let stored: unknown = linkedRecord
    const request = vi.fn(async () => ({ status: 204, body: null }))
    const c = new SupporterAccountCoordinator({ read: async () => stored, write: async next => { stored = next }, request })
    expect(await c.forgetSignedOutEverywhere('44444444-4444-4444-8444-444444444444')).toMatchObject({ state: 'linked', accountId: ACCOUNT_ID })
    expect(stored).toMatchObject({ kind: 'linked' })
    expect(await c.forgetSignedOutEverywhere(ACCOUNT_ID)).toEqual({ state: 'signed_out' })
    expect(stored).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })
})

describe('Download and delete in the extension (account route A)', () => {
  const EXPORT = '/v1/account/export'
  const DELETE = '/v1/account/delete'
  // The follow-up after a lost answer is HEAD on the export route, mounted exactly when delete is.
  const FOLLOW_UP = EXPORT
  /** HEAD with a bearer: 204 after the bearer check alone. */
  const alive = () => new Response(null, { status: 204 })
  const START = '/v1/account/auth/twitch/start-device'
  const STEP_UP = '/v1/account/auth/twitch/stepup'
  const TOKEN = 'c'.repeat(64)
  const stepUpNeeded = () => json(403, { error: 'recent_auth_required' })
  const deleteGrant = () => json(200, { status: 'step_up_granted', purpose: 'delete', expiresAt: future(0.007) })
  const deleted = () => json(200, { status: 'deleted' })
  const doc = { schemaVersion: 1, exportedAt: future(0), account: { id: ACCOUNT_ID }, devices: [], bookmarks: [{ id: 'b1', label: 'clutch' }], history: [], billing: null }
  /** Answers from a queue, the last answer repeating. */
  const answers = (...queue: Array<() => Response>): Route => () => (queue.length > 1 ? queue.shift()! : queue[0])()
  const on = (routes: Record<string, Route>, extra: Parameters<typeof fixture>[0] = {}) =>
    fixture({ stored: linkedRecord, ...extra, routes, ports: { selfService: true, ...extra.ports } })
  const headers = (init: RequestInit | undefined) => init!.headers as Record<string, string>

  it('is off unless the build switch and Twitch sign-in are both on, and then sends nothing', async () => {
    for (const ports of [{}, { selfService: false }, { selfService: true, enabled: false }] as Array<Partial<TwitchSignInPorts>>) {
      const f = fixture({ stored: linkedRecord, routes: { [EXPORT]: () => json(200, doc), [DELETE]: deleted }, ports })
      expect((await f.signIn.exportAccount()).accountExport).toBe('disabled')
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('disabled')
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('disabled')
      expect(f.fetchMock).not.toHaveBeenCalled()
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    }
  })

  describe('Download', () => {
    it('reads the export as a GET with the device bearer and hands this account\'s document to the page', async () => {
      const f = on({ [EXPORT]: () => json(200, doc) })
      const response = await f.signIn.exportAccount()
      expect(response.accountExport).toBe('exported')
      expect(response.exportData).toEqual(doc)
      const [, init] = f.calls(EXPORT)[0]
      expect(init).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store' })
      expect(init!.body).toBeUndefined()
      expect(headers(init)).toEqual({ Authorization: `Bearer ${TOKEN}` })
      expect(f.calls(START)).toHaveLength(0)
      expect(JSON.stringify(response)).not.toContain(TOKEN)
    })

    it('on recent_auth_required tries one silent Twitch check, then retries once', async () => {
      const f = on({ [EXPORT]: answers(stepUpNeeded, () => json(200, doc)) })
      expect((await f.signIn.exportAccount()).accountExport).toBe('exported')
      expect(f.calls(EXPORT)).toHaveLength(2)
      expect(f.bodyOf(START)).toEqual({ surface: 'chrome', purpose: 'stepup', mode: 'silent', forceVerify: false })
      expect(f.launch).toHaveBeenCalledWith(expect.objectContaining({ interactive: false }))
    })

    it('asks for a click when the silent check cannot finish; the click opens the Twitch window and retries once', async () => {
      const quiet = on({ [EXPORT]: stepUpNeeded }, { launch: async () => { throw new Error('User interaction required.') } })
      expect((await quiet.signIn.exportAccount()).accountExport).toBe('step_up_required')
      expect(quiet.calls(EXPORT)).toHaveLength(1)
      const click = on({ [EXPORT]: answers(stepUpNeeded, () => json(200, doc)) })
      expect((await click.signIn.exportAccount('interactive')).accountExport).toBe('exported')
      expect(click.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: true })
      expect(click.bodyOf(START)).toMatchObject({ purpose: 'stepup', mode: 'interactive' })
    })

    it('never loops: a refusal after a passed check asks again', async () => {
      const f = on({ [EXPORT]: stepUpNeeded })
      expect((await f.signIn.exportAccount('interactive')).accountExport).toBe('step_up_required')
      expect(f.calls(EXPORT)).toHaveLength(2)
      expect(f.calls(STEP_UP)).toHaveLength(1)
    })

    it('refuses an export that names another account or no schema', async () => {
      for (const body of [{ ...doc, account: { id: '44444444-4444-4444-8444-444444444444' } }, { ...doc, schemaVersion: undefined }, [doc], null]) {
        const f = on({ [EXPORT]: () => json(200, body) })
        const response = await f.signIn.exportAccount()
        expect(response.accountExport).toBe('unavailable')
        expect(response.exportData).toBeUndefined()
      }
    })

    it('drops an answer over the cap, by its declared length and by the bytes as they arrive', async () => {
      const declared = on({ [EXPORT]: () => json(200, doc, { 'Content-Length': String(EXPORT_MAX_BYTES + 1) }) })
      expect((await declared.signIn.exportAccount()).accountExport).toBe('too_large')
      const chunk = new Uint8Array(1 << 20).fill(0x20)
      let pulled = 0
      let cancelled = false
      const streamed = on({ [EXPORT]: () => new Response(new ReadableStream<Uint8Array>({
        pull: controller => { pulled++; controller.enqueue(chunk) },
        cancel: () => { cancelled = true },
      }), { status: 200 }) })
      const response = await streamed.signIn.exportAccount()
      expect(response.accountExport).toBe('too_large')
      expect(response.exportData).toBeUndefined()
      // Stopped one chunk past the cap, not at the end of an endless body.
      expect(pulled).toBeLessThanOrEqual(EXPORT_MAX_BYTES / chunk.byteLength + 2)
      expect(cancelled).toBe(true)
      expect(streamed.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it.each([
      [403, { error: 'browser_sign_in_required' }, {}, 'browser_sign_in_required'],
      [404, { error: 'not_found' }, {}, 'not_available'],
      [503, { error: 'billing_unavailable' }, {}, 'unavailable'],
      [500, null, {}, 'unavailable'],
    ] as const)('maps %i without a Twitch check, keeping the sign-in', async (status, body, extra, result) => {
      const f = on({ [EXPORT]: () => json(status, body, extra) })
      expect((await f.signIn.exportAccount()).accountExport).toBe(result)
      expect(f.calls(START)).toHaveLength(0)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it('passes a rate limit through with its wait, and a network failure as failed', async () => {
      const limited = on({ [EXPORT]: () => json(429, { error: 'try_later' }, { 'Retry-After': '120' }) })
      expect(await limited.signIn.exportAccount()).toMatchObject({ accountExport: 'try_later', retryAfterSeconds: 120 })
      const offline = on({ [EXPORT]: () => { throw new TypeError('Failed to fetch') } })
      expect((await offline.signIn.exportAccount()).accountExport).toBe('failed')
      expect(offline.stored()).toMatchObject({ kind: 'linked' })
    })

    it('treats a refused bearer as an ended sign-in, and needs a signed-in extension', async () => {
      const refused = on({ [EXPORT]: () => json(401, { error: 'sign_in_required' }) })
      expect((await refused.signIn.exportAccount()).accountExport).toBe('sign_in_required')
      expect(refused.stored()).toEqual({ kind: 'relink_required' })
      const signedOut = fixture({ ports: { selfService: true } })
      expect((await signedOut.signIn.exportAccount()).accountExport).toBe('sign_in_required')
      expect(signedOut.fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('Delete', () => {
    it('posts the phrase with the bearer, opens the delete-kind Twitch window with forced verify, retries once, and signs this browser out', async () => {
      const f = on({ [DELETE]: answers(stepUpNeeded, deleted), [STEP_UP]: deleteGrant }, { meta: { v: 1, firstInstallPending: true, signedOutByUser: false, serverRevoked: false } })
      const response = await f.signIn.deleteAccount()
      expect(response.accountDelete).toBe('deleted')
      expect(response.account).toEqual({ state: 'signed_out' })
      expect(f.calls(DELETE)).toHaveLength(2)
      const [, init] = f.calls(DELETE)[0]
      expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store' })
      expect(headers(init)).toEqual({ Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' })
      expect(f.bodyOf(DELETE)).toEqual({ confirm: 'delete my account' })
      expect(f.bodyOf(START)).toEqual({ surface: 'chrome', purpose: 'delete', mode: 'interactive', forceVerify: true })
      expect(f.launch).toHaveBeenCalledWith({ url: authorizeUrl(), interactive: true })
      expect(f.stored()).toBeNull()
      expect(f.meta()).toMatchObject({ signedOutByUser: true, firstInstallPending: false })
      expect(response.status.profile).toBeNull()
      // No disconnect request for a credential the server already deleted.
      expect(f.accountRequest).not.toHaveBeenCalled()
      expect(JSON.stringify(response)).not.toContain(TOKEN)
    })

    it('never runs a silent check, even on a first install', async () => {
      const f = on({ [DELETE]: answers(stepUpNeeded, deleted), [STEP_UP]: deleteGrant }, { meta: { v: 1, firstInstallPending: true, signedOutByUser: false, serverRevoked: false } })
      await f.signIn.deleteAccount()
      expect(f.launch.mock.calls.every(([details]) => details.interactive === true)).toBe(true)
      expect(f.calls(START).map((_, index) => f.bodyOf(START, index).mode)).toEqual(['interactive'])
    })

    it('refuses a Twitch check that does not come back as a delete check, and retries nothing', async () => {
      const f = on({ [DELETE]: stepUpNeeded })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('step_up_failed')
      expect(f.calls(DELETE)).toHaveLength(1)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it('reports a closed Twitch window as cancelled and a passed check the server still refuses as step_up_failed', async () => {
      const closed = on({ [DELETE]: stepUpNeeded, [STEP_UP]: deleteGrant }, { launch: async () => { throw new Error('The user did not approve access.') } })
      expect((await closed.signIn.deleteAccount()).accountDelete).toBe('cancelled')
      expect(closed.calls(DELETE)).toHaveLength(1)
      const refused = on({ [DELETE]: stepUpNeeded, [STEP_UP]: deleteGrant })
      expect((await refused.signIn.deleteAccount()).accountDelete).toBe('step_up_failed')
      expect(refused.calls(DELETE)).toHaveLength(2)
      expect(refused.calls(STEP_UP)).toHaveLength(1)
      expect(refused.stored()).toMatchObject({ kind: 'linked' })
    })

    it('opens nothing where the browser has no Twitch window', async () => {
      const f = on({ [DELETE]: stepUpNeeded }, { ports: { selfService: true, launchWebAuthFlow: undefined } })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('step_up_failed')
      expect(f.calls(START)).toHaveLength(0)
    })

    it('names a different Twitch account and deletes nothing', async () => {
      const f = on({ [DELETE]: stepUpNeeded, [STEP_UP]: () => json(403, { error: 'identity_mismatch' }) })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('wrong_account')
      expect(f.calls(DELETE)).toHaveLength(1)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it.each([
      [409, { error: 'billing_pending' }, { 'Retry-After': '60' }, { accountDelete: 'billing_pending', retryAfterSeconds: 60 }],
      [409, { error: 'subscription_active' }, {}, { accountDelete: 'subscription_active' }],
      [400, { error: 'confirmation_required' }, {}, { accountDelete: 'confirmation_required' }],
      [403, { error: 'browser_sign_in_required' }, {}, { accountDelete: 'browser_sign_in_required' }],
      [404, { error: 'not_found' }, {}, { accountDelete: 'not_available' }],
      [429, { error: 'try_later' }, { 'Retry-After': '300' }, { accountDelete: 'try_later', retryAfterSeconds: 300 }],
      [503, { error: 'request_unavailable' }, {}, { accountDelete: 'unavailable' }],
    ] as const)('keeps this extension signed in on %i %j', async (status, body, extra, expected) => {
      const f = on({ [DELETE]: () => json(status, body, extra) })
      expect(await f.signIn.deleteAccount()).toMatchObject(expected)
      expect(f.calls(FOLLOW_UP)).toHaveLength(0)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
      expect(f.meta()).toBeNull()
    })

    it('treats a refused bearer as an ended sign-in: the link clears', async () => {
      const f = on({ [DELETE]: () => json(401, { error: 'sign_in_required' }) })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('sign_in_required')
      expect(f.stored()).toEqual({ kind: 'relink_required' })
      expect(f.calls(FOLLOW_UP)).toHaveLength(0)
    })

    it.each([
      [() => json(401, { error: 'sign_in_required' }), 'deleted', null],
      [alive, 'kept', { kind: 'linked', token: TOKEN }],
      // Only the check's own 204 says kept: a 200 or a Twitch-check answer is not it,
      // and a server without the check answers 405.
      [() => json(200, doc), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => json(403, { error: 'recent_auth_required' }), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => json(405, { error: 'method_not_allowed' }), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => json(403, { error: 'origin_not_allowed' }), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => json(404, { error: 'not_found' }), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => json(503, { error: 'request_unavailable' }), 'unknown', { kind: 'linked', token: TOKEN }],
      [() => { throw new TypeError('Failed to fetch') }, 'unknown', { kind: 'linked', token: TOKEN }],
    ] as const)('when the answer is lost, one signed read decides (%#)', async (followUp, result, stored) => {
      // A timeout comes after 60 s, the settle window, so the delete has settled.
      let clock = 0
      const f = on({ [DELETE]: () => { clock += 60_000; throw new DOMException('The operation timed out.', 'TimeoutError') }, [FOLLOW_UP]: followUp }, { ports: { now: () => clock } })
      const response = await f.signIn.deleteAccount()
      expect(response.accountDelete).toBe(result)
      expect(f.calls(DELETE)).toHaveLength(1)
      expect(f.calls(FOLLOW_UP)).toHaveLength(1)
      expect(f.calls(FOLLOW_UP)[0][1]!.method).toBe('HEAD')
      expect(headers(f.calls(FOLLOW_UP)[0][1])).toEqual({ Authorization: `Bearer ${TOKEN}` })
      // A delete read off a refused sign-in is inferred, and says so.
      expect(response.accountDeleteInferred).toBe(result === 'deleted' ? true : undefined)
      if (stored === null) { expect(f.stored()).toBeNull(); expect(response.account).toEqual({ state: 'signed_out' }) }
      else expect(f.stored()).toMatchObject(stored)
    })

    it.each([
      [() => new Response('<html>502 Bad Gateway</html>', { status: 502 })],
      [() => json(504, null)],
    ])('a gateway 5xx without the server\'s error code is checked the same way (%#)', async gateway => {
      const f = on({ [DELETE]: gateway, [FOLLOW_UP]: () => json(401, { error: 'sign_in_required' }) })
      const response = await f.signIn.deleteAccount()
      expect(response.accountDelete).toBe('deleted')
      expect(response.accountDeleteInferred).toBe(true)
      expect(f.calls(FOLLOW_UP)).toHaveLength(1)
      expect(f.stored()).toBeNull()
    })

    it('an account that still answers right after a fast failure is not yet kept: Check again decides once the delete has settled', async () => {
      let clock = 0
      const f = on({ [DELETE]: () => { throw new TypeError('Failed to fetch') }, [FOLLOW_UP]: alive }, { ports: { now: () => clock } })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('unknown')
      clock += 59_000
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('unknown')
      clock += 1_000
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('kept')
      expect(f.calls(DELETE)).toHaveLength(1)
      expect(f.calls(FOLLOW_UP)).toHaveLength(3)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it('a gateway error with the account still answering at once is unknown, not kept', async () => {
      const f = on({ [DELETE]: () => json(502, null), [FOLLOW_UP]: alive }, { ports: { now: () => 0 } })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('unknown')
      expect(f.calls(FOLLOW_UP)).toHaveLength(1)
      expect(f.stored()).toMatchObject({ kind: 'linked', token: TOKEN })
    })

    it('a worker restarted mid-delete still waits for the delete to settle before saying kept', async () => {
      let clock = 0
      let mark: unknown = null
      const deleteMark = { read: async () => mark, write: async (value: unknown) => { mark = value } }
      const first = on({ [DELETE]: () => { throw new TypeError('Failed to fetch') }, [FOLLOW_UP]: alive }, { ports: { now: () => clock, deleteMark } })
      expect((await first.signIn.deleteAccount()).accountDelete).toBe('unknown')
      expect(mark).toEqual({ sentAt: 0 })
      // A new worker: nothing in memory, only the session mark.
      const restarted = on({ [FOLLOW_UP]: alive }, { ports: { now: () => clock, deleteMark } })
      clock = 30_000
      expect((await restarted.signIn.checkDeleted()).accountDelete).toBe('unknown')
      clock = 60_000
      expect((await restarted.signIn.checkDeleted()).accountDelete).toBe('kept')
      expect(restarted.calls(DELETE)).toHaveLength(0)
    })

    it('a check sent inside the window is unknown even when its answer comes back after it', async () => {
      let clock = 0
      let answeredAt: number | null = null
      const late: Route = () => { if (answeredAt !== null) clock = answeredAt; return alive() }
      const f = on({ [DELETE]: () => { throw new TypeError('Failed to fetch') }, [FOLLOW_UP]: late }, { ports: { now: () => clock } })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('unknown')
      // The server read the account at 59 s, while the delete may still have been running; the answer lands at 61 s.
      clock = 59_000
      answeredAt = 61_000
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('unknown')
      answeredAt = null
      clock = 60_000
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('kept')
    })

    it('a mark that cannot be read never says kept', async () => {
      const deleteMark = { read: async () => { throw new Error('storage closed') }, write: async () => {} }
      const f = on({ [FOLLOW_UP]: alive }, { ports: { now: () => 10_000_000, deleteMark } })
      expect((await f.signIn.checkDeleted()).accountDelete).toBe('unknown')
      // Without a mark at all, nothing was sent this session: an answering account is kept.
      const fresh = on({ [FOLLOW_UP]: alive }, { ports: { now: () => 10_000_000 } })
      expect((await fresh.signIn.checkDeleted()).accountDelete).toBe('kept')
    })

    it('the server\'s own deleted is not inferred', async () => {
      const response = await on({ [DELETE]: deleted }).signIn.deleteAccount()
      expect(response.accountDelete).toBe('deleted')
      expect(response.accountDeleteInferred).toBeUndefined()
    })

    it('a 200 that is not a delete is checked the same way, and Check again asks once more', async () => {
      const f = on({ [DELETE]: () => json(200, { status: 'queued' }), [FOLLOW_UP]: answers(() => json(503, null), () => json(401, { error: 'sign_in_required' })) })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('unknown')
      expect(f.stored()).toMatchObject({ kind: 'linked' })
      const again = await f.signIn.checkDeleted()
      expect(again.accountDelete).toBe('deleted')
      expect(f.calls(DELETE)).toHaveLength(1)
      expect(f.calls(FOLLOW_UP)).toHaveLength(2)
      expect(f.stored()).toBeNull()
    })

    it('a request never sent is not checked: it reports failed', async () => {
      const f = on({ [DELETE]: deleted }, { ports: { selfService: true, hosted: async () => false } })
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('failed')
      expect(f.fetchMock).not.toHaveBeenCalled()
      expect(f.stored()).toMatchObject({ kind: 'linked' })
    })

    it('when the answer is lost and the refresh before the read is refused, the account is gone and this browser forgets it', async () => {
      let clock = Date.parse('2026-12-01T12:00:00Z')
      let stored: unknown = { ...linkedRecord, expiresAt: new Date(clock + 100_000).toISOString() }
      const request = vi.fn(async (path: string) => path === '/v1/account/devices/refresh' ? { status: 401, body: { error: 'sign_in_required' } } : { status: 204, body: null })
      const account = new SupporterAccountCoordinator({ read: async () => stored, write: async next => { stored = next }, request, now: () => clock })
      // The delete waits 60 s; by then the token is inside its refresh window.
      const f = on({ [DELETE]: () => { clock += 60_000; throw new DOMException('The operation timed out.', 'TimeoutError') } }, { ports: { selfService: true, account } })
      const response = await f.signIn.deleteAccount()
      expect(response.accountDelete).toBe('deleted')
      expect(request).toHaveBeenCalledWith('/v1/account/devices/refresh', expect.anything())
      expect(f.calls(FOLLOW_UP)).toHaveLength(0)
      expect(stored).toBeNull()
      expect(response.account).toEqual({ state: 'signed_out' })
    })

    it('holds token refresh while the delete is on its way', async () => {
      let answer!: (response: Response) => void
      const f = on({ [DELETE]: () => new Promise<Response>(resolve => { answer = resolve }) })
      const pending = f.signIn.deleteAccount()
      await vi.waitFor(() => expect(f.calls(DELETE)).toHaveLength(1))
      let status: unknown = null
      void f.account.run('status').then(value => { status = value })
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(status).toBeNull()
      answer(json(409, { error: 'subscription_active' }))
      expect((await pending).accountDelete).toBe('subscription_active')
      await vi.waitFor(() => expect(status).toMatchObject({ state: 'linked' }))
    })

    it('answers busy while another Twitch sign-in is open, and sends nothing', async () => {
      let release!: () => void
      const f = on({ [DELETE]: deleted }, { launch: () => new Promise(resolve => { release = () => resolve(undefined) }) })
      const open = f.signIn.stepUp('interactive')
      await vi.waitFor(() => expect(f.launch).toHaveBeenCalled())
      expect((await f.signIn.deleteAccount()).accountDelete).toBe('busy')
      expect((await f.signIn.exportAccount()).accountExport).toBe('busy')
      expect(f.calls(DELETE)).toHaveLength(0)
      release()
      await open
    })
  })

  it('the coordinator forgets a credential the server refused, which names no identity', async () => {
    let stored: unknown = { kind: 'relink_required' }
    const request = vi.fn(async () => ({ status: 204, body: null }))
    const c = new SupporterAccountCoordinator({ read: async () => stored, write: async next => { stored = next }, request })
    expect(await c.forgetSignedOutEverywhere(ACCOUNT_ID)).toEqual({ state: 'signed_out' })
    expect(stored).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })
})
