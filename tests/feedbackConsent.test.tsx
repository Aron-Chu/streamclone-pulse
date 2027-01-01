// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FeedbackForm } from '../src/windowFrame/FeedbackForm.tsx'

const { policy, send } = vi.hoisted(() => ({
  policy: { NATIVE_FEEDBACK_ENABLED: false }, send: vi.fn(),
}))
vi.mock('../src/shared/feedbackPolicy.ts', () => policy)
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: send }))
vi.mock('../src/shared/releaseManifest.ts', () => ({ installedExtensionVersion: () => '0.3.1' }))

let root: Root
let host: HTMLElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  policy.NATIVE_FEEDBACK_ENABLED = false
  send.mockReset()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})
const submit = () => act(async () => {
  // Exercise the application-level checks independently of native validation.
  host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
})

it('copies only a requested draft and keeps the email and website URLs free of report data', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('blocked'))
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  act(() => root.render(<FeedbackForm initial="clips" />))
  const message = host.querySelector('textarea')!
  message.value = 'Synthetic message'
  await submit()
  expect(send).not.toHaveBeenCalled()
  expect(writeText).not.toHaveBeenCalled()
  expect(host.querySelector<HTMLInputElement>('input[name=area]')?.value).toBe('clips')
  expect([...host.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual([
    'https://streampulse.stream/feedback', 'https://streampulse.stream/status', 'mailto:feedback@streampulse.stream',
  ])
  const copy = host.querySelector<HTMLButtonElement>('button.copy')!
  await act(async () => copy.click())
  expect(writeText.mock.calls).toEqual([['Synthetic message']])
  expect(host.querySelector('[role=status]')?.textContent).toContain('Message copied')
  await act(async () => copy.click())
  expect(host.querySelector('[role=status]')?.textContent).toContain('Message selected')
  expect(message.selectionStart).toBe(0)
  expect(message.selectionEnd).toBe(message.value.length)
  expect(send).not.toHaveBeenCalled()
})

it('requires separate consent for the message and for a reply before sending and retains the ID on retry', async () => {
  policy.NATIVE_FEEDBACK_ENABLED = true
  send.mockResolvedValue({ type: 'FEEDBACK', result: 'unavailable' })
  act(() => root.render(<FeedbackForm initial="panel" />))
  const message = host.querySelector('textarea')!
  message.value = 'Synthetic message'
  await submit()
  expect(send).not.toHaveBeenCalled()
  const field = (selector: string) => host.querySelector<HTMLInputElement>(selector)!
  act(() => field('[name=messageConsent]').click())
  act(() => field('.contact input[type=checkbox]').click())
  field('[name=reply]').value = 'test@example.com'
  await submit()
  expect(send).not.toHaveBeenCalled()
  act(() => field('[name=replyConsent]').click())
  await submit()
  expect(host.querySelector('[role=alert]')?.textContent).toContain('unavailable')
  expect(message.value).toBe('Synthetic message')
  await submit()
  expect(send).toHaveBeenCalledTimes(2)
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1])
  expect(send.mock.calls[0][0].body).toEqual({
    area: 'panel', category: 'bug', id: expect.any(String), message: 'Synthetic message', reply: 'test@example.com',
  })
})
