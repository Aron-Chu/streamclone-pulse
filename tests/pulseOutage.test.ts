import { describe, expect, it } from 'vitest'
import {
  createPulseCoordinatorState,
  handleGetPulse,
  type PulseFetchDeps,
  type PulsePayload,
} from '../src/background/pulseGetCoordinator.ts'
import { computeLivePollDelayMs } from '../src/content/livePoll.ts'
import type { PulseCacheEntry } from '../src/shared/storage.ts'

const payload = { login: 'example', streamId: 's1', tracking: true, currentOffsetSeconds: 600, rollups: [] } as unknown as PulsePayload

/** A made-up backend and clock. `down` is what every request fails with, or null. */
function backend(down: string | null = 'pulse 503') {
  const world = { now: 1_000_000, down, requests: 0, broadcasts: 0, recent: null as PulseCacheEntry | null }
  const state = createPulseCoordinatorState()
  const deps: PulseFetchDeps = {
    now: () => world.now,
    getCached: async (_login, window) => (window === 'recent' ? world.recent : null),
    getCoverage: async () => null,
    fetchPulse: async () => {
      world.requests += 1
      return world.down
        ? { payload: null, coverageTier: null, error: world.down }
        : { payload, coverageTier: null }
    },
    onBroadcast: () => { world.broadcasts += 1 },
  }
  const ask = (args: Partial<Parameters<typeof handleGetPulse>[0]> = {}) =>
    handleGetPulse({ login: 'example', window: 'recent', ...args }, deps, state)
  return { world, ask, state }
}

describe('channel requests while the API fails', () => {
  it('answers other tabs and reloads from the failure just seen, without another request', async () => {
    const { world, ask } = backend()
    const first = await ask()
    for (let tab = 0; tab < 10; tab += 1) {
      world.now += 100
      const answer = await ask()
      expect(answer).toMatchObject({ payload: null, error: first.error, network: { syncFetches: 0 } })
    }
    expect(world.requests).toBe(1)
    // The answer goes to whoever asked; the other tabs are not told again.
    expect(world.broadcasts).toBe(1)
  })

  it('waits longer after each failure, up to a cap', async () => {
    const { world, ask } = backend()
    const askedAt: number[] = []
    // Ten impatient tabs' worth of asking: every second for four minutes.
    for (let second = 0; second < 240; second += 1) {
      const before = world.requests
      await ask()
      if (world.requests > before) askedAt.push(second)
      world.now += 1_000
    }
    const gaps = askedAt.slice(1).map((at, index) => at - askedAt[index])
    expect(gaps.slice(0, 3)).toEqual([5, 10, 20])
    expect(new Set(gaps.slice(2))).toEqual(new Set([20]))
  })

  it('never holds back a tab that polls alone', async () => {
    const shortest = Math.min(...[1, 2, 3, 9].map(failures => computeLivePollDelayMs(30_000, failures, () => 0)))
    const { world, ask } = backend()
    for (let poll = 1; poll <= 6; poll += 1) {
      await ask()
      expect(world.requests).toBe(poll)
      world.now += shortest
    }
  })

  it('applies to a refusal (4xx) too, so it is not asked for in a loop', async () => {
    const { world, ask } = backend('pulse 404')
    for (let i = 0; i < 20; i += 1) await ask()
    expect(world.requests).toBe(1)
  })

  it('finds a stream that appears seconds after a "not there" answer', async () => {
    const { world, ask } = backend('pulse 404')
    await ask()
    world.down = null
    world.now += 3_000
    expect((await ask()).payload).toBe(payload)
    expect(world.requests).toBe(2)
  })

  it('does not grow the wait for "not there", nor carry one into the next outage', async () => {
    const { world, ask } = backend()
    await ask()
    world.now += 5_000
    await ask()
    world.now += 10_000
    world.down = 'pulse 404'
    for (let asks = 3; asks <= 8; asks += 1) {
      await ask()
      expect(world.requests).toBe(asks)
      world.now += 1_000
    }
    world.down = 'pulse 503'
    await ask()
    world.now += 5_000
    await ask()
    expect(world.requests).toBe(10)
  })

  it('asks again exactly when each wait ends, and not a millisecond before', async () => {
    const { world, ask } = backend()
    await ask()
    for (const [index, wait] of [5_000, 10_000, 20_000, 20_000].entries()) {
      world.now += wait - 1
      await ask()
      expect(world.requests).toBe(index + 1)
      world.now += 1
      await ask()
      expect(world.requests).toBe(index + 2)
    }
  })

  it('keeps the waits of an outage that is still being asked about', async () => {
    const { world, ask } = backend()
    for (let poll = 1; poll <= 4; poll += 1) {
      await ask()
      // The longest a lone tab waits between polls.
      world.now += computeLivePollDelayMs(30_000, 50, () => 1)
    }
    await ask()
    world.now += 19_999
    await ask()
    expect(world.requests).toBe(5)
  })

  it('forgets channels nobody asks for any more', async () => {
    const { world, ask, state } = backend()
    for (let i = 0; i < 128; i += 1) await ask({ login: `gone${i}` })
    expect(state.coldFailures.size).toBe(128)
    world.now += 86_400_000
    world.down = null
    await ask({ login: 'healthy' })
    expect([state.coldFailures.size, state.lastRevalidateFailureAt.size, state.lastRevalidateAt.size]).toEqual([0, 0, 1])
  })

  it('lets a viewer Retry and a forced refresh through', async () => {
    const { world, ask } = backend()
    await ask()
    await ask({ fresh: true })
    await ask({ forceCoverage: true })
    expect(world.requests).toBe(3)
  })

  it('recovers with the first answer and forgets the failures', async () => {
    const { world, ask } = backend()
    await ask()
    world.now += 5_000
    await ask()
    world.now += 10_000
    world.down = null
    expect((await ask()).payload).toBe(payload)
    // The next failure starts from the short wait again.
    world.down = 'pulse 503'
    await ask()
    world.now += 5_000
    await ask()
    expect(world.requests).toBe(5)
  })

  it('keeps the recent chart for a full request that is waiting', async () => {
    const { world, ask } = backend()
    world.recent = { payload, fetchedAt: world.now, window: 'recent', streamId: 's1' }
    const full = { window: 'full', streamId: 's1', explicitFull: true } as const
    await ask(full)
    const second = await ask(full)
    expect(world.requests).toBe(1)
    expect(second).toMatchObject({ payload, error: 'pulse 503' })
  })

  it('keeps one channel or window failing from holding back another', async () => {
    const { world, ask } = backend()
    await ask()
    await ask({ login: 'other' })
    await ask({ window: 'full' })
    await ask({ streamId: 's2' })
    expect(world.requests).toBe(4)
    world.down = null
    // A channel that works is answered at once while the first still waits.
    expect((await ask({ login: 'healthy' })).payload).toBe(payload)
    expect((await ask()).payload).toBeNull()
  })
})

describe('the wait between polls after failures', () => {
  it('grows, stops at two minutes, and is spread by jitter', () => {
    const middle = [1, 2, 3, 4, 50].map(failures => computeLivePollDelayMs(30_000, failures, () => 0.5))
    expect(middle).toEqual([30_000, 60_000, 120_000, 120_000, 120_000])
    expect(computeLivePollDelayMs(30_000, 50, () => 0)).toBeLessThan(120_000)
    expect(computeLivePollDelayMs(30_000, 50, () => 1)).toBeGreaterThan(120_000)
  })
})
