import { TWITCH_FOLLOWS_SCOPE, type FollowsError, type FollowsState, type FollowsStatus } from '../shared/twitchFollows.ts'

/**
 * Your Twitch follows, worker side (board widget-ideas ★T1).
 *
 * Connect opens Twitch's own sign-in window (identity.launchWebAuthFlow, the
 * implicit grant) with a random `state` it checks on the way back, and keeps
 * the token only when it carries exactly `user:read:follows` for this build's
 * Twitch app. The token is kept in the worker's private IndexedDB and is sent to Twitch
 * only: id.twitch.tv to validate and revoke it, api.twitch.tv to read follows.
 * Nothing here talks to StreamPulse.
 *
 * Twitch's rules: a token is validated when it is first used after the worker
 * starts and again every hour while it is in use. A 401 means Twitch ended it:
 * the token is deleted and the state becomes `ended` until Reconnect or
 * Disconnect. Disconnect revokes it at Twitch, then deletes it here.
 */

export interface FollowLive {
  login: string
  name: string
  category: string | null
  viewers: number
  /** When the stream went live (epoch ms), from Twitch's started_at. */
  startedAt: number | null
}

export interface FollowsPorts {
  /** This build's Twitch app (PULSE_TWITCH_FOLLOWS_CLIENT_ID); empty: no Connect anywhere. */
  clientId: string
  fetch: typeof fetch
  /** Absent where the browser has no identity API. */
  launchWebAuthFlow?: (details: { url: string; interactive: boolean }) => Promise<string | undefined>
  redirectUrl?: () => string
  /** The kept record, in the worker's private IndexedDB (TWITCH_FOLLOWS_KEY). */
  read: () => Promise<unknown>
  write: (value: KeptFollows | null) => Promise<void>
  now: () => number
  /** A fresh unguessable `state` for each Connect. */
  state: () => string
}

export type KeptFollows =
  | { v: 1; token: string; userId: string; login: string; checkedAt: number }
  | { v: 1; ended: true; login?: string }

/** Twitch asks apps to validate a token every hour while it is in use. */
export const VALIDATE_MS = 60 * 60_000
/** Live follows are asked for at most this often, however many tabs ask. */
export const FOLLOWS_MS = 2 * 60_000
/** 100 a page; past 5 pages (500 live follows) the rest are left out. */
const MAX_PAGES = 5
const TIMEOUT_MS = 8_000
const AUTHORIZE = 'https://id.twitch.tv/oauth2/authorize'
const VALIDATE = 'https://id.twitch.tv/oauth2/validate'
const REVOKE = 'https://id.twitch.tv/oauth2/revoke'
const HELIX = 'https://api.twitch.tv/helix'

const LOGIN = /^\w{1,25}$/
/** Twitch's own image host, and nothing that could end an attribute. */
const PICTURE = /^https:\/\/static-cdn\.jtvnw\.net\/[\w./%-]+$/
const TOKEN = /^[A-Za-z0-9_-]{8,256}$/
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, max: number): string | null => typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null

/** Exactly `user:read:follows`: a missing, wrong or extra scope is refused. */
export function exactScope(scopes: unknown): boolean {
  return Array.isArray(scopes) && scopes.length === 1 && scopes[0] === TWITCH_FOLLOWS_SCOPE
}

export function parseKeptFollows(value: unknown): KeptFollows | null {
  const r = record(value)
  if (r.v !== 1) return null
  if (r.ended === true) return typeof r.login === 'string' && LOGIN.test(r.login) ? { v: 1, ended: true, login: r.login } : { v: 1, ended: true }
  if (typeof r.token !== 'string' || !TOKEN.test(r.token) || typeof r.userId !== 'string' || !/^\d{1,20}$/.test(r.userId)) return null
  if (typeof r.login !== 'string' || !LOGIN.test(r.login) || typeof r.checkedAt !== 'number') return null
  return { v: 1, token: r.token, userId: r.userId, login: r.login, checkedAt: r.checkedAt }
}

