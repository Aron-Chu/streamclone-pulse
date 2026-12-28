// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupporterAccountSection } from '../src/options/SupporterAccountSection.tsx'
import { NOT_ON_SALE_LINE, renewalLine } from '../src/options/SupporterJourney.tsx'
import { SupporterCosmeticControls, TRYING_HERE_ONLY } from '../src/options/SupporterCosmeticControls.tsx'
import { injectHostStyles } from '../src/options/hostStyles.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import type { SupporterLook } from '../src/shared/supporterLook.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The server says Supporter is not on sale yet: the studio is try-only. */
const CLOSED: SupporterEntitlement = { state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: false }

/** The saved looks marked as on Twitch now. */
const onTwitch = (host: HTMLElement) => [...host.querySelectorAll('.pulse-supporter-look-tile [data-chip="equipped"]')].map(chip => {
  expect(chip.textContent).toContain('On Twitch now')
  return chip.closest('.pulse-supporter-look-tile')!.querySelector('input')!.value.replace('look-', '')
})
// The colours are picked through a look or in Fine-tune, and read from the studio.
const lookTile = (host: HTMLElement, name: string) => host.querySelector<HTMLInputElement>(`input[value="look-${name}"]`)!
const paintShown = (host: HTMLElement) => host.querySelector('[data-preview-finish]')?.getAttribute('data-preview-finish')
const named = (host: HTMLElement, name: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === name)!
const useButton = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('[data-supporter-use]')!
/** Fine-tune holds Motion, Cards, Title colour and the picture's own row; it is closed until asked for. */
const openFineTune = (host: HTMLElement) => act(async () => host.querySelector<HTMLButtonElement>('.pulse-supporter-fine-toggle')!.click())
const pick = (host: HTMLElement, value: string) => act(async () => host.querySelector<HTMLInputElement>(`input[value="${value}"]`)!.click())

// These Supporters wear Aurora and saved three looks: Aurora is their Glass look, Terrazzo is still in Halo, Impression, sunrise is Etched.
const SKY = { key: 'aurora', seed: 1, scrim: 40 } as const
const SAVED: SupporterLook[] = [
  { finish: 'glass', motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow', wallpaper: SKY },
  { finish: 'halo', motion: 'still', backdrop: true, intensity: 30, style: 'afterglow', wallpaper: { key: 'terrazzo', seed: 1, scrim: 40 } },
  { finish: 'etched', motion: 'drift', backdrop: true, intensity: 40, style: 'afterglow', wallpaper: { key: 'sunrise', seed: 1, scrim: 40 } },
]
const wearingSky = (runtime: Record<string, unknown>) => ({ runtime: { id: 'test-extension', ...runtime }, storage: {
  sync: { get: async (key: string) => (key === 'pulseWallpaper' ? { pulseWallpaper: SKY } : key === 'supporterLooks' ? { supporterLooks: SAVED } : {}), set: vi.fn(async () => undefined) },
  local: { get: async () => ({}), set: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
  onChanged: { addListener() {}, removeListener() {} },
} })

// Extension pages register the Afterglow renderer when they load (options.tsx), so nothing is injected.
beforeEach(() => { vi.stubGlobal('__pulseAfterglow', () => null) })

describe('equipping paint without losing keyboard focus', () => {
  it.each([false, true])('keeps focus while saving and respects a user moving elsewhere: %s', async moveElsewhere => {
    let finish!: (value: unknown) => void
    const sendMessage = vi.fn(() => new Promise(resolve => { finish = resolve }))
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div'), outside = document.createElement('button')
    document.body.append(host, outside)
    const root = createRoot(host)
    try {
      // Halo is worn over Aurora; the Aurora look is the same in Glass, so using it saves only the title colour.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={{ state: 'ready', status: 'active', supportPeriods: 2, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'halo' } }} />))
      const sky = lookTile(host, 'Aurora')
      await act(async () => sky.click())
      const equip = named(host, 'Use on Twitch')
      equip.focus()
      await act(async () => equip.click())
      expect(document.activeElement).toBe(equip)
      expect(equip.disabled).toBe(false)
      expect(equip.getAttribute('aria-busy')).toBe('true')
      await act(async () => equip.click())
      expect(sendMessage).toHaveBeenCalledTimes(1)
      if (moveElsewhere) outside.focus()
      await act(async () => finish({ type: 'SUPPORTER_COSMETICS', ok: true }))
      // The same button stays and says the look is on, so focus stays with it, unless the user moved on.
      expect(sky.checked).toBe(true)
      expect(document.activeElement).toBe(moveElsewhere ? outside : equip)
      expect(equip.isConnected).toBe(true)
      expect(equip.textContent).toBe('On Twitch now')
      expect(equip.getAttribute('aria-disabled')).toBe('true')
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Your look is on your Twitch panel.')
      expect(onTwitch(host)).toEqual(['Aurora'])
    } finally { act(() => root.unmount()); host.remove(); outside.remove(); vi.unstubAllGlobals() }
  })
})

describe('reverting a look without losing keyboard focus', () => {
  it('moves focus to the button beside it when Revert drops the draft', async () => {
    vi.stubGlobal('chrome', wearingSky({ sendMessage: vi.fn() }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls tenure="new" entitlement={{ state: 'ready', status: 'active', supportPeriods: 2, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }} />))
      await act(async () => lookTile(host, 'Terrazzo').click())
      const revert = named(host, 'Revert')
      revert.focus()
      await act(async () => revert.click())
      expect(named(host, 'Revert')).toBeUndefined()
      expect(named(host, 'Use on Twitch')).toBeUndefined()
      expect(lookTile(host, 'Aurora').checked).toBe(true)
      expect(paintShown(host)).toBe('glass')
      expect(document.activeElement).toBe(useButton(host))
      expect(useButton(host).textContent).toBe('On Twitch now')
    } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() }
  })
})

