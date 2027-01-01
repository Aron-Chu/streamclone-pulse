import { afterEach, describe, expect, it, vi } from 'vitest'
import { canTryLooks, LOOKS_TRIAL_KEY, startLooksTrial } from '../src/shared/supporterLooksTrial.ts'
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
const DAY = 86_400_000
describe('free looks until Supporter goes on sale', () => {
  it('needs one explicit press, stays on this installation and has no end date', async () => {
    const { set, saved } = setup()
    const read = () => supporterAppearanceReply(signedOut, paint, async () => 'etched', false)
    expect(await read()).toEqual({ type: 'SUPPORTER_APPEARANCE', validForMs: 0, finish: null })
    expect(set).not.toHaveBeenCalled()
    await Promise.all([startLooksTrial(), startLooksTrial()])
    expect(set).toHaveBeenCalledTimes(1)
    expect(saved).toEqual({ [LOOKS_TRIAL_KEY]: now })
    const on = { type: 'SUPPORTER_APPEARANCE', validForMs: 60000, perks: true, early: true, finish: 'etched', paint: await paint() }
    expect(await read()).toEqual(on)
    vi.setSystemTime(now + 400 * DAY)
    expect(await read()).toEqual(on)
    await startLooksTrial()
    expect(set).toHaveBeenCalledTimes(1)
  })
  it('gives the look back to anyone whose old 14 days had run out, and ends it once checkout opens', async () => {
    const { set } = setup(now - 20 * DAY)
    const none = { state: 'ready', status: 'none', checkoutEnabled: false, features: [] } as unknown as SupporterEntitlement
    expect((await supporterAppearanceReply(none, paint, async () => 'halo', false))).toMatchObject({ perks: true, early: true, finish: 'halo' })
    expect((await supporterAppearanceReply({ ...none, checkoutEnabled: true } as SupporterEntitlement, paint, async () => 'halo', false)).perks).toBeUndefined()
    expect(set).not.toHaveBeenCalled()
  })
  it('fails closed on unavailable storage and a failed write', async () => {
    const { set, get } = setup()
    get.mockRejectedValueOnce(new Error('unavailable'))
    expect((await supporterAppearanceReply(signedOut, paint, undefined, false)).perks).toBeUndefined()
    set.mockRejectedValueOnce(new Error('storage full'))
    await expect(startLooksTrial()).rejects.toThrow('storage full')
    expect((await supporterAppearanceReply(signedOut, paint, undefined, false)).perks).toBeUndefined()
  })
  it('does not report looks as on when the write did not stick', async () => {
    const { set } = setup()
    set.mockResolvedValueOnce(undefined)
    await expect(startLooksTrial()).rejects.toThrow('could not be confirmed')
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
