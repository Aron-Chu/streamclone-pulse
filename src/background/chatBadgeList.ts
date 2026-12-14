import {
  CHAT_BADGE_LIST_PATH,
  CHAT_BADGE_MAX_BODY_BYTES,
  chatBadgeKeyEnvironment,
  isChatBadgeEntry,
  verifyChatBadgeList,
  type ChatBadgeDoc,
  type ChatBadgeEntry,
  type ChatBadgeEnvironment,
  type ChatBadgeKey,
  type ChatBadgeRejection,
  type ChatBadgesReply,
} from '../shared/chatBadges.ts'

/**
 * The Seen in chat list, worker side: download, verify, cache, serve.
 *
 * One GET of the whole public list, with no credentials, cookies, query string
 * or channel attached, so the download doesn't tell the server which chats
 * anyone opens. (Pulse itself still asks for the channel you open; that is a
 * separate feature, disclosed in Privacy.)
 * The list is refreshed about hourly, and only while a Twitch tab asks for it
 * (or, before any list exists, when a Twitch page loads). A list that fails
 * verification is never used; the previous one is kept until its own expiry.
 */

export const CHAT_BADGE_REFRESH_MS = 60 * 60_000
export const CHAT_BADGE_REFRESH_JITTER = 0.1
export const CHAT_BADGE_BACKOFF_MS = [15 * 60_000, 30 * 60_000, 60 * 60_000] as const
export const CHAT_BADGE_NOT_FOUND_MS = 6 * 60 * 60_000
/** Limit an optimistic opt-in if the published list never catches up. Opt-outs stay hidden. */
export const CHAT_BADGE_OWN_TTL_MS = 2 * 60 * 60_000
const FETCH_TIMEOUT_MS = 20_000

/** Your own entry, patched in (or out) locally the moment you turn Seen in chat on or off. */
export type ChatBadgeOwnOverlay =
  | { kind: 'on'; entry: ChatBadgeEntry; at: number }
  | { kind: 'off'; id?: string; login?: string; at: number }

export interface StoredChatBadgeList {
  v: 1
  text?: string
  etag?: string
  kid?: string
  nextAt: number
  failures: number
  /** Highest accepted seq per environment; survives a 404 so a rollback is still refused. */
  floor: Partial<Record<ChatBadgeEnvironment, number>>
  /**
   * A verified list has arrived, so the feature is live on the server. Cleared
   * by the 404 kill switch, and when the list expires after refreshes failed.
   */
  received: boolean
  own?: ChatBadgeOwnOverlay
}

export interface ChatBadgeListPorts {
  fetch: typeof fetch
  origin: string
  keys: () => readonly ChatBadgeKey[]
  environments: readonly ChatBadgeEnvironment[]
  subtle: SubtleCrypto | undefined
  now?: () => number
  random?: () => number
  read: () => Promise<unknown>
  write: (value: StoredChatBadgeList) => Promise<void>
  /** The viewer setting "Show Supporter crests in chat". Off: no downloads, nothing served. */
  enabled: () => Promise<boolean>
  /** What a decorating tab would show changed, or whether there is anything to show. */
  changed?: () => void
  /** A list was refused; the reason only, for opt-in diagnostics. */
  rejected?: (reason: ChatBadgeRejection) => void
}

const EMPTY: StoredChatBadgeList = { v: 1, nextAt: 0, failures: 0, floor: {}, received: false }
const ETAG = /^(W\/)?"[\x21\x23-\x7e]{1,128}"$/

/** Bound the decoded body even if the server omits or misstates Content-Length. */
async function readBoundedList(response: Response): Promise<Uint8Array | null> {
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      length += result.value.byteLength
      if (length > CHAT_BADGE_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(result.value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}

/**
 * The ETag an honest server sends for this exact list: "spb1-<env>-<seq>-<sha16>",
 * the first 16 hex characters of SHA-256 over the whole body (the backend's
 * badgeDocETag). The worker stores and echoes only this value, so a relay or
 * CDN can't tag an install with an ETag of its own and link its hourly requests.
 */
export async function expectedChatBadgeETag(doc: Pick<ChatBadgeDoc, 'env' | 'seq'>, text: string, subtle: SubtleCrypto | undefined): Promise<string | null> {
  if (!subtle) return null
  try {
    const digest = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(text)))
    let hex = ''
    for (const byte of digest.subarray(0, 8)) hex += byte.toString(16).padStart(2, '0')
    return `"spb1-${doc.env}-${doc.seq}-${hex}"`
  } catch {
    return null
  }
}

