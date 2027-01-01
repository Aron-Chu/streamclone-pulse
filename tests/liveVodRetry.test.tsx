// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { MomentFramesApi } from '../src/shared/momentFramesContract.ts'
import { useLiveVodId } from '../src/ui/momentPicture.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  vi.useRealTimers()
  globalThis.__pulseMomentFrames = undefined
})

it('asks for the live recording again until Twitch lists it, then stops', async () => {
  vi.useFakeTimers()
  globalThis.__pulseMomentFrames = { mount: () => () => {} } as unknown as MomentFramesApi
  const send = vi.mocked(sendBackgroundMessage)
  const answer = (vodId: string | null) => ({ type: 'DISCOVER_LIVE_VOD', result: vodId ? { vodId, streamId: 's1' } : null }) as never
  send.mockResolvedValueOnce(answer(null)).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(answer('123'))
  let vod: string | null = 'unset'
  function Probe() {
    vod = useLiveVodId('demo', 's1', true)
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  expect(vod).toBeNull()
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
  expect(send).toHaveBeenCalledTimes(2)
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
  expect(vod).toBe('123')
  await act(async () => { await vi.advanceTimersByTimeAsync(900_000) })
  expect(send).toHaveBeenCalledTimes(3)
  act(() => root.unmount())
})
