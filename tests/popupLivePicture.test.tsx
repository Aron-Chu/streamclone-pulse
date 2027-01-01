// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LivePicture } from '../src/popup/LivePicture.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PREVIEW = 'https://static-cdn.jtvnw.net/previews-ttv/live_user_harborlight-160x90.jpg'

describe('popup live picture', () => {
  let root: Root
  let container: HTMLDivElement
  const fetchMock = vi.fn()
  const answer = (url: string, status = 200) => ({ ok: status < 400, url, blob: async () => new Blob(['x']) })
  const show = (login: string | null) => act(async () => { root.render(<LivePicture login={login} width={160} height={90} />) })
  const src = () => container.querySelector('img')?.getAttribute('src') ?? null

  beforeEach(() => {
    container = document.createElement('div')
    root = createRoot(container)
    vi.stubGlobal('fetch', fetchMock)
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => {
    act(() => root.unmount())
    fetchMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('shows the preview Twitch sends, asked for without cookies, and lets it go after', async () => {
    fetchMock.mockResolvedValue(answer(PREVIEW))
    await show('harborlight')
    expect(fetchMock).toHaveBeenCalledWith(PREVIEW, { credentials: 'omit' })
    expect(src()).toBe('blob:preview')
    await show(null)
    expect(src()).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
  })

  it('shows nothing for the "no preview" stand-in, an error or a bad login, so the photo under it stays', async () => {
    fetchMock.mockResolvedValue(answer('https://static-cdn.jtvnw.net/ttv-static/404_preview-160x90.jpg'))
    await show('harborlight')
    expect(src()).toBeNull()
    fetchMock.mockResolvedValue(answer(PREVIEW, 404))
    await show('mosskeeper')
    expect(src()).toBeNull()
    fetchMock.mockClear()
    await show('../evil')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses the address itself where the browser blocks the read, and goes if that fails to draw', async () => {
    fetchMock.mockRejectedValue(new TypeError('blocked'))
    await show('harborlight')
    expect(src()).toBe(PREVIEW)
    await act(async () => { container.querySelector('img')!.dispatchEvent(new Event('error')) })
    expect(src()).toBeNull()
  })
})