function parseStored(value: unknown): StoredChatBadgeList {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...EMPTY, floor: {} }
  const raw = value as Record<string, unknown>
  if (raw.v !== 1) return { ...EMPTY, floor: {} }
  const floor: StoredChatBadgeList['floor'] = {}
  const rawFloor = raw.floor && typeof raw.floor === 'object' ? raw.floor as Record<string, unknown> : {}
  for (const env of ['live', 'sandbox'] as const) if (Number.isSafeInteger(rawFloor[env])) floor[env] = rawFloor[env] as number
  const own = parseOwn(raw.own)
  return {
    v: 1,
    ...(typeof raw.text === 'string' ? { text: raw.text } : {}),
    ...(typeof raw.etag === 'string' && ETAG.test(raw.etag) ? { etag: raw.etag } : {}),
    ...(typeof raw.kid === 'string' ? { kid: raw.kid } : {}),
    nextAt: Number.isFinite(raw.nextAt) ? raw.nextAt as number : 0,
    failures: Number.isSafeInteger(raw.failures) ? Math.max(0, raw.failures as number) : 0,
    floor,
    received: raw.received === true,
    ...(own ? { own } : {}),
  }
}

function parseOwn(value: unknown): ChatBadgeOwnOverlay | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  if (!Number.isFinite(raw.at)) return undefined
  if (raw.kind === 'on' && isChatBadgeEntry(raw.entry)) return { kind: 'on', entry: raw.entry as ChatBadgeEntry, at: raw.at as number }
  if (raw.kind === 'off') return { kind: 'off', at: raw.at as number, ...(typeof raw.id === 'string' ? { id: raw.id } : {}), ...(typeof raw.login === 'string' ? { login: raw.login } : {}) }
  return undefined
}

export class ChatBadgeList {
  private stored: StoredChatBadgeList | null = null
  private doc: ChatBadgeDoc | null = null
  private loading: Promise<void> | null = null
  private inflight: Promise<void> | null = null
  private cachedView: { key: string; reply: Extract<ChatBadgesReply, { ver: string }> } | null = null

  constructor(private ports: ChatBadgeListPorts) {}

  private now(): number { return this.ports.now?.() ?? Date.now() }

  /** The tab's question. Never touches the network unless a refresh is due. */
  async ask(have?: string): Promise<ChatBadgesReply> {
    if (!await this.ports.enabled()) return { type: 'CHAT_BADGES', off: true }
    await this.load()
    if (!this.doc && this.due()) await this.refresh()
    else if (this.due()) void this.refresh()
    const view = this.view()
    if (!view) return { type: 'CHAT_BADGES', off: true }
    return have === view.ver ? { type: 'CHAT_BADGES', unchanged: true } : view
  }

  /** Whether a decorator should be registered: the setting is on and there is something to show. */
  async wanted(): Promise<boolean> {
    if (!await this.ports.enabled()) return false
    await this.load()
    return this.view() !== null
  }

  /** A Twitch page loaded: refresh if due, even when no decorator is registered. */
  async bootstrap(): Promise<void> {
    if (!await this.ports.enabled()) return
    await this.load()
    if (this.due()) await this.refresh()
  }

  /**
   * Your own name effect on the list in force, 0 for none: the signed entry
   * for the ID you last turned on with, else for your login. Turned off, or
   * not on the list, is none. The list is public; this only finds your row.
   */
  async ownEffect(login: string | undefined): Promise<number> {
    await this.load()
    const own = this.stored?.own
    const id = own?.kind === 'on' ? own.entry[0] : null
    const yours = (entry: ChatBadgeEntry) => id ? entry[0] === id : entry[1] === login
    // The view drops an expired list and applies your own on or off; only a signed entry carries an effect.
    if (!this.view()?.u.some(yours)) return 0
    return this.doc?.u.find(yours)?.[5] ?? 0
  }

