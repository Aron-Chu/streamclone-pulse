// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DEFAULT_CHART_LOOK, setChartLook } from '../src/shared/storage.ts'
import { saveChartLook, useChartLook } from '../src/ui/chartLook.ts'

vi.mock('../src/shared/storage.ts', async original => ({
  ...await original<typeof import('../src/shared/storage.ts')>(),
  setChartLook: vi.fn(),
}))

it('a late failed edit cannot replace a later save, even when both pending previews subsequently fail', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const Look = () => <span>{useChartLook().colours}</span>
  const reject: Array<() => void> = []
  const delayed = () => new Promise<void>((_, fail) => { reject.push(() => fail(new Error('synthetic quota'))) })
  const write = vi.mocked(setChartLook)
  const save = (colours: 'colorblind' | 'mono' | 'cash') => saveChartLook({ ...DEFAULT_CHART_LOOK, colours })
  try {
    await act(async () => root.render(<Look />))
    write.mockImplementationOnce(delayed).mockResolvedValueOnce(undefined).mockImplementation(delayed)
    await act(async () => {
      const first = save('colorblind')
      expect(await save('mono')).toBe(true)
      reject[0]!()
      await first
    })
    expect(host.textContent).toBe('mono')
    await act(async () => {
      const a = save('colorblind')
      const b = save('cash')
      reject[1]!()
      reject[2]!()
      await a
      expect(await b).toBe(false)
    })
    expect(host.textContent).toBe('mono')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
