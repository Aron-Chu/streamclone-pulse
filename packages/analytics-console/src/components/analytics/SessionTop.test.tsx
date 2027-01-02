// @vitest-environment jsdom

/** The top of a finished stream's page: the busiest minute's picture leads, or the numbers row keeps the minute. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VodFrame, VodFrameState } from '../../utils/vodFrames.ts'
import { BusiestInRow, SessionTop } from './SessionTop.tsx'

const motion = vi.hoisted(() => ({ on: true }))
const frames = vi.hoisted(() => ({ state: { loading: false, result: null } as unknown, asked: [] as unknown[][] }))
const fly = vi.hoisted(() => ({ flyPicture: vi.fn(() => () => {}) }))
vi.mock('../../hooks/useConsoleMotion.ts', () => ({ useConsoleMotion: () => ({ motionEnabled: motion.on }) }))
vi.mock('../../utils/flyPicture.ts', () => fly)
vi.mock('../../utils/vodFrames.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/vodFrames.ts')>(),
  useVodFrame: (...args: unknown[]) => { frames.asked.push(args); return frames.state as VodFrameState },
  loadVodFrame: vi.fn(() => Promise.resolve({ frame: null })),
  peekVodFrame: () => null,
}))

const frame = { sheetUrl: 'https://static-cdn.jtvnw.net/cf_vods/a/storyboards/1-high-0.jpg', cropX: 0, cropY: 0, width: 220, height: 124, intervalSec: 20 } as unknown as VodFrame
const minute = { offsetSeconds: 4920, when: '1h 22m in', chat: 1536, emote: null }

function page(props: Partial<Parameters<typeof SessionTop>[0]> = {}) {
  const onWatch = vi.fn()
  const view = render(
    <SessionTop lead pending={false} minute={minute} vodId="123" vodAlignSeconds={0} onWatch={onWatch} {...props}>
      <BusiestInRow minute={minute} onWatch={onWatch} />
    </SessionTop>,
  )
  return { ...view, onWatch }
}

beforeEach(() => {
  motion.on = true
  frames.state = { loading: false, result: { frame } }
  frames.asked = []
  fly.flyPicture.mockClear()
})
afterEach(cleanup)

describe('SessionTop', () => {
  it('leads with the picture, and says the busiest minute once', async () => {
    const { container } = page()
    await act(async () => {})
    expect(container.querySelector('[data-session-top="picture"] .ssp-pic-img')).not.toBeNull()
    expect(screen.getAllByText('Busiest minute')).toHaveLength(1)
    expect(container.querySelector('.ssp-pic')!.textContent).toContain('1h 22m in')
  })

  it.each([
    ['Twitch keeps no picture', {}, { loading: false, result: { frame: null, reason: 'x' } }],
    ['the stream is live or its read failed', { lead: false }, { loading: false, result: null }],
  ])('puts the minute back in the numbers row when %s', (_why, props, state) => {
    frames.state = state
    const { container } = page(props)
    expect(container.querySelector('.ssp-pic')).toBeNull()
    expect(container.querySelector('.ssp-top-in')!.textContent).toContain('1h 22m in')
  })

  it('holds the picture’s place while the stream is read, and asks for no picture yet', () => {
    frames.state = { loading: false, result: null }
    const { container } = page({ pending: true })
    expect(container.querySelector('.ssp-pic')!.getAttribute('data-session-top-picture')).toBe('loading')
    expect(screen.queryByRole('button')).toBeNull()
    expect(frames.asked.every(([vod]) => vod == null)).toBe(true)
  })

  it('Watch it opens the minute, and the picture flies only when motion is on', async () => {
    const { onWatch } = page()
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /Watch it/ }))
    expect(onWatch).toHaveBeenCalledTimes(1)
    expect(fly.flyPicture).toHaveBeenCalledTimes(1)
    cleanup()
    motion.on = false
    const calm = page()
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /Watch it/ }))
    expect(calm.onWatch).toHaveBeenCalledTimes(1)
    expect(fly.flyPicture).toHaveBeenCalledTimes(1)
  })
})