  /**
   * `listReceived`: the feature is live here (a verified list arrived and no
   * kill switch since). `keysPinned`: this build can verify a list at all; a
   * build that pins no key must not offer publishing your Twitch ID.
   * `nameEffects`: someone on the list has a name effect.
   */
  async status(): Promise<{ listReceived: boolean; keysPinned: boolean; nameEffects: boolean }> {
    await this.load()
    const view = this.view()
    const keysPinned = this.keysPinned()
    const listReceived = keysPinned && this.stored?.received === true
    return { listReceived, keysPinned, nameEffects: listReceived && view?.u.some(entry => (entry[5] ?? 0) > 0) === true }
  }

  /** Whether this build pins a key for an environment it accepts lists from. */
  keysPinned(): boolean {
    return this.ports.keys().some(key => {
      const env = chatBadgeKeyEnvironment(key.kid)
      return env !== null && this.ports.environments.includes(env)
    })
  }

  /** The opt-in or opt-out response patches your own entry at once. */
  async patchOwn(own: ChatBadgeOwnOverlay | null): Promise<void> {
    await this.load()
    const stored = this.stored!
    // Each change gets a later stamp, so the version tabs compare always moves.
    if (own) stored.own = { ...own, at: Math.max(own.at, (stored.own?.at ?? 0) + 1) }
    else delete stored.own
    this.cachedView = null
    await this.persist()
    this.ports.changed?.()
  }

  async ownOverlay(): Promise<ChatBadgeOwnOverlay | undefined> {
    await this.load()
    return this.stored?.own
  }

  /** Single-flight network refresh. */
  refresh(): Promise<void> {
    if (!this.inflight) {
      this.inflight = this.fetchOnce().finally(() => { this.inflight = null })
    }
    return this.inflight
  }

  private due(): boolean {
    return this.now() >= (this.stored?.nextAt ?? 0)
  }

  private jittered(ms: number): number {
    const random = this.ports.random?.() ?? Math.random()
    return Math.round(ms * (1 - CHAT_BADGE_REFRESH_JITTER + 2 * CHAT_BADGE_REFRESH_JITTER * random))
  }

  private load(): Promise<void> {
    if (this.stored) return Promise.resolve()
    if (!this.loading) {
      this.loading = (async () => {
        let stored: StoredChatBadgeList
        try { stored = parseStored(await this.ports.read()) } catch { stored = { ...EMPTY, floor: {} } }
        // Re-verify on every worker wake: storage is trusted-only, but the keys a
        // new build pins may have changed, and the list may have expired.
        if (stored.text) {
          const result = await verifyChatBadgeList(stored.text, {
            keys: this.ports.keys(), environments: this.ports.environments, subtle: this.ports.subtle,
            minSeq: env => stored.floor[env] ?? 0, nowS: Math.floor(this.now() / 1000),
          })
          if (result.ok) this.doc = result.doc
          else { delete stored.text; delete stored.etag; delete stored.kid }
        }
        this.stored = stored
      })().finally(() => { this.loading = null })
    }
    return this.loading
  }

  private async persist(): Promise<void> {
    if (this.stored) await this.ports.write(this.stored).catch(() => undefined)
  }

  private dropDoc(): void {
    const stored = this.stored!
    this.doc = null
    delete stored.text
    delete stored.etag
    delete stored.kid
  }

  private view(): Extract<ChatBadgesReply, { ver: string }> | null {
    const stored = this.stored
    if (!stored) return null
    const nowMs = this.now()
    let dirty = false
    if (this.doc && this.doc.exp <= Math.floor(nowMs / 1000)) {
      // Past its expiry, every crest goes, even if no refresh succeeded. If
      // refreshes were tried and failed, stop calling the feature live too; a
      // list that merely wasn't asked for (no Twitch tab) doesn't count.
      this.dropDoc()
      if (stored.failures > 0) stored.received = false
      dirty = true
    }
    const ownBefore = stored.own
    if (ownBefore && this.doc && this.doc.iat * 1000 >= ownBefore.at) {
      // Only a signed list issued after the local action can confirm it. An
      // older list may describe the state before a quick off/on transition.
      const caughtUp = ownBefore.kind === 'on'
        ? this.doc.u.some(entry => ownBefore.entry.every((part, index) => entry[index] === part))
        : Boolean(ownBefore.id || ownBefore.login) && !this.doc.u.some(entry =>
          (ownBefore.id && entry[0] === ownBefore.id) || (ownBefore.login && entry[1] === ownBefore.login))
      if (caughtUp) { delete stored.own; dirty = true }
    }
    if (stored.own?.kind === 'on' && nowMs - stored.own.at > CHAT_BADGE_OWN_TTL_MS) {
      delete stored.own
      dirty = true
    }
    if (dirty) { void this.persist(); this.cachedView = null }
    const own = stored.own
    const doc = this.doc
    if (!doc && own?.kind !== 'on') return null
    const key = `${doc?.seq ?? 0}.${own?.at ?? 0}`
    if (this.cachedView?.key === key) return this.cachedView.reply
    let u: ChatBadgeEntry[] = doc ? doc.u : []
    if (own?.kind === 'on') u = [...u.filter(entry => entry[0] !== own.entry[0]), own.entry]
    else if (own?.kind === 'off') u = u.filter(entry => entry[0] !== own.id && entry[1] !== own.login)
    if (!u.length) { this.cachedView = null; return null }
    const exp = doc ? doc.exp : Math.floor((own!.at + CHAT_BADGE_OWN_TTL_MS) / 1000)
    const reply = { type: 'CHAT_BADGES' as const, ver: key, exp, u }
    this.cachedView = { key, reply }
    return reply
  }

