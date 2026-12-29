// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { SupporterAccountState } from '../src/shared/supporterAccount.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Settings with and without the invited-tester device link (D20). Firefox
 * builds compile it out; Chrome, Edge and development builds keep it, in
 * Developer tools. Account & Supporter, the page buyers see, never starts one.
 * The pages are driven through every button they offer, so the check does not
 * depend on which button or wording leads to the link.
 */

const pending: SupporterAccountState = { state: 'pending', code: 'ABCDE-12345', expiresAt: new Date(Date.now() + 600_000).toISOString(), retryAfterSeconds: 5 }
const cleanups: Array<() => void> = []

// The first load compiles the settings pages. Do it here, not inside the first test's time limit.
beforeAll(async () => {
  await Promise.all([import('../src/options/SupporterJourney.tsx'), import('../src/options/DeveloperTools.tsx')])
}, 30_000)

async function settings(target: string, account: SupporterAccountState, page: 'supporter' | 'developer' = 'supporter', start: () => Promise<SupporterAccountState> = async () => pending) {
  vi.resetModules()
  vi.stubGlobal('__EXTENSION_TARGET__', target)
  const { SupporterJourney } = await import('../src/options/SupporterJourney.tsx')
  const { DeveloperTools } = await import('../src/options/DeveloperTools.tsx')
  const actions: string[] = []
  const sendMessage = vi.fn(async (message: { type: string; action?: string }) => {
    if (message.type === 'SUPPORTER_ACCOUNT') {
      actions.push(message.action ?? '')
      return { type: 'SUPPORTER_ACCOUNT', account: message.action === 'start' ? await start() : account }
    }
    if (message.type === 'SUPPORTER_ENTITLEMENT') return { type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'not_linked' } }
    if (message.type === 'SUPPORTER_BILLING') return { type: 'SUPPORTER_BILLING', billing: { state: 'fallback' } }
    return undefined
  })
  const opened = vi.fn(async (_: { url: string }) => ({}))
  vi.stubGlobal('chrome', {
    runtime: { sendMessage },
    tabs: { create: opened },
    storage: {
      local: { set: vi.fn(), get: vi.fn(async () => ({})) },
      sync: { set: vi.fn(), get: vi.fn(async () => ({})) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  })
  vi.stubGlobal('open', vi.fn())
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(page === 'supporter' ? <SupporterJourney /> : <DeveloperTools />))
  cleanups.push(() => { act(() => root.unmount()); host.remove() })

  /** Click each button once, including ones that appear after a click. */
  async function clickEveryButton() {
    const clicked = new Set<string>()
    for (let i = 0; i < 25; i++) {
      const next = [...host.querySelectorAll('button')].find(button => !clicked.has(button.textContent ?? ''))
      if (!next) return
      clicked.add(next.textContent ?? '')
      await act(async () => { next.click() })
    }
  }
  const links = () => [...host.querySelectorAll('a')].map(a => a.getAttribute('href') ?? '').concat(opened.mock.calls.map(([tab]) => tab.url))
  /** Click the one button with this name, once. */
  async function press(name: string) {
    const button = [...host.querySelectorAll('button')].find(candidate => candidate.textContent === name)
    if (!button) throw new Error(`No ${name} button`)
    await act(async () => { button.click() })
  }
  return { host, actions, links, clickEveryButton, press, opened }
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('settings without the device link (Firefox)', () => {
  it.each([
    ['supporter', 'signed_out'], ['supporter', 'relink_required'], ['supporter', 'expired'],
    ['developer', 'signed_out'], ['developer', 'relink_required'], ['developer', 'expired'],
  ] as const)('%s, %s: offers no way to start a device link, whatever is clicked', async (page, state) => {
    const view = await settings('firefox', { state }, page)
    expect(view.host.textContent, page).not.toContain('Connect tester account')
    expect(view.host.querySelector('[data-tester-account]'), page).toBeNull()
    await view.clickEveryButton()
    expect(view.actions, page).not.toContain('start')
    expect(view.links().filter(link => link.includes('link-device')), page).toEqual([])
  })

  it('never shows a link code or its page', async () => {
    for (const page of ['supporter', 'developer'] as const) {
      const view = await settings('firefox', pending, page)
      expect(view.host.textContent, page).not.toContain('ABCDE-12345')
      expect(view.links().filter(link => link.includes('link-device')), page).toEqual([])
    }
  })
})

describe('the offer never starts a device link: buyers never see it', () => {
  it.each(['cws', 'edge', 'development'])('%s: Account & Supporter starts none, whatever is clicked', async target => {
    const view = await settings(target, { state: 'signed_out' })
    expect(view.host.textContent).not.toContain('Connect tester account')
    await view.clickEveryButton()
    expect(view.actions).not.toContain('start')
    expect(view.links().filter(link => link.includes('link-device'))).toEqual([])
  })
})

describe('settings with the device link (Chrome, Edge, development)', () => {
  it.each(['cws', 'edge', 'development'])('%s: Developer tools starts a device link and opens its page', async target => {
    const view = await settings(target, { state: 'signed_out' }, 'developer')
    await view.press('Connect tester account')
    expect(view.actions).toContain('start')
    expect(view.links().some(link => link.includes('/account/link-device#code=ABCDE12345'))).toBe(true)
    expect(view.host.querySelector('[data-tester-account] [role="status"]')?.textContent).toBe('Finish on streampulse.stream. If it asks for a code, it is ABCDE-12345.')
    // It is never a purchase.
    expect(view.host.querySelector('[data-tester-account]')?.textContent).toContain('This is not a purchase.')
  })

  it('collapses repeated clicks into one link request', async () => {
    let release!: (value: SupporterAccountState) => void
    const view = await settings('cws', { state: 'signed_out' }, 'developer', () => new Promise(resolve => { release = resolve }))
    const button = [...view.host.querySelectorAll('button')].find(candidate => candidate.textContent === 'Connect tester account')!
    await act(async () => { button.click(); button.click(); button.click() })
    expect(view.actions.filter(action => action === 'start')).toHaveLength(1)
    await act(async () => release(pending))
    expect(view.opened).toHaveBeenCalledOnce()
  })

  it('shows a pending code with a way back, and a connected extension with nothing to start', async () => {
    const waiting = await settings('cws', pending, 'developer')
    expect(waiting.links().some(link => link.includes('/account/link-device#code=ABCDE12345'))).toBe(true)
    await waiting.press('Cancel')
    expect(waiting.actions).toContain('cancel')
    const linked = await settings('cws', { state: 'linked' } as SupporterAccountState, 'developer')
    expect(linked.host.querySelector('[data-tester-account]')?.textContent).toContain('This extension is connected.')
    expect([...linked.host.querySelectorAll('[data-tester-account] button')]).toHaveLength(0)
  })
})
