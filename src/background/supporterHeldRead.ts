import { ENTITLEMENT_MAX_CACHE_MS, ENTITLEMENT_PERKS_CACHE_LEAD_MS, SupporterAccountCoordinator } from './supporterAccount.ts'
import type { SupporterEntitlement } from '../shared/supporterAccount.ts'

type Ports = ConstructorParameters<typeof SupporterAccountCoordinator>[0]
type Ready = Extract<SupporterEntitlement, { state: 'ready' }>
/** A read held for one account, under the identity it was read with. */
type Held = { value: Ready; at: number; ttl: number; generation: number; accountId: string }
type Hold = {
  held: Held | null
  /** Bumped by every identity change. */
  identities: number
  /** Bumped by everything that drops the held read. */
  drops: number
  /** The last membership response's own cache window, as the worker's cache takes it. */
  window: number | null
  reading: Promise<unknown>
  refill: { generation: number; read: Promise<SupporterEntitlement> } | null
}

/**
 * How long a read answers the signal it wrote even when its own lifetime is
 * shorter (a perk still only within its own validity), so a server that asks
 * for an immediate re-check cannot start the read, signal, read loop again.
 */
const SIGNAL_ANSWER_MS = 5_000

/** The membership response's cache window, as the worker's cache reads it (60 s when it says none). */
function serverWindow(body: unknown, elapsedMs: number): number {
  const fields = body !== null && typeof body === 'object' ? body as Record<string, unknown> : {}
  const until = Date.parse(String(fields.cacheUntil)) - Date.parse(String(fields.serverTime)) - elapsedMs
  return Number.isFinite(until) ? until : 60_000
}

/** The worker cache's lifetime for this read: 40 s for perks, the server's window (at most 15 min) without. */
function heldMs(value: Ready, window: number | null): number {
  if (value.features.length) return Math.max(0, (value.validForMs ?? 0) - ENTITLEMENT_PERKS_CACHE_LEAD_MS)
  return Math.max(0, Math.min(ENTITLEMENT_MAX_CACHE_MS, window ?? 60_000))
}

/**
 * The account coordinator, holding its last membership read for pages that
 * answer the worker's change signal.
 *
 * The worker writes that signal when a read's answer differs from the one
 * before. A page that answered it with a network read of its own would write it
 * again whenever the server's answer moved on every read (a timestamp, say),
 * and never stop. So a page answers the signal with the read held here, and
 * only page open, Check again and each surface's own schedule read the network.
 *
 * A held read belongs to the account and identity it was read for, and lives
 * as long as the worker's own cache would keep it. A sign-out or other
 * identity change, a saved look, a badge change or a pre-purchase choice
 * drops it, and anything else (another account stored, a sign-out still
 * queued behind slower work) is answered the worker's usual way, in turn on
 * the account queue.
 */
export class HoldingSupporterAccount extends SupporterAccountCoordinator {
  private readonly hold: Hold
  private readonly clock: () => number

  constructor(ports: Ports) {
    const hold: Hold = { held: null, identities: 0, drops: 0, window: null, reading: Promise.resolve(), refill: null }
    const drop = () => { hold.held = null; hold.drops++ }
    super({
      ...ports,
      request: async (path, body, bearer) => {
        const started = performance.now()
        const result = await ports.request(path, body, bearer)
        if (path === '/v1/billing/supporter') hold.window = serverWindow(result.body, performance.now() - started)
        return result
      },
      identityChanged: async () => { hold.identities++; drop(); await ports.identityChanged?.() },
      projectionChanged: async () => { drop(); await ports.projectionChanged?.() },
    })
    this.hold = hold
    this.clock = ports.now ?? Date.now
  }

  /** Every membership read, whoever asked: a Twitch tab's, a page's or a payment check's. */
  override entitlement(): Promise<SupporterEntitlement> {
    const hold = this.hold
    const generation = this.identityGeneration
    const identities = hold.identities
    // The account stored now. Unless an identity change runs before the read
    // does (and is counted), it is the account the read is for.
    const account = this.localAccountId()
    const read = super.entitlement()
    // Runs as the read finishes, before anything queued after it starts.
    const finished = read.then(value => ({ value, at: this.clock(), drops: hold.drops, window: hold.window }))
    hold.reading = finished.then(async ({ value, at, drops, window }) => {
      const accountId = await account
      // Only an answer to keep (never a failure or "not linked"), for the
      // account and identity it was read with, and not dropped since.
      if (value.state !== 'ready' || !accountId || generation !== this.identityGeneration || identities !== hold.identities || drops !== hold.drops) return
      hold.held = { value, at, ttl: heldMs(value, window), generation, accountId }
    }).catch(() => undefined)
    return read
  }

  /** A pre-purchase choice changes the next answer, as it does for the worker's cache. */
  override setFinishIntent(...args: Parameters<SupporterAccountCoordinator['setFinishIntent']>): ReturnType<SupporterAccountCoordinator['setFinishIntent']> {
    const drop = () => { this.hold.held = null; this.hold.drops++ }
    drop()
    return super.setFinishIntent(...args).finally(drop)
  }

  /**
   * The answer for a page handling the change signal: the held read, aged like
   * the worker's cache, while this extension still holds the identity and
   * account it was read for. A read still running is waited for, since a
   * signal written during a read is answered by that read. Otherwise it is
   * the worker's usual cached read, in turn on the account queue, and every
   * page answering the same signal under the same identity shares it.
   */
  async heldEntitlement(): Promise<SupporterEntitlement> {
    const hold = this.hold
    await hold.reading
    const held = hold.held
    const age = held ? this.clock() - held.at : -1
    if (held && held.generation === this.identityGeneration && age >= 0 && (age < held.ttl || age < SIGNAL_ANSWER_MS)) {
      const value: Ready = { ...held.value, validForMs: Math.max(0, (held.value.validForMs ?? 0) - age) }
      if (!value.features.length || (value.validForMs ?? 0) > 0) {
        const accountId = await this.localAccountId()
        if (hold.held === held && held.generation === this.identityGeneration && accountId === held.accountId) return value
      }
    }
    const generation = this.identityGeneration
    if (hold.refill?.generation !== generation) {
      const refill = { generation, read: this.cachedEntitlement().finally(() => { if (hold.refill === refill) hold.refill = null }) }
      hold.refill = refill
    }
    return hold.refill!.read
  }
}
