import { describe, expect, it, vi } from 'vitest'
import { createPastVodsList } from '../src/background/pastVodsList.ts'
import type { PastVodRow } from '../src/shared/messages.ts'

const rows = [{ streamId: 's1' }] as unknown as PastVodRow[]

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('createPastVodsList', () => {
  it('sends one request when two callers ask for the same live stream at once', async () => {
    const pending = deferred<PastVodRow[]>()
    const fetchRows = vi.fn(() => pending.promise)
    const list = createPastVodsList(fetchRows)

    const chip = list('FixtureChan', { liveStreamId: 's1', isLive: true })
    const section = list('fixturechan', { liveStreamId: 's1', isLive: true })
    pending.resolve(rows)

    await expect(chip).resolves.toBe(rows)
    await expect(section).resolves.toBe(rows)
    expect(fetchRows).toHaveBeenCalledTimes(1)
  })

  it('answers from the cache until the rows are 5 minutes old', async () => {
    let clock = 1_000
    const fetchRows = vi.fn(async () => rows)
    const list = createPastVodsList(fetchRows, 5 * 60 * 1000, () => clock)

    await list('fixturechan')
    clock += 5 * 60 * 1000 - 1
    await list('fixturechan')
    expect(fetchRows).toHaveBeenCalledTimes(1)
    clock += 1
    await list('fixturechan')
    expect(fetchRows).toHaveBeenCalledTimes(2)
  })

  it('keeps live and offline lists apart', async () => {
    const fetchRows = vi.fn(async () => rows)
    const list = createPastVodsList(fetchRows)

    await Promise.all([list('fixturechan', { liveStreamId: 's1', isLive: true }), list('fixturechan')])
    expect(fetchRows).toHaveBeenCalledTimes(2)
    expect(fetchRows).toHaveBeenCalledWith('fixturechan', { liveStreamId: 's1', isLive: true })
    expect(fetchRows).toHaveBeenCalledWith('fixturechan', { liveStreamId: undefined, isLive: undefined })
  })

  it('shares a failure with every waiting caller, caches nothing, and asks again next time', async () => {
    const pending = deferred<PastVodRow[]>()
    const fetchRows = vi.fn(() => pending.promise)
    const list = createPastVodsList(fetchRows)

    const first = list('fixturechan')
    const second = list('fixturechan')
    pending.reject(new Error('past_vods_failed'))
    await expect(first).rejects.toThrow('past_vods_failed')
    await expect(second).rejects.toThrow('past_vods_failed')

    fetchRows.mockImplementation(async () => rows)
    await expect(list('fixturechan')).resolves.toBe(rows)
    expect(fetchRows).toHaveBeenCalledTimes(2)
  })
})
