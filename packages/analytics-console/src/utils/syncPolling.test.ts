import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getSyncStatus = vi.fn()
vi.mock('../api.ts', () => ({ getSyncStatus: (id: string) => getSyncStatus(id) }))

const { pollSyncUntilDone } = await import('./syncPolling.ts')

const running = (rollupsWritten: number) => ({ phase: 'chat_rollups', stale: false, rollupsWritten })

describe('pollSyncUntilDone', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getSyncStatus.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns on a terminal phase', async () => {
    getSyncStatus.mockResolvedValueOnce(running(1)).mockResolvedValueOnce({ phase: 'completed', stale: false })
    const updates: unknown[] = []
    const done = pollSyncUntilDone('s1', (s) => updates.push(s))
    await vi.advanceTimersByTimeAsync(2000)
    await expect(done).resolves.toMatchObject({ phase: 'completed' })
    expect(getSyncStatus).toHaveBeenCalledTimes(2)
    expect(updates).toHaveLength(2)
  })

  // A3-01 (site pass 12 Dec): a non-terminal phase used to keep a loop alive after its page moved on, and each
  // re-run of the resume effect stacked another one.
  it('stops at its next step once the caller has gone, and reports nothing after', async () => {
    let gone = false
    getSyncStatus.mockResolvedValue(running(1))
    const updates: unknown[] = []
    const progress = vi.fn()
    const done = pollSyncUntilDone('s1', (s) => updates.push(s), { onProgress: progress, isCancelled: () => gone })
    await vi.advanceTimersByTimeAsync(0)
    expect(getSyncStatus).toHaveBeenCalledTimes(1)
    gone = true
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(done).resolves.toMatchObject({ phase: 'chat_rollups' })
    expect(getSyncStatus).toHaveBeenCalledTimes(1)
    expect(updates).toHaveLength(1)
    expect(progress).toHaveBeenCalledTimes(1)
  })

  it('drops a status that lands after the caller has gone', async () => {
    let gone = false
    getSyncStatus.mockImplementation(async () => {
      gone = true
      return running(2)
    })
    const updates: unknown[] = []
    await expect(pollSyncUntilDone('s1', (s) => updates.push(s), { isCancelled: () => gone })).resolves.toMatchObject({ rollupsWritten: 2 })
    expect(updates).toHaveLength(0)
  })
})
