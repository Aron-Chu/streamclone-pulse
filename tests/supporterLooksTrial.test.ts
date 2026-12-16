import { afterEach, describe, expect, it, vi } from 'vitest'
import { canTryLooks, LOOKS_TRIAL_KEY, LOOKS_TRIAL_MS, startLooksTrial, trialEnd } from '../src/shared/supporterLooksTrial.ts'
import { supporterAppearanceReply } from '../src/background/supporterAppearance.ts'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'

const now = 1_790_000_000_000
const signedOut = { state: 'not_linked' } as const
const paint = async () => ({ wave: 'smooth', sheen: 'sweep' } as const)
function setup(started?: unknown) {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const saved: Record<string, unknown> = started === undefined ? {} : { [LOOKS_TRIAL_KEY]: started }
  const set = vi.fn(async patch => { Object.assign(saved, patch) })
  const get = vi.fn(async () => ({ ...saved }))
  vi.stubGlobal('chrome', { storage: { local: { get, set } } })
  let queue = Promise.resolve()
  vi.stubGlobal('navigator', { locks: { request: (key: string, run: () => Promise<void>) => {
    expect(key).toBe(LOOKS_TRIAL_KEY)
    return queue = queue.then(run)
  } } })
  return { get, set, saved }
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
describe('fourteen-day looks trial', () => {
  it('requires explicit opt-in and grants only local appearance for exactly fourteen days', async () => {
    const { set, saved } = setup()
    const read = () => supporterAppearanceReply(signedOut, paint, async () => 'etched', false)
    expect(await read()).toEqual({ type: 'SUPPORTER_APPEARANCE', validForMs: 0, finish: null })
    expect(set).not.toHaveBeenCalled()
    const end = now + 1_209_600_000
    expect(await Promise.all([startLooksTrial(), startLooksTrial()])).toEqual([end, end])
    expect(set).toHaveBeenCalledTimes(1)
    expect(saved).toEqual({ [LOOKS_TRIAL_KEY]: now })
    expect(await read()).toEqual({ type: 'SUPPORTER_APPEARANCE', validForMs: 60000, perks: true, early: true, finish: 'etched', paint: await paint() })
    vi.setSystemTime(end - 370)
    expect((await read()).validForMs).toBe(370)
    vi.setSystemTime(end)
    expect(await read()).toEqual({ type: 'SUPPORTER_APPEARANCE', validForMs: 0, finish: null })
    expect(await startLooksTrial()).toBe(0)
    expect(set).toHaveBeenCalledTimes(1)
  })
  it('has one millisecond left just before expiry, never extends on a second press, and confirms writes', async () => {
    const { set, get } = setup(now)
    const end = now + LOOKS_TRIAL_MS
    vi.setSystemTime(end - 1)
    expect((await supporterAppearanceReply(signedOut, paint, undefined, false)).validForMs).toBe(1)
    expect(await startLooksTrial()).toBe(end)
    expect(set).not.toHaveBeenCalled()
    vi.setSystemTime(end)
    expect(trialEnd(now, end)).toBe(0)
    expect(await startLooksTrial()).toBe(0)
    get.mockResolvedValueOnce({}).mockResolvedValueOnce({})
    await expect(startLooksTrial()).rejects.toThrow('could not be confirmed')
  })

  it('fails closed on clock reversal, corruption, unavailable storage and a failed write', async () => {
    const { set, get } = setup()
    for (const started of [null, -2, 'today', NaN, Infinity, 3.5, now + 1, now - LOOKS_TRIAL_MS]) expect(trialEnd(started, now)).toBe(0)
    get.mockRejectedValueOnce(new Error('unavailable'))
    expect((await supporterAppearanceReply(signedOut, paint, undefined, false)).perks).toBeUndefined()
    set.mockRejectedValueOnce(new Error('storage full'))
    await expect(startLooksTrial()).rejects.toThrow('storage full')
    expect((await supporterAppearanceReply(signedOut, paint, undefined, false)).perks).toBeUndefined()
  })
  it('never substitutes for membership, pending payment or an uncertain account', async () => {
    const { get } = setup(now)
    const paused = [
      { state: 'error' }, { state: 'unavailable', reason: 'temporarily_unavailable' },
      { state: 'unavailable', reason: 'environment_mismatch' },
      { state: 'ready', status: 'none', checkoutEnabled: true, features: [] },
      ...['pending','review','active','grace'].map(status => ({ state: 'ready', status, features: [] })),
    ] as SupporterEntitlement[]
    for (const state of paused) {
      expect(canTryLooks(state)).toBe(false)
      expect((await supporterAppearanceReply(state, paint, undefined, false)).perks).toBeUndefined()
    }
    const member = await supporterAppearanceReply({ state: 'ready', status: 'active', validForMs: 30000,
      features: ['supporter.banner.v1','supporter.finish.v1'] } as SupporterEntitlement, paint, undefined, false)
    expect(member.perks).toBe(true)
    expect(member.early).toBeUndefined()
    expect(member.tenure).toBeDefined()
    expect(get).not.toHaveBeenCalled()
  })
})