/** One live stream from Helix, or null when it is not one. */
function liveStream(value: unknown): FollowLive | null {
  const r = record(value)
  const login = text(r.user_login, 25)?.toLowerCase()
  if (!login || !LOGIN.test(login) || typeof r.viewer_count !== 'number' || !Number.isFinite(r.viewer_count) || r.viewer_count < 0) return null
  const started = typeof r.started_at === 'string' ? Date.parse(r.started_at) : NaN
  return { login, name: text(r.user_name, 50) ?? login, category: text(r.game_name, 120), viewers: r.viewer_count, startedAt: Number.isFinite(started) ? started : null }
}

type Validated = { userId: string; login: string } | 'invalid' | 'mismatch'

export class TwitchFollows {
  /** Validated once after each worker start before the token is used. */
  private checked = false
  private checking: Promise<KeptFollows | null> | null = null
  private follows: { at: number; value: Promise<{ rows: FollowLive[]; total: number | null } | null> } | null = null
  private logins: { at: number; key: string; value: Promise<FollowLive[] | null> } | null = null

  /** Profile pictures by login, for as long as the worker runs; '' when Twitch gave none. */
  private pics = new Map<string, string>()

  constructor(private readonly ports: FollowsPorts) {}

  get enabled(): boolean {
    return !!this.ports.clientId
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    // No cookies and no StreamPulse host: the token goes to Twitch only, in a header.
    return this.ports.fetch(url, { ...init, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout?.(TIMEOUT_MS) })
  }

  private async validate(token: string): Promise<Validated> {
    const res = await this.request(VALIDATE, { headers: { Authorization: `OAuth ${token}` } })
    if (res.status === 401) return 'invalid'
    if (!res.ok) throw new Error(`validate ${res.status}`)
    const body = record(await res.json().catch(() => null))
    const login = text(body.login, 25)?.toLowerCase()
    const userId = text(body.user_id, 20)
    if (body.client_id !== this.ports.clientId || !exactScope(body.scopes) || !login || !LOGIN.test(login) || !userId || !/^\d+$/.test(userId)) return 'mismatch'
    return { userId, login }
  }