  private backoff(retryAfterMs?: number): void {
    const stored = this.stored!
    const step = CHAT_BADGE_BACKOFF_MS[Math.min(stored.failures, CHAT_BADGE_BACKOFF_MS.length - 1)]
    stored.failures += 1
    stored.nextAt = this.now() + Math.max(step, Math.min(retryAfterMs ?? 0, 6 * 60 * 60_000))
  }

  private async fetchOnce(): Promise<void> {
    await this.load()
    const stored = this.stored!
    if (!await this.ports.enabled()) return
    const before = this.view()?.ver ?? null
    try {
      const headers: Record<string, string> = {}
      if (stored.etag && this.doc && stored.text && stored.etag === await expectedChatBadgeETag(this.doc, stored.text, this.ports.subtle)) {
        headers['If-None-Match'] = stored.etag
      }
      const response = await this.ports.fetch(`${this.ports.origin}${CHAT_BADGE_LIST_PATH}`, {
        method: 'GET', headers, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (response.status === 304 && this.doc) {
        stored.failures = 0
        stored.nextAt = this.now() + this.jittered(CHAT_BADGE_REFRESH_MS)
      } else if (response.status === 404) {
        // Feature off on the server (the kill switch): remove the published
        // list and any optimistic opt-in, unregister, and ask again in 6 h.
        // Keep a local opt-out so a stale list cannot restore it on restart.
        this.dropDoc()
        if (stored.own?.kind === 'on') delete stored.own
        stored.received = false
        stored.failures = 0
        stored.nextAt = this.now() + CHAT_BADGE_NOT_FOUND_MS
      } else if (response.status === 200) {
        const length = Number(response.headers.get('Content-Length'))
        if (Number.isFinite(length) && length > CHAT_BADGE_MAX_BODY_BYTES) {
          await response.body?.cancel().catch(() => undefined)
          this.ports.rejected?.('too_large')
          this.backoff()
        } else {
          const bytes = await readBoundedList(response)
          if (!bytes) {
            this.ports.rejected?.('too_large')
            this.backoff()
          } else {
            const result = await verifyChatBadgeList(bytes, {
              keys: this.ports.keys(), environments: this.ports.environments, subtle: this.ports.subtle,
              minSeq: env => stored.floor[env] ?? 0, nowS: Math.floor(this.now() / 1000),
            })
            if (result.ok) {
              this.doc = result.doc
              stored.text = result.text
              stored.kid = result.kid
              const etag = response.headers.get('ETag')
              if (etag && etag === await expectedChatBadgeETag(result.doc, result.text, this.ports.subtle)) stored.etag = etag
              else delete stored.etag
              stored.floor[result.doc.env] = result.doc.seq
              stored.received = true
              stored.failures = 0
              stored.nextAt = this.now() + this.jittered(CHAT_BADGE_REFRESH_MS)
            } else {
              this.ports.rejected?.(result.reason)
              this.backoff()
            }
          }
        }
      } else {
        const retry = response.headers.get('Retry-After')
        this.backoff(retry && /^\d{1,6}$/.test(retry) ? Number(retry) * 1000 : undefined)
      }
    } catch {
      this.backoff()
    }
    this.cachedView = null
    await this.persist()
    if ((this.view()?.ver ?? null) !== before) this.ports.changed?.()
  }
}