describe('supporter settings', () => {
  it('draws Your card, who sees what and your look without storage, network, or entitlement mutation', async () => {
    const write = vi.fn()
    const sendMessage = vi.fn().mockImplementation((message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT'
        ? Promise.resolve({ type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'not_linked' } })
        : Promise.resolve({ type: 'SUPPORTER_ACCOUNT', account: { state: 'signed_out' } }))
    vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: write }, sync: { get: async () => ({}), set: write }, onChanged: { addListener() {}, removeListener() {} } }, runtime: { sendMessage } })
    vi.stubGlobal('fetch', write)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      expect(host.querySelector('h2')?.textContent).toBe('Account & Supporter')
      // B (30 Nov): the subtitle promises no look on Twitch to someone who isn't a Supporter.
      expect(host.querySelector('.pulse-settings-workspace-heading p')?.textContent).toBe('Supporter looks and your StreamPulse account.')
      // One offer (Supporter board, 27 Dec): the title, what Supporter changes, and once that it isn't on sale. No price button.
      const offer = host.querySelector<HTMLElement>('.pulse-supporter-card')!
      expect(offer.dataset.supporterCard).toBe('offer')
      expect(offer.querySelector('.pulse-supporter-stage-title')?.textContent).toBe('Make Pulse yours')
      expect(offer.querySelector('.pulse-supporter-stage-lead')?.textContent).toBe(`Every number stays free. Supporter changes how it looks. ${NOT_ON_SALE_LINE}`)
      expect(offer.querySelector('.pulse-supporter-stage-status')?.textContent).toBe(NOT_ON_SALE_LINE)
      expect(host.textContent!.split('Not on sale yet').length - 1).toBe(1)
      expect(offer.querySelectorAll('button, canvas, img')).toHaveLength(0)
      const outline = [...host.querySelectorAll<HTMLElement>('h2, h3')].filter(heading => !heading.closest('[aria-hidden="true"]')).map(heading => `${heading.tagName} ${heading.textContent}`)
      // No Account box while it would be empty (no Twitch sign-in, nothing connected).
      expect(outline.slice(0, 2)).toEqual(['H2 Account & Supporter', 'H3 Make Pulse yours'])
      // One column: the offer, then the pictures with the one preview beside them; one line says who handles payments.
      const column = host.querySelector<HTMLElement>('.pulse-supporter-column')!
      expect([...column.children].map(child => child.getAttribute('data-supporter-card') ?? child.className)).toEqual(['offer', expect.stringContaining('pulse-supporter-studio')])
      expect(host.querySelector('[data-supporter-footline]')?.textContent).toBe('Privacy')
      expect(host.textContent).not.toContain('Not connected')
      // One filled button on the page, under the preview, with what pressing it means.
      const primary = [...host.querySelectorAll<HTMLButtonElement>('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')]
      expect(primary.map(button => button.textContent)).toEqual(['Use on Twitch'])
      expect(primary[0]!.closest('.pulse-wallpaper-aside')).not.toBeNull()
      expect(primary[0]!.disabled).toBe(false)
      expect([...host.querySelectorAll('.pulse-supporter-use-line')].map(line => line.textContent)).toEqual(['Free until Supporter goes on sale.'])
      // The one preview wears the start look: Swirling stars, a cyan title, the crest, and the sample's own numbers.
      expect(host.querySelectorAll('[data-supporter-preview]')).toHaveLength(1)
      const preview = host.querySelector<HTMLElement>('.pulse-wallpaper-aside [data-supporter-preview]')!
      expect(preview.dataset.supporterPreview).toBe('sample')
      expect(preview.closest('[data-supporter-wallpaper]')?.getAttribute('data-supporter-wallpaper')).toBe('swirl')
      expect(preview.getAttribute('aria-label')).toMatch(/^Sample preview of this look: your Pulse panel title in cyan and the .+ badge$/)
      expect(preview.querySelector<HTMLElement>('.pulse-paint')?.dataset.finish).toBe('glass')
      expect(preview.querySelector('.pulse-crest')).not.toBeNull()
      expect(preview.querySelectorAll('img, .pulse-banner-art')).toHaveLength(0)
      expect([...preview.querySelectorAll('.pulse-supporter-sample-metrics dt')].map(term => term.textContent)).toEqual(['Viewers', 'Chat/min', 'Emotes/min'])
      expect([...preview.querySelectorAll('.pulse-supporter-sample-metrics dd')].map(value => value.textContent)).toEqual(['29.9K', '198', '185'])
      expect(preview.style.getPropertyValue('--spk-fin')).toBe('#78dce8')
      // The journey stays in the page, hidden. This build has no Twitch sign-in, so Supporter is not on sale: no price row, no button.
      const journey = host.querySelector<HTMLElement>('.pulse-journey')!
      expect(journey.dataset.journeyState).toBe('signed-out')
      expect(journey.dataset.offerState).toBe('not-on-sale')
      expect(journey.closest('[hidden]')).not.toBeNull()
      expect(journey.textContent).toBe('')
      expect(host.querySelector('[data-offer-price], [data-offer-terms]')).toBeNull()
      expect(host.textContent).not.toMatch(/no account|saves a key|stripe email/i)
      // Account help lived in the Account box, which is not drawn here: the footline carries payments and the policies.
      expect(host.querySelector('.pulse-supporter-help')).toBeNull()
      expect(host.textContent).not.toMatch(/Restore my Supporter|website account|Connect this extension/)
      expect(host.querySelector('[data-afterglow-replay], [data-concept]')).toBeNull()
      expect(host.textContent).not.toContain('Concept · not built')
      // The pictures open on All with the start look's chosen; its finer controls wait behind Fine-tune.
      expect(host.querySelector('.pulse-supporter-studio [role="tab"][aria-selected="true"]')?.getAttribute('data-family')).toBe('all')
      expect(host.querySelector<HTMLInputElement>('.pulse-wallpaper-grid input[name="supporter-wallpaper"]:checked')?.value).toBe('wallpaper-swirl')
      expect(host.querySelector('.pulse-supporter-fine-toggle')?.getAttribute('aria-expanded')).toBe('false')
      expect(host.querySelector('.pulse-supporter-look, [data-supporter-tiles="looks"]')).toBeNull()
      expect([...host.querySelectorAll('.pulse-supporter-gets b')].map(item => item.textContent)).toEqual(['24 wallpapers', 'Matching title', 'Crest and name in chat'])
      // No signature emote anywhere, and the old badge preview is gone.
      expect(host.textContent).not.toMatch(/signature/i)
      expect(host.querySelector('.pulse-supporter-tenure-choices, .pulse-supporter-chat-preview')).toBeNull()

      // No storage write, no direct fetch: previewing and reading status are
      // both side-effect free, so a local edit cannot grant an entitlement.
      expect(write).not.toHaveBeenCalled()
      const sent = sendMessage.mock.calls.map(([message]) => message)
      expect(sent).toEqual([
        { type: 'SUPPORTER_ACCOUNT', action: 'status' },
        { type: 'SUPPORTER_ENTITLEMENT' },
        { type: 'SUPPORTER_BILLING', action: 'status' },
        // Reading the optional pre-purchase finish choice; no `finish` field, so no write.
        { type: 'SUPPORTER_FINISH_INTENT' },
      ])
      // Both are reads. Nothing here may carry an action that mutates billing.
      for (const message of sent) {
        expect(JSON.stringify(message)).not.toMatch(/checkout|portal|subscribe|equip/i)
      }
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('states a Supporter’s months and earned crest on the ladder, naming the connected account, without granting a badge', async () => {
    const sendMessage = vi.fn().mockImplementation((message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT'
        ? Promise.resolve({ type: 'SUPPORTER_ENTITLEMENT', entitlement: {
          state: 'ready', status: 'active', supportPeriods: 7, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'halo' },
        } })
        : message.type === 'SUPPORTER_ACCOUNT'
          ? Promise.resolve({ type: 'SUPPORTER_ACCOUNT', account: { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() } })
          : Promise.resolve(undefined))
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      const card = host.querySelector<HTMLElement>('.pulse-supporter-card')!
      expect(card.dataset.supporterCard).toBe('member')
      // The one preview wears a member's own look.
      expect(host.querySelector('[data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('own')
      // No pitch to a member.
      expect(host.querySelector('.pulse-supporter-gets, .pulse-supporter-stage-lead')).toBeNull()
      // The card says "You"; the Account row names the connected StreamPulse account, masked as the website shows it.
      const name = card.querySelector<HTMLElement>('.pulse-supporter-card-who strong')!
      expect(name.textContent).toBe('You')
      expect(host.textContent).toContain('Connected to this extension · ··1a1b2c')
      expect(card.querySelector('.pulse-supporter-card-avatar')?.getAttribute('data-identity')).toBe('pulse')
      // A plain name, one violet crest and the server's count of months.
      expect(name.querySelector('.pulse-paint, .pulse-crest')).toBeNull()
      expect(card.querySelector('.pulse-supporter-card-who svg.pulse-supporter-card-crest')).not.toBeNull()
      expect(card.querySelector('.pulse-supporter-card-who > div > span')?.textContent).toBe('Supporter for 7 months')
      // Their title colour is on the preview's title, as on the panel.
      expect(host.querySelector<HTMLElement>('[data-supporter-preview] .pulse-paint')?.dataset.finish).toBe('halo')
      expect(card.querySelector('.pulse-supporter-ladder')).toBeNull()
      // A paid-up member's footer is not the payment-issue warning.
      const journey = card.querySelector<HTMLElement>('.pulse-journey')!
      expect(journey.dataset.journeyState).toBe('active')
      expect(journey.dataset.offerState).toBe('member')
      expect(journey.hasAttribute('data-tone')).toBe(false)
      // No filled button for a member: billing is one link on the card, with no second door in the Account card.
      expect(journey.querySelectorAll('.pulse-journey-primary')).toHaveLength(0)
      expect(host.querySelector('[data-supporter-action="billing"]')?.textContent).toBe('Billing and receipts on Stripe ↗')
      expect(host.querySelector('[data-row="billing"]')).toBeNull()
      expect(host.textContent).not.toContain('Concept · not built')
      expect(host.textContent).not.toContain("US$4.99 a month")
      // An active member's pre-purchase choice is never read.
      expect(sendMessage.mock.calls.map(([message]) => message)).toEqual([{ type: 'SUPPORTER_ACCOUNT', action: 'status' }, { type: 'SUPPORTER_ENTITLEMENT' }, { type: 'SUPPORTER_BILLING', action: 'status' }])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  // The fourth value is the card's on-sale rule (checkout open to a Twitch account), which Your look follows.
  // The third is the look library's state; whatever the sales state, the card alone states it (round 2).
  it.each<[string, SupporterEntitlement | null, 'locked' | 'on' | 'pending', boolean?]>([
    ['on sale', { state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: true, accountKind: 'twitch' }, 'locked', true],
    ['open to an email account, so not on sale', { state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: true, accountKind: 'email' }, 'locked'],
    ['closed', { state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: false }, 'locked'],
    ['older server', { state: 'ready', status: 'none', supportPeriods: 0, features: [] }, 'locked'],
    ['failed', { state: 'error' }, 'locked'],
    ['unavailable', { state: 'unavailable', reason: 'temporarily_unavailable' }, 'locked'],
    ['member', { state: 'ready', status: 'active', supportPeriods: 1, features: ['supporter.banner.v1', 'supporter.finish.v1'], checkoutEnabled: true }, 'on'],
    ['pending', null, 'pending'],
  ])('keeps backdrop availability honest when %s without changing entitlement', async (_name, entitlement, perks, onSale) => {
    const sendMessage = vi.fn(async (_message: { type: string }) => undefined)
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={entitlement} onSale={onSale} />))
      expect(host.querySelector('[data-supporter-perk="backdrop"]')).toBeNull()
      expect(host.textContent).not.toMatch(/Supporter perk/)
      // The studio never says the sales line: the offer says it once.
      expect(host.textContent).not.toMatch(/on sale/i)
      expect(host.querySelector('[data-supporter-perks]')?.getAttribute('data-supporter-perks')).toBe(perks)
      if (entitlement === null) {
        expect(host.querySelector<HTMLFieldSetElement>('[data-supporter-perks="pending"] .pulse-wallpaper-grid')?.closest('fieldset')?.disabled ?? host.querySelectorAll('[data-supporter-perks="pending"] fieldset[disabled]').length > 0).toBe(true)
        expect(useButton(host).disabled).toBe(true)
        expect(host.textContent).toContain('Checking Supporter status…')
      }
      expect(sendMessage.mock.calls.map(([message]) => message)).not.toContainEqual(expect.objectContaining({ type: 'SUPPORTER_COSMETICS' }))
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('allows the internal supporter destination but rejects destination injection', () => {
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' })).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' })
    for (const field of ['url', 'path', 'target']) {
      expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'supporter', [field]: 'https://example.com' })).toBeNull()
    }
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'supporter?token=secret' })).toBeNull()
  })

  it('keeps expired Supporter cosmetics preview-only', async () => {
    const sendMessage = vi.fn()
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(
        <SupporterCosmeticControls
          entitlement={{
            state: 'ready',
            status: 'expired',
            supportPeriods: 24,
            features: ['supporter.banner.v1', 'supporter.finish.v1'],
            cosmetics: { enabled: true, finish: 'glass' },
            checkoutEnabled: true,
            accountKind: 'twitch',
          }}
          onSale
        />,
      ))
      // An expired member has nothing to put on Twitch. The try-on starts on the start look, which needs no choice;
      // with the card on sale, trying anything else offers the choice for when Supporter starts, never Use on Twitch.
      const actions = () => [...host.querySelectorAll('.pulse-supporter-use button')].map(button => button.textContent)
      expect(actions()).toEqual([])
      expect(host.textContent).not.toMatch(/Use on Twitch|On Twitch now/)
      await openFineTune(host)
      await act(async () => { host.querySelector<HTMLInputElement>('input[value="motion-still"]')!.click() })
      expect(actions()).toEqual(['Use this look when Supporter starts'])
      expect(host.textContent).toContain('Preview is free. Choose a look now and it applies when your Supporter membership starts.')
      await pick(host, 'halo')
      expect(paintShown(host)).toBe('halo')
      expect(actions()).toEqual(['Use this look when Supporter starts'])
      expect(host.textContent).not.toMatch(/Use on Twitch/)
      // Only a read of the optional saved choice; never a save.
      expect(sendMessage.mock.calls).toEqual([[{ type: 'SUPPORTER_FINISH_INTENT' }]])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('tries every closed-state cosmetic locally, starting on the start look, without any writes or new worker calls', async () => {
    const sendMessage = vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_FINISH_INTENT' ? { type: 'SUPPORTER_FINISH_INTENT', ok: true, finish: null } : undefined)
    const write = vi.fn()
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage }, storage: { sync: { get: vi.fn(async () => ({ supporterPaintStyle: { wave: 'ripple', sheen: 'glint' }, pulseBanner: { mode: 'off', intensity: 20, title: '' } })), set: write }, local: { get: async () => ({}), set: write }, onChanged: { addListener() {}, removeListener() {} } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const checked = (name: string) => [...host.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)].map(input => input.value)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={CLOSED} tenure="new" />))
      expect(host.textContent).toContain(TRYING_HERE_ONLY)
      await openFineTune(host)
      // A visitor starts on the start look, not on what this profile saved: a cyan title in Calm over Swirling stars.
      expect(checked('supporter-wallpaper')).toEqual(['wallpaper-swirl'])
      expect(checked('supporter-title-colour')).toEqual(['follow'])
      expect(paintShown(host)).toBe('glass')
      expect(checked('supporter-motion')).toEqual(['motion-shimmer'])
      // The header light is a member's own control.
      expect(host.querySelector('.pulse-supporter-backdrop, .pulse-supporter-intensity')).toBeNull()
      const callsBeforeTry = sendMessage.mock.calls.length
      await pick(host, 'halo')
      await pick(host, 'motion-still')
      const paint = host.querySelector('.pulse-supporter-preview .pulse-paint')
      expect(paint?.getAttribute('data-finish')).toBe('halo')
      expect(paint?.getAttribute('data-wave')).toBe('smooth')
      expect(paint?.getAttribute('data-sheen')).toBe('none')
      await pick(host, 'wallpaper-aurora')
      expect(host.querySelector('.pulse-wallpaper-preview')?.getAttribute('data-supporter-wallpaper')).toBe('aurora')
      await pick(host, 'glass')
      expect(paintShown(host)).toBe('glass')
      expect(host.querySelectorAll('.pulse-supporter-use button')).toHaveLength(0)
      expect(host.textContent).not.toMatch(/Save for when|Saved for when|Preview is free|Use on Twitch|Save look/)
      expect(sendMessage).toHaveBeenCalledTimes(callsBeforeTry)
      // The look itself is never written: only that the title colour was picked by hand, so the next picture leaves it.
      expect(new Set(write.mock.calls.map(([items]) => JSON.stringify(items)))).toEqual(new Set(['{"pulseWallpaperPaintFollows":false}']))
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('shows a closed earlier choice until its real expiry and removes it through the existing worker action', async () => {
    const now = Date.parse('2026-10-26T12:00:00Z')
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const setAt = Date.parse('2026-10-22T12:00:00Z')
    const sendMessage = vi.fn(async (message: { type: string; finish?: string | null }) => ({ type: 'SUPPORTER_FINISH_INTENT', finish: message.finish === null ? null : 'halo', ...(message.finish === null ? {} : { setAt }) }))
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={{ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: false }} />))
      expect(host.querySelector('[data-supporter-finish-intent]')?.textContent).toBe('Saved earlier: a rose title, until Oct 29. Remove')
      expect(host.textContent).not.toContain('Clear choice')
      await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Remove')!.click() })
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
      expect(host.querySelector('[data-supporter-finish-intent]')).toBeNull()
    } finally {
      act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals()
    }
  })

  it('does not present an expired earlier choice as still saved', async () => {
    const sendMessage = vi.fn(async () => ({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', setAt: Date.now() - 8 * 86_400_000 }))
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={CLOSED} />))
      expect(host.querySelector('[data-supporter-finish-intent]')).toBeNull()
      expect(named(host, 'Remove')).toBeUndefined()
    } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() }
  })

  it('keeps the seven-day line before saving a choice while the card is on sale', async () => {
    const sendMessage = vi.fn(async (message: { type: string; finish?: string | null }) => ({ type: 'SUPPORTER_FINISH_INTENT', finish: message.finish ?? null, ...(message.finish ? { setAt: Date.now() } : {}) }))
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={{ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: true, accountKind: 'twitch' }} onSale tenure="new" />))
      expect(host.textContent).toContain('We keep this choice for 7 days.')
    } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() }
  })

  it('keeps the seven-day line after saving a choice while the card is on sale, and clears it on request', async () => {
    // A live sync store: the choice must leave it untouched, its motion and backdrop wait with the worker.
    const store: Record<string, unknown> = {}
    const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
    const set = vi.fn(async (items: Record<string, unknown>) => {
      const changes = Object.fromEntries(Object.entries(items).map(([key, value]) => [key, { newValue: value }]))
      Object.assign(store, items)
      listeners.forEach(listener => listener(changes, 'sync'))
    })
    const sendMessage = vi.fn(async (message: { type: string; finish?: string | null; look?: unknown }) => ({ type: 'SUPPORTER_FINISH_INTENT', finish: message.finish ?? null, ...(message.finish ? { setAt: Date.now(), ...(message.look ? { look: message.look } : {}) } : {}) }))
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage }, storage: {
      sync: { get: vi.fn(async (key: string) => ({ [key]: store[key] })), set },
      onChanged: { addListener: (listener: never) => listeners.add(listener), removeListener: (listener: never) => listeners.delete(listener) },
    } })
    const host = document.createElement('div'); document.body.append(host)
    const root = createRoot(host)
    const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')].map(button => button.textContent)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={{ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: true, accountKind: 'twitch' }} onSale tenure="new" />))
      await openFineTune(host)
      await pick(host, 'halo')
      await pick(host, 'motion-still')
      const choose = [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Use this look when Supporter starts')!
      await act(async () => choose.click())
      // The whole look rides with the choice: a rose title, still, with the start look's Afterglow.
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', look: { motion: 'still', backdrop: true, intensity: 35, style: 'afterglow' } })
      expect(set).not.toHaveBeenCalled()
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Your look, with a rose title, will be applied when your Supporter membership is confirmed.')
      expect(buttons()).toContain('Clear choice')
      expect(buttons()).not.toContain('Use this look when Supporter starts')
      expect(host.textContent).toContain('Your choice is applied automatically when your Supporter membership is confirmed. We keep it for 7 days.')
      expect(host.textContent).not.toContain('Saved earlier:')
      await act(async () => [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Clear choice')!.click())
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Saved choice cleared.')
      // Clearing leaves nothing behind in this profile's settings, and the look stays as tried.
      expect(set).not.toHaveBeenCalled()
      expect(paintShown(host)).toBe('halo')
      expect(host.querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() }
  })

  it('reconciles cosmetic-only refreshes while preserving an unchanged local draft', async () => {
    const sendMessage = vi.fn()
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const entitlement: SupporterEntitlement = {
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'],
      cosmetics: { enabled: true, finish: 'glass' },
    }
    const render = async (next: SupporterEntitlement) =>
      act(async () => root.render(<SupporterCosmeticControls entitlement={next} />))
    try {
      const actions = () => [...host.querySelectorAll('.pulse-supporter-use button')].map(button => button.textContent)
      await render(entitlement)
      act(() => lookTile(host, 'Impression, sunrise').click())
      expect(actions()).toEqual(['Use on Twitch', 'Revert'])
      await render({ ...entitlement, cosmetics: { enabled: true, finish: 'glass' } })
      expect(lookTile(host, 'Impression, sunrise').checked).toBe(true)
      expect(paintShown(host)).toBe('etched')
      // Glass with the saved Calm and Afterglow 35%, over Aurora, is the look on Twitch.
      expect(onTwitch(host)).toEqual(['Aurora'])

      await render({ ...entitlement, cosmetics: { enabled: true, finish: 'halo' } })
      expect(paintShown(host)).toBe('halo')
      // Halo with Calm is no saved look, so none is checked or marked.
      expect(host.querySelector('input[name="supporter-look"]:checked')).toBeNull()
      expect(onTwitch(host)).toEqual([])
      // Nothing is left to use or revert once the draft matches what is applied.
      expect(actions()).toEqual(['On Twitch now'])

      await render({ ...entitlement, cosmetics: { enabled: false, finish: 'halo' } })
      expect(paintShown(host)).toBe('default')
      expect(actions()).toEqual(['On Twitch now'])
      expect(onTwitch(host)).toEqual([])
      expect(sendMessage).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps its own save confirmation but clears it after an external change', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ type: 'SUPPORTER_COSMETICS', ok: true })
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    let entitlement: SupporterEntitlement = {
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'],
      cosmetics: { enabled: true, finish: 'halo' },
    }
    const render = () => root.render(<SupporterCosmeticControls
      entitlement={entitlement}
      tenure="new"
      onSaved={cosmetics => {
        if (entitlement.state === 'ready') entitlement = { ...entitlement, cosmetics }
        render()
      }}
    />)
    try {
      await act(async () => render())
      // Halo is worn over Aurora: the Aurora look changes only the title colour, to Glass.
      act(() => lookTile(host, 'Aurora').click())
      await act(async () => useButton(host).click())
      expect(sendMessage).toHaveBeenCalledOnce()
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Your look is on your Twitch panel.')
      expect(onTwitch(host)).toEqual(['Aurora'])

      await act(async () => {
        if (entitlement.state === 'ready') entitlement = { ...entitlement, cosmetics: { enabled: true, finish: 'etched' } }
        render()
      })
      // Etched with Calm is no saved look: the mark leaves Aurora.
      expect(onTwitch(host)).toEqual([])
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('')
      expect(paintShown(host)).toBe('etched')
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})

describe('Your card: payment issue and the top crest', () => {
  const linkedAccount = { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() }
  const supporter = (status: 'active' | 'grace', supportPeriods: number, extra: Partial<SupporterEntitlement> = {}): SupporterEntitlement => ({
    state: 'ready', status, supportPeriods, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'halo' }, ...extra,
  } as SupporterEntitlement)
  const renderCard = async (entitlement: SupporterEntitlement) => {
    const sendMessage = vi.fn(async (message: { type: string }) =>
      message.type === 'SUPPORTER_ENTITLEMENT' ? { type: 'SUPPORTER_ENTITLEMENT', entitlement }
        : message.type === 'SUPPORTER_ACCOUNT' ? { type: 'SUPPORTER_ACCOUNT', account: linkedAccount }
          : undefined)
    vi.stubGlobal('chrome', { runtime: { sendMessage } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<SupporterAccountSection />))
    const card = host.querySelector<HTMLElement>('.pulse-supporter-card')!
    return {
      host,
      card,
      journey: card.querySelector<HTMLElement>('.pulse-journey')!,
      subline: card.querySelector('.pulse-supporter-card-who > div > span')?.textContent,
      crest: card.querySelector('.pulse-supporter-card-who svg.pulse-supporter-card-crest') !== null,
      cleanup: () => {
        act(() => root.unmount())
        host.remove()
        vi.unstubAllGlobals()
      },
    }
  }

  it('warns in the footer when a renewal failed, and keeps the member row', async () => {
    const view = await renderCard(supporter('grace', 7, { accessUntil: '2026-10-19T12:00:00Z' }))
    try {
      // The card is still the member's own, with the crest and their months.
      expect(view.card.dataset.supporterCard).toBe('member')
      expect(document.querySelector('[data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('own')
      expect(view.crest).toBe(true)
      // One fact per line: the months, and the warning in the footer.
      expect(view.subline).toBe('Supporter for 7 months')
      // The footer carries the warm payment-issue tone, one line, its date and the fix.
      expect(view.journey.dataset.journeyState).toBe('grace')
      expect(view.journey.dataset.tone).toBe('warn')
      expect(view.journey.querySelector('.pulse-journey-title')?.textContent).toBe("Your last payment didn't go through.")
      expect(view.journey.textContent).toContain(`Supporter stays on until ${new Date('2026-10-19T12:00:00Z').toLocaleDateString([], { month: 'short', day: 'numeric' })}.`)
      expect([...view.journey.querySelectorAll('.pulse-journey-primary')].map(action => action.textContent)).toEqual(['Fix payment ↗'])
      expect(view.journey.querySelector('.pulse-journey-facts')).toBeNull()
      // The warm styling is a settings-page rule this footer actually matches.
      injectHostStyles()
      const css = document.getElementById('streampulse-settings-host-styles')?.textContent ?? ''
      const warnRules = [...css.matchAll(/([^{}]*\[data-tone="warn"\][^{}]*)\{([^}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }))
      const titleRule = warnRules.find(rule => rule.selector.endsWith('.pulse-journey-title'))
      expect(titleRule?.body).toMatch(/color:\s*#fed7aa/)
      expect(view.journey.querySelector('.pulse-journey-title')?.matches(titleRule!.selector)).toBe(true)
    } finally {
      view.cleanup()
    }
  })

  it('says nothing is due and draws no warning for the same member while paid up', async () => {
    const view = await renderCard(supporter('active', 7, { accessUntil: '2026-10-19T12:00:00Z' }))
    try {
      expect(view.subline).toBe('Supporter for 7 months')
      expect(view.subline).not.toContain('payment due')
      expect(view.journey.dataset.journeyState).toBe('active')
      expect(view.journey.hasAttribute('data-tone')).toBe(false)
      // The member row already says Supporter; the footer adds no title of its own.
      expect(view.journey.querySelector('.pulse-journey-title')).toBeNull()
      expect(view.journey.querySelector('.pulse-journey-facts')).toBeNull()
    } finally {
      view.cleanup()
    }
  })

  it('puts the renewal date beside the billing link: cancels on a date, renews while renewing, nothing from an older server', async () => {
    const end = '2026-11-30T17:00:00Z'
    const day = new Date(end).toLocaleDateString([], { month: 'short', day: 'numeric' })
    expect(day).not.toContain('2026')
    const renewal = (journey: HTMLElement) => journey.querySelector('[data-journey-renewal]')?.textContent
    const primary = (journey: HTMLElement) => [...journey.querySelectorAll('.pulse-journey-primary')].map(action => action.textContent)
    const cancelled = await renderCard(supporter('active', 7, { accessUntil: end, renewal: 'ends', endsOn: end }))
    try {
      expect(cancelled.journey.dataset.journeyState).toBe('active')
      expect(renewal(cancelled.journey)).toBe(`Cancels on ${day}`)
      // Billing stays a link; a member gets no filled button.
      expect(primary(cancelled.journey)).toEqual([])
      expect(cancelled.journey.querySelector('[data-supporter-action="billing"]')?.textContent).toBe('Billing and receipts on Stripe ↗')
      expect(cancelled.journey.querySelector('.pulse-journey-facts')).toBeNull()
    } finally {
      cancelled.cleanup()
    }
    const renewing = await renderCard(supporter('active', 7, { accessUntil: end, renewal: 'auto', renewsOn: end }))
    try {
      expect(renewal(renewing.journey)).toBe(`Renews on ${day}`)
      expect(primary(renewing.journey)).toEqual([])
    } finally {
      renewing.cleanup()
    }
    const older = await renderCard(supporter('active', 7, { accessUntil: end }))
    try {
      expect(renewal(older.journey)).toBeUndefined()
      expect(older.journey.textContent).not.toMatch(/renews|cancels/i)
    } finally {
      older.cleanup()
    }
    // A failed renewal keeps its own warning, with no renewal date.
    const grace = await renderCard(supporter('grace', 7, { accessUntil: end, renewal: 'auto', renewsOn: end }))
    try {
      expect(grace.journey.querySelector('.pulse-journey-title')?.textContent).toBe("Your last payment didn't go through.")
      expect(grace.journey.textContent).not.toMatch(/renews/i)
    } finally {
      grace.cleanup()
    }
  })

  it('picks the renewal line only for an active membership with a usable date', () => {
    const end = '2026-11-30T17:00:00Z'
    const day = new Date(end).toLocaleDateString([], { month: 'short', day: 'numeric' })
    expect(renewalLine(supporter('active', 1, { renewal: 'ends', endsOn: end }))).toEqual({ kind: 'ends', text: `Cancels on ${day}` })
    expect(renewalLine(supporter('active', 1, { renewal: 'auto', renewsOn: end }))).toEqual({ kind: 'auto', text: `Renews on ${day}` })
    // Old backend: no fields. Unknown or dateless answers say nothing either.
    expect(renewalLine(supporter('active', 1))).toBeNull()
    expect(renewalLine(supporter('active', 1, { renewal: 'ends' }))).toBeNull()
    expect(renewalLine(supporter('active', 1, { renewal: 'none' }))).toBeNull()
    expect(renewalLine(supporter('active', 1, { renewal: 'ends', endsOn: 'soon' }))).toBeNull()
    expect(renewalLine(supporter('grace', 1, { renewal: 'ends', endsOn: end }))).toBeNull()
    expect(renewalLine({ state: 'ready', status: 'expired', supportPeriods: 1, features: [], renewal: 'none' })).toBeNull()
    expect(renewalLine({ state: 'error' })).toBeNull()
    expect(renewalLine(null)).toBeNull()
  })

  it.each([1, 23, 24, 31])('states %i months as the server counts them, with the same crest at every tenure', async months => {
    const view = await renderCard(supporter('active', months))
    try {
      expect(view.subline).toBe(months === 1 ? 'Supporter for 1 month' : `Supporter for ${months} months`)
      expect(view.crest).toBe(true)
      expect(view.card.querySelector('.pulse-supporter-ladder')).toBeNull()
    } finally {
      view.cleanup()
    }
  })

  it('keeps the member row through a payment issue', async () => {
    const view = await renderCard(supporter('grace', 26))
    try {
      expect(view.subline).toBe('Supporter for 26 months')
      expect(view.crest).toBe(true)
      expect(view.journey.dataset.tone).toBe('warn')
    } finally {
      view.cleanup()
    }
  })
})

describe('Your card through a failed refresh', () => {
  it('keeps a Supporter’s confirmed look on the card and in the Your look preview, while the paid controls pause', async () => {
    let membership: SupporterEntitlement | Error = {
      state: 'ready', status: 'active', supportPeriods: 13, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'halo' },
    }
    const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>) => void>()
    const sendMessage = vi.fn(async (message: { type: string }) => {
      if (message.type === 'SUPPORTER_ENTITLEMENT') {
        if (membership instanceof Error) throw membership
        return { type: 'SUPPORTER_ENTITLEMENT', entitlement: membership }
      }
      if (message.type === 'SUPPORTER_ACCOUNT') return { type: 'SUPPORTER_ACCOUNT', account: { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() } }
      return undefined
    })
    vi.stubGlobal('chrome', { runtime: { sendMessage }, storage: { onChanged: {
      addListener: (listener: (changes: Record<string, chrome.storage.StorageChange>) => void) => listeners.add(listener),
      removeListener: (listener: (changes: Record<string, chrome.storage.StorageChange>) => void) => listeners.delete(listener),
    } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const look = () => {
      const card = host.querySelector<HTMLElement>('.pulse-supporter-card')!
      return {
        card: card.dataset.supporterCard,
        paint: host.querySelector('[data-supporter-preview] .pulse-paint')?.getAttribute('data-finish'),
        crest: card.querySelector('.pulse-supporter-card-who svg.pulse-supporter-card-crest') !== null,
        line: card.querySelector('.pulse-supporter-card-who > div > span')?.textContent,
      }
    }
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      const confirmed = look()
      expect(confirmed).toEqual({ card: 'member', paint: 'halo', crest: true, line: 'Supporter for 13 months' })
      // The preview wears the member's own look.
      expect(host.querySelector('[data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('own')
      expect(host.textContent).not.toContain('Shown with the sample look')

      // A quiet re-read fails: the footer says it shows the last confirmed status.
      membership = new Error('offline')
      await act(async () => { for (const listener of listeners) listener({ pulseSupporterRevision: { newValue: 'changed', oldValue: 'old' } }) })
      expect(host.querySelector('[data-journey-stale="true"]')).not.toBeNull()
      expect(look()).toEqual(confirmed)
      expect(host.textContent).not.toContain('Sample look')
      expect(host.textContent).not.toContain('Shown with the sample look')
      // Paid controls only act on fresh values, so equipping pauses until a read succeeds.
      expect(host.textContent).toContain('Supporter status unavailable')
      expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Supporter status unavailable')).toBe(false)
      expect(onTwitch(host)).toEqual([])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})

describe('cosmetics while membership is unknown', () => {
  it('pauses instead of switching to pre-purchase mode, and keeps the selection', async () => {
    const sendMessage = vi.fn()
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active: SupporterEntitlement = {
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'],
      cosmetics: { enabled: true, finish: 'glass' },
    }
    const render = (value: SupporterEntitlement | null) => act(async () => root.render(<SupporterCosmeticControls entitlement={value} />))
    try {
      await render(null)
      expect(host.textContent).toContain('Checking Supporter status…')
      expect(host.textContent).not.toContain('when Supporter starts')
      expect(onTwitch(host)).toEqual([])
      await render(active)
      act(() => lookTile(host, 'Terrazzo').click())
      expect(onTwitch(host)).toEqual(['Aurora'])
      // A background read that cannot confirm the status, then the same status again.
      await render(null)
      expect(lookTile(host, 'Terrazzo').checked).toBe(true)
      expect(onTwitch(host)).toEqual([])
      expect(useButton(host).disabled).toBe(true)
      expect(named(host, 'Revert')).toBeUndefined()
      await render({ ...active })
      expect(lookTile(host, 'Terrazzo').checked).toBe(true)
      expect(onTwitch(host)).toEqual(['Aurora'])
      // Active members never had the pre-purchase choice read for them.
      expect(sendMessage).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})

describe('cosmetics while membership is unavailable', () => {
  it.each<[string, SupporterEntitlement | Error]>([
    ['unavailable', { state: 'unavailable', reason: 'temporarily_unavailable' }],
    ['a failed read', { state: 'error' }],
    ['an unreachable worker', new Error('worker asleep')],
  ])('pauses the studio and says so when the status is %s, never offering the pre-purchase choice', async (_label, membership) => {
    const sendMessage = vi.fn(async (message: { type: string }) => {
      if (message.type === 'SUPPORTER_ACCOUNT') return { type: 'SUPPORTER_ACCOUNT', account: { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() } }
      if (message.type === 'SUPPORTER_ENTITLEMENT') { if (membership instanceof Error) throw membership; return { type: 'SUPPORTER_ENTITLEMENT', entitlement: membership } }
      return undefined
    })
    vi.stubGlobal('chrome', { runtime: { sendMessage }, storage: { onChanged: { addListener() {}, removeListener() {} } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      expect(host.textContent).toContain('Supporter status unavailable')
      expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Supporter status unavailable')).toBe(false)
      expect(host.textContent).not.toContain('Checking Supporter status…')
      expect(host.textContent).not.toContain('when Supporter starts')
      expect(host.textContent).not.toContain('Save for when Supporter opens')
      expect(host.textContent).not.toContain('Sign-ups are not open yet.')
      // Cards pauses its slider, not its fieldset.
      await openFineTune(host)
      const sets = [...host.querySelectorAll<HTMLFieldSetElement>('.pulse-supporter-studio fieldset:not(.pulse-supporter-islands)')]
      expect(sets.length).toBeGreaterThan(3)
      expect(sets.filter(fieldset => !fieldset.disabled).map(fieldset => fieldset.outerHTML.slice(0, 160))).toEqual([])
      expect(useButton(host).disabled).toBe(true)
      expect(host.querySelector('[data-supporter-perk="backdrop"]')).toBeNull()
      expect(onTwitch(host)).toEqual([])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps the pre-purchase choice on a server without Supporter, which is an answer rather than an outage', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_ACCOUNT'
      ? { type: 'SUPPORTER_ACCOUNT', account: { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() } }
      : message.type === 'SUPPORTER_ENTITLEMENT' ? { type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'unavailable', reason: 'not_deployed' } } : undefined) }, storage: { local: { get: async () => ({}) }, onChanged: { addListener() {}, removeListener() {} } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      // Nothing can be bought on that server, so the studio is as with closed checkout: free looks, no choice for later.
      expect(host.textContent).toContain(NOT_ON_SALE_LINE)
      expect(useButton(host).disabled).toBe(false)
      expect(host.textContent).toContain('Free until Supporter goes on sale.')
      expect(host.textContent).not.toMatch(/Use this look when Supporter starts/)
      // The footer says the server has no Supporter yet; the studio itself does not pause.
      expect([...host.querySelectorAll('button')].map(button => button.textContent)).not.toContain('Supporter status unavailable')
      expect(host.querySelectorAll('.pulse-supporter-studio fieldset[disabled]')).toHaveLength(0)
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  // The offer says once that Supporter isn't on sale; the studio never does, on sale or not.
  it('leaves the sales line to the offer: the studio never says it, on sale or not', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn() } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const none = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled })
    const rain = () => host.querySelector('[data-supporter-perk="backdrop"]')?.textContent
    try {
      const said = () => host.textContent!.split(/on sale/i).length - 1
      await act(async () => root.render(<SupporterCosmeticControls entitlement={none(false)} />))
      expect(rain()).toBeUndefined()
      expect(said()).toBe(0)
      // Open checkout alone is not on sale: the card also needs a Twitch account.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={none(true)} />))
      expect(rain()).toBeUndefined()
      expect(said()).toBe(0)
      await act(async () => root.render(<SupporterCosmeticControls entitlement={none(true)} onSale />))
      expect(rain()).toBeUndefined()
      expect(host.textContent).not.toContain('on sale')
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})

describe('cosmetic save races', () => {
  it('keeps its confirmation when the refresh it caused arrives before its own response', async () => {
    let respond!: (value: unknown) => void
    const sendMessage = vi.fn(() => new Promise(resolve => { respond = resolve }))
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (finish: 'glass' | 'halo', enabled: boolean): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled, finish },
    })
    try {
      // Halo is worn over Aurora: the Aurora look changes only the title colour, to Glass.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('halo', true)} />))
      act(() => lookTile(host, 'Aurora').click())
      await act(async () => useButton(host).click())
      // The worker's change signal made settings re-read first.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('glass', true)} />))
      await act(async () => respond({ type: 'SUPPORTER_COSMETICS', ok: true }))
      expect(host.textContent).toContain('Your look is on your Twitch panel.')
      expect(onTwitch(host)).toEqual(['Aurora'])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps its confirmation when a quiet re-check fails and recovers while the save is in flight', async () => {
    let respond!: (value: unknown) => void
    const sendMessage = vi.fn(() => new Promise(resolve => { respond = resolve }))
    vi.stubGlobal('chrome', wearingSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (finish: 'glass' | 'halo', enabled: boolean): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled, finish },
    })
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('halo', true)} />))
      act(() => lookTile(host, 'Aurora').click())
      await act(async () => useButton(host).click())
      // The re-read the save triggered could not confirm the status, then did, with the same access.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={null} />))
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('glass', true)} />))
      await act(async () => respond({ type: 'SUPPORTER_COSMETICS', ok: true }))
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Your look is on your Twitch panel.')
      expect(onTwitch(host)).toEqual(['Aurora'])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('pauses all cosmetic choices while checking, then adopts the first confirmed equipped finish', async () => {
    vi.stubGlobal('chrome', wearingSky({ sendMessage: vi.fn() }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (cosmetics: { enabled: boolean; finish: 'glass' | 'halo' }): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics,
    })
    const button = () => useButton(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={null} />))
      // Nothing is presumed chosen while checking.
      expect(paintShown(host)).toBe('default')
      expect(onTwitch(host)).toEqual([])
      // Cards pauses its slider, not its fieldset.
      await openFineTune(host)
      const sets = [...host.querySelectorAll<HTMLFieldSetElement>('.pulse-supporter-studio fieldset:not(.pulse-supporter-islands)')]
      expect(sets.length).toBeGreaterThan(3)
      expect(sets.filter(fieldset => !fieldset.disabled).map(fieldset => fieldset.outerHTML.slice(0, 160))).toEqual([])
      expect(useButton(host).disabled).toBe(true)
      act(() => lookTile(host, 'Terrazzo').click())
      expect(lookTile(host, 'Terrazzo').checked).toBe(false)
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active({ enabled: true, finish: 'glass' })} />))
      expect(lookTile(host, 'Aurora').checked).toBe(true)
      expect(onTwitch(host)).toEqual(['Aurora'])
      expect(button().textContent).toBe('On Twitch now')
      expect(named(host, 'Revert')).toBeUndefined()
      // After that, a change to the applied finish still replaces the draft.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active({ enabled: true, finish: 'halo' })} />))
      expect(paintShown(host)).toBe('halo')
      expect(onTwitch(host)).toEqual([])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps Use on Twitch enabled and focused through its save, and announces each save afresh', async () => {
    // Each storage write waits for the test to settle it; a settled write is read back like a synced change.
    // The backdrop starts off (the default is Afterglow on), so turning it on is a change to save.
    const store: Record<string, unknown> = { pulseBanner: { mode: 'off', intensity: 35, title: '' }, pulseWallpaper: SKY, supporterLooks: SAVED }
    const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
    const writes: Array<{ settle: (ok: boolean) => void }> = []
    const set = vi.fn((items: Record<string, unknown>) => new Promise<void>((resolve, reject) => {
      writes.push({ settle: ok => {
        if (!ok) return reject(new Error('quota exceeded'))
        Object.assign(store, items)
        listeners.forEach(listener => listener(Object.fromEntries(Object.entries(items).map(([key, value]) => [key, { newValue: value }])), 'sync'))
        resolve()
      } })
    }))
    vi.stubGlobal('chrome', {
      runtime: { id: 'test-extension', sendMessage: vi.fn() },
      storage: {
        sync: { get: vi.fn(async (key: string) => ({ [key]: store[key] })), set },
        onChanged: { addListener: (listener: never) => listeners.add(listener), removeListener: (listener: never) => listeners.delete(listener) },
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const entitlement: SupporterEntitlement = {
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' },
    }
    // The studio writes motion and backdrop together: one storage write per save.
    const settleAll = async (ok: boolean) => { await act(async () => { writes.filter((_, index) => index >= settled).forEach(write => write.settle(ok)); settled = writes.length }) }
    let settled = 0
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={entitlement} tenure="new" />))
      await openFineTune(host)
      const light = host.querySelector<HTMLInputElement>('.pulse-supporter-backdrop input[type="checkbox"]')!
      const equip = () => useButton(host)
      // One live region, present and empty before any save, so each result is announced.
      const status = host.querySelector<HTMLElement>('.pulse-supporter-save-status')!
      expect(status.getAttribute('role')).toBe('status')
      expect(status.textContent).toBe('')

      await act(async () => light.click())
      expect(set).not.toHaveBeenCalled()
      equip().focus()
      await act(async () => equip().click())
      expect(set).toHaveBeenCalledTimes(1)
      // Saving keeps the button reachable: a disabled button would drop focus to the body in Chromium.
      expect(equip().textContent).toBe('Saving...')
      expect(equip().disabled).toBe(false)
      expect(equip().getAttribute('aria-busy')).toBe('true')
      expect(document.activeElement).toBe(equip())
      // A second press while the first save runs is ignored.
      await act(async () => equip().click())
      expect(set).toHaveBeenCalledTimes(1)
      await settleAll(true)
      expect(host.querySelector('.pulse-supporter-save-status')).toBe(status)
      expect(status.textContent).toBe('Your look is on your Twitch panel.')
      expect(light.checked).toBe(true)
      // The same button stays, now saying the look is on; focus stays with it.
      expect(equip().textContent).toBe('On Twitch now')
      expect(document.activeElement).toBe(equip())
      expect(onTwitch(host)).toEqual(['Aurora'])

      // The next save clears the last confirmation while it runs, then reports its own result.
      await act(async () => light.click())
      equip().focus()
      await act(async () => equip().click())
      expect(set).toHaveBeenCalledTimes(2)
      expect(status.textContent).toBe('')
      await settleAll(false)
      expect(status.textContent).toBe('Could not save. Please try again.')
      expect(document.activeElement).toBe(equip())

      // And a later success is announced again, not left as the old text.
      await act(async () => equip().click())
      expect(status.textContent).toBe('')
      await settleAll(true)
      expect(status.textContent).toBe('Your look is on your Twitch panel.')
      expect(store.pulseBanner).toMatchObject({ mode: 'off' })
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})