  private async revoke(token: string): Promise<void> {
    await this.request(REVOKE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.ports.clientId, token }).toString(),
    }).catch(() => undefined)
  }

  private forget(): void {
    this.follows = null
    this.logins = null
    this.pics.clear()
  }

  /** Twitch ended the token: delete it, keep only that it ended. */
  private async ended(login?: string): Promise<null> {
    this.forget()
    await this.ports.write(login ? { v: 1, ended: true, login } : { v: 1, ended: true })
    return null
  }

  /** The kept record, validated first when it is due (start, then hourly). A network failure keeps it. */
  private async kept(): Promise<KeptFollows | null> {
    const kept = parseKeptFollows(await this.ports.read().catch(() => null))
    if (!kept || 'ended' in kept) return kept
    const age = this.ports.now() - kept.checkedAt
    if (this.checked && age >= 0 && age < VALIDATE_MS) return kept
    this.checking ??= (async () => {
      try {
        const result = await this.validate(kept.token)
        if (result === 'invalid') return this.ended(kept.login)
        if (result === 'mismatch') {
          await this.revoke(kept.token)
          return this.ended(kept.login)
        }
        const next: KeptFollows = { v: 1, token: kept.token, userId: result.userId, login: result.login, checkedAt: this.ports.now() }
        await this.ports.write(next)
        this.checked = true
        return next
      } catch {
        return kept
      }
    })().finally(() => { this.checking = null })
    const next = await this.checking
    return next ?? parseKeptFollows(await this.ports.read().catch(() => null))
  }

  async status(): Promise<FollowsStatus> {
    if (!this.enabled) return { state: 'none' }
    const kept = await this.kept()
    if (!kept) return { state: 'off' }
    return 'ended' in kept ? (kept.login ? { state: 'ended', login: kept.login } : { state: 'ended' }) : { state: 'on', login: kept.login }
  }

  private async fail(error: FollowsError, token?: string): Promise<FollowsStatus> {
    if (token) await this.revoke(token)
    return { ...await this.status(), error }
  }

  /** Twitch's own sign-in window; the token is kept only after every check passes. */
  async connect(): Promise<FollowsStatus> {
    const { launchWebAuthFlow, redirectUrl } = this.ports
    if (!this.enabled) return { state: 'none' }
    if (!launchWebAuthFlow || !redirectUrl) return this.fail('unavailable')
    const redirect = redirectUrl()
    const state = this.ports.state()
    // force_verify: Twitch's approve page always shows, so a click the page steers
    // onto Connect can't turn follows back on unseen (as the badge's turn-on).
    const url = `${AUTHORIZE}?${new URLSearchParams({ client_id: this.ports.clientId, redirect_uri: redirect, response_type: 'token', scope: TWITCH_FOLLOWS_SCOPE, state, force_verify: 'true' })}`
    let back: string | undefined
    try {
      back = await launchWebAuthFlow({ url, interactive: true })
    } catch {
      return this.fail('cancelled')
    }
    if (!back || !back.startsWith(redirect)) return this.fail('cancelled')
    let answer: URLSearchParams
    try {
      answer = new URLSearchParams(new URL(back).hash.slice(1))
    } catch {
      return this.fail('invalid_response')
    }
    const token = answer.get('access_token') ?? ''
    // Another sign-in's answer, or one nobody asked for: never kept.
    if (answer.get('state') !== state) return this.fail('state_mismatch', TOKEN.test(token) ? token : undefined)
    if (answer.get('error') || !TOKEN.test(token)) return this.fail(answer.get('error') ? 'cancelled' : 'invalid_response')
    if (!exactScope((answer.get('scope') ?? '').split(' ').filter(Boolean))) return this.fail('scope_mismatch', token)
    let checked: Validated
    try {
      checked = await this.validate(token)
    } catch {
      return this.fail('unavailable', token)
    }
    if (checked === 'invalid') return this.fail('invalid_response')
    if (checked === 'mismatch') return this.fail('client_mismatch', token)
    this.forget()
    await this.ports.write({ v: 1, token, userId: checked.userId, login: checked.login, checkedAt: this.ports.now() })
    this.checked = true
    return { state: 'on', login: checked.login }
  }

  /** Revokes the token at Twitch, then deletes it here (an ended one is only forgotten). */
  async disconnect(): Promise<FollowsStatus> {
    const kept = parseKeptFollows(await this.ports.read().catch(() => null))
    if (kept && !('ended' in kept)) await this.revoke(kept.token)
    this.forget()
    this.checked = false
    await this.ports.write(null)
    return { state: this.enabled ? 'off' : 'none' }
  }

  private async token(): Promise<Extract<KeptFollows, { token: string }> | null> {
    if (!this.enabled) return null
    const kept = await this.kept()
    return kept && !('ended' in kept) ? kept : null
  }

  private async helix(path: string, kept: { token: string; login: string }): Promise<Record<string, unknown> | 'ended'> {
    const res = await this.request(`${HELIX}${path}`, { headers: { Authorization: `Bearer ${kept.token}`, 'Client-Id': this.ports.clientId } })
    if (res.status === 401) {
      await this.ended(kept.login)
      return 'ended'
    }
    if (!res.ok) throw new Error(`helix ${res.status}`)
    return record(await res.json())
  }

  /**
   * Every live follow (Get Followed Streams, 100 a page, a second request past
   * 100) and how many channels are followed in all; null when not connected
   * or Twitch ended the token. Shared for FOLLOWS_MS.
   */
  async liveFollows(): Promise<{ rows: FollowLive[]; total: number | null } | null> {
    const now = this.ports.now()
    if (this.follows && now - this.follows.at >= 0 && now - this.follows.at < FOLLOWS_MS) return this.follows.value
    const value = (async () => {
      const kept = await this.token()
      if (!kept) return null
      const user = encodeURIComponent(kept.userId)
      const total = this.helix(`/channels/followed?user_id=${user}&first=1`, kept).then(
        body => body === 'ended' ? null : typeof body.total === 'number' && body.total >= 0 ? body.total : null,
        () => null,
      )
      const rows: FollowLive[] = []
      let after = ''
      for (let page = 0; page < MAX_PAGES; page++) {
        const body = await this.helix(`/streams/followed?user_id=${user}&first=100${after ? `&after=${encodeURIComponent(after)}` : ''}`, kept)
        if (body === 'ended') return null
        for (const item of Array.isArray(body.data) ? body.data : []) {
          const row = liveStream(item)
          if (row && !rows.some(each => each.login === row.login)) rows.push(row)
        }
        after = text(record(body.pagination).cursor, 512) ?? ''
        if (!after) break
      }
      return { rows, total: await total }
    })()
    this.follows = { at: now, value }
    value.catch(() => { if (this.follows?.value === value) this.follows = null })
    return value
  }

  /** Which of `logins` are live, from Twitch (Get Streams, up to 100 names); null when not connected. */
  async liveLogins(logins: readonly string[]): Promise<FollowLive[] | null> {
    const wanted = logins.filter(login => LOGIN.test(login)).slice(0, 100)
    const key = wanted.join()
    const now = this.ports.now()
    if (this.logins && this.logins.key === key && now - this.logins.at >= 0 && now - this.logins.at < FOLLOWS_MS) return this.logins.value
    const value = (async () => {
      const kept = await this.token()
      if (!kept) return null
      if (!wanted.length) return []
      const body = await this.helix(`/streams?${wanted.map(login => `user_login=${encodeURIComponent(login)}`).join('&')}&first=100`, kept)
      if (body === 'ended') return null
      return (Array.isArray(body.data) ? body.data : []).map(liveStream).filter((row): row is FollowLive => !!row)
    })()
    this.logins = { at: now, key, value }
    value.catch(() => { if (this.logins?.value === value) this.logins = null })
    return value
  }

  /** Profile pictures of up to 100 channels (Get Users): the same token, no further permission. Each is asked for once. */
  async pictures(logins: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const wanted = logins.filter(login => LOGIN.test(login)).slice(0, 100)
    const missing = wanted.filter(login => !this.pics.has(login))
    const kept = missing.length ? await this.token() : null
    if (kept) {
      const body = await this.helix(`/users?${missing.map(login => `login=${encodeURIComponent(login)}`).join('&')}`, kept)
      if (body !== 'ended') {
        for (const login of missing) this.pics.set(login, '')
        for (const item of Array.isArray(body.data) ? body.data : []) {
          const user = record(item)
          const login = text(user.login, 25)?.toLowerCase()
          const pic = text(user.profile_image_url, 300)
          if (login && pic && missing.includes(login) && PICTURE.test(pic)) this.pics.set(login, pic.replace(/-300x300(?=\.\w+$)/, '-70x70'))
        }
      }
    }
    return new Map(wanted.flatMap(login => { const pic = this.pics.get(login); return pic ? [[login, pic]] : [] }))
  }

  /** For Your streamers: the state, and connected, the live follows, the added names Twitch says are live and the follow count. */
  async answer(added: readonly string[]): Promise<FollowsAnswer> {
    const { state } = await this.status()
    if (state !== 'on') return { state }
    const [follows, live] = await Promise.all([
      this.liveFollows().catch(() => undefined),
      this.liveLogins(added).catch(() => undefined),
    ])
    if (follows === null || live === null) return { state: (await this.status()).state }
    return follows ? { state, follows: follows.rows, total: follows.total, added: live } : { state, added: live }
  }
}

/** `follows` unset: Twitch could not be read this time, so Your streamers uses the hub for the names added. */
export interface FollowsAnswer {
  state: FollowsState
  follows?: FollowLive[]
  total?: number | null
  /** The names added that Twitch says are live; unset when that read failed. */
  added?: FollowLive[]
}
