// @vitest-environment jsdom
import SUPPORTER_PERKS from '../src/shared/supporter-perks.json'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SupporterAccountSection } from '../src/options/SupporterAccountSection.tsx'
import { NOT_ON_SALE_LINE, renewalLine } from '../src/options/SupporterJourney.tsx'
import { SupporterCosmeticControls, TRY_THE_LOOKS } from '../src/options/SupporterCosmeticControls.tsx'
import { injectHostStyles } from '../src/options/hostStyles.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import type { SupporterEntitlement } from '../src/shared/supporterAccount.ts'
import { STARTER_LOOKS } from '../src/shared/supporterLook.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** The server says Supporter is not on sale yet: the studio is try-only. */
const CLOSED: SupporterEntitlement = { state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled: false }

/** The chips on the Look tiles, as "Chip:Look", sorted: the look in use and the one being tried. */
const chipState = (host: HTMLElement) => [...host.querySelectorAll('.pulse-supporter-look-tile')]
  .flatMap(tile => [...tile.querySelectorAll('[data-chip]')].map(chip => `${chip.textContent?.trim().replace(/^· /, '')}:${tile.querySelector('input')!.value.replace('look-', '')}`))
  .sort()
// The Paint row went on 10 Dec (★P1): a paint is picked through its look and read from the studio.
const lookTile = (host: HTMLElement, name: string) => host.querySelector<HTMLInputElement>(`input[value="look-${name}"]`)!
const paintShown = (host: HTMLElement) => host.querySelector('[data-preview-finish]')?.getAttribute('data-preview-finish')

// Signal holds Aurora (call 7 ★B, 11 Dec): these Supporters wear it, so Signal's tile is their Glass look.
const SIGNAL_SKY = STARTER_LOOKS.find(option => option.name === 'Signal')!.look.wallpaper
const wearingSignalSky = (runtime: Record<string, unknown>) => ({ runtime: { id: 'test-extension', ...runtime }, storage: {
  sync: { get: async (key: string) => (key === 'pulseWallpaper' ? { pulseWallpaper: SIGNAL_SKY } : {}), set: vi.fn(async () => undefined) },
  local: { get: async () => ({}), set: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
  onChanged: { addListener() {}, removeListener() {} },
} })

// Extension pages register the Afterglow renderer when they load (options.tsx), so nothing is injected.
beforeEach(() => { vi.stubGlobal('__pulseAfterglow', () => null) })

describe('equipping paint without losing keyboard focus', () => {
  it.each([false, true])('keeps focus while saving and respects a user moving elsewhere: %s', async moveElsewhere => {
    let finish!: (value: unknown) => void
    const sendMessage = vi.fn(() => new Promise(resolve => { finish = resolve }))
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
    const host = document.createElement('div'), outside = document.createElement('button')
    document.body.append(host, outside)
    const root = createRoot(host)
    try {
      // Halo is worn over Aurora; Signal is the same look in Glass, so equipping it saves only the paint.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={{ state: 'ready', status: 'active', supportPeriods: 2, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'halo' } }} />))
      const signal = lookTile(host, 'Signal')
      await act(async () => signal.click())
      const equip = [...host.querySelectorAll('button')].find(button => button.textContent === 'Equip look')!
      equip.focus()
      await act(async () => equip.click())
      expect(document.activeElement).toBe(equip)
      expect(equip.disabled).toBe(false)
      expect(equip.getAttribute('aria-busy')).toBe('true')
      await act(async () => equip.click())
      expect(sendMessage).toHaveBeenCalledTimes(1)
      if (moveElsewhere) outside.focus()
      await act(async () => finish({ type: 'SUPPORTER_COSMETICS', ok: true }))
      // Equip look leaves once saved: focus lands on the checked look, unless the user moved on.
      expect(signal.checked).toBe(true)
      expect(document.activeElement).toBe(moveElsewhere ? outside : signal)
      expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Equip look')).toBe(false)
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Equipped: Signal.')
      expect(signal.closest('label')?.textContent).toContain('· Equipped')
      expect(signal.closest('label')?.querySelector('.pulse-supporter-tile-chip')).toBeNull()
    } finally { act(() => root.unmount()); host.remove(); outside.remove(); vi.unstubAllGlobals() }
  })
})

describe('reverting a look without losing keyboard focus', () => {
  it('moves focus to the checked look when Revert drops the draft', async () => {
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage: vi.fn() }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterCosmeticControls tenure="new" entitlement={{ state: 'ready', status: 'active', supportPeriods: 2, features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled: true, finish: 'glass' } }} />))
      await act(async () => lookTile(host, 'Bloom').click())
      const revert = [...host.querySelectorAll('button')].find(button => button.textContent === 'Revert')!
      revert.focus()
      await act(async () => revert.click())
      expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Revert' || button.textContent === 'Equip look')).toBe(false)
      expect(lookTile(host, 'Signal').checked).toBe(true)
      expect(paintShown(host)).toBe('glass')
      expect(document.activeElement).toBe(host.querySelector('.pulse-supporter-look input:checked'))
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
    vi.stubGlobal('chrome', { storage: { local: { set: write }, sync: { set: write } }, runtime: { sendMessage } })
    vi.stubGlobal('fetch', write)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      expect(host.querySelector('h2')?.textContent).toBe('Account & Supporter')
      // B (30 Nov): the subtitle promises no look on Twitch to someone who isn't a Supporter.
      expect(host.querySelector('.pulse-settings-workspace-heading p')?.textContent).toBe('Supporter looks and your StreamPulse account.')
      // A (1 Dec): the banner is the sample for anyone who isn't a Supporter. It says once that Supporter isn't on sale,
      // and its one violet button goes to the looks.
      const banner = host.querySelector<HTMLElement>('.pulse-supporter-card')!
      expect(banner.dataset.supporterCard).toBe('offer')
      expect(banner.querySelector('.pulse-supporter-stage-label')?.textContent).toBe('Supporter')
      expect(banner.querySelector('.pulse-supporter-stage-status')?.textContent).toBe(NOT_ON_SALE_LINE)
      expect(host.textContent!.split("isn't on sale").length - 1).toBe(1)
      const outline = [...host.querySelectorAll<HTMLElement>('h2, h3')].filter(heading => !heading.closest('[aria-hidden="true"]')).map(heading => `${heading.tagName} ${heading.textContent}`)
      // No Account box while it would be empty (no Twitch sign-in, nothing connected). Wallpaper is a part of Looks, not a card.
      expect(outline).toEqual(['H2 Account & Supporter', 'H3 Make Pulse yours', 'H3 Looks'])
      // One column: the banner, then the library across the page, with no sample beside them; one line says who handles payments.
      const column = host.querySelector<HTMLElement>('.pulse-supporter-column')!
      expect([...column.children].map(child => child.getAttribute('data-supporter-card') ?? child.className)).toEqual(['offer', expect.stringContaining('pulse-supporter-studio')])
      expect(host.querySelector('.pulse-settings-live, .pulse-settings-preview, .pulse-supporter-sample-aside')).toBeNull()
      expect(host.querySelector('[data-supporter-footline]')?.textContent).toBe('Privacy')
      // One filled button on the page: the banner's Try the looks.
      const primary = [...host.querySelectorAll<HTMLButtonElement>('.pulse-supporter-settings :is(.pulse-primary-btn, .pulse-journey-primary)')]
      expect(primary.map(button => button.textContent)).toEqual([TRY_THE_LOOKS])
      expect(TRY_THE_LOOKS).toBe('Try the looks')
      expect(primary[0]!.closest('.pulse-supporter-card')).toBe(banner)
      expect(host.textContent).not.toContain('Not connected')
      // Swirling stars fills the banner; the small panel at its right wears the start look, with one Sample chip and no pictures.
      expect(banner.dataset.supporterWallpaper).toBe('swirl')
      expect(banner.querySelector(':scope > .pulse-supporter-stage-art [role="img"]')?.getAttribute('aria-label')).toContain('the Swirling stars wallpaper')
      const sample = banner.querySelector<HTMLElement>(':scope > .pulse-supporter-stage-panel [data-supporter-sample]')!
      expect(sample.querySelectorAll('.pulse-supporter-preview-state')).toHaveLength(1)
      const panelHead = sample.querySelector<HTMLElement>('.pulse-supporter-mini-head')!
      // No line of light on the sample (Aron, 9 Dec).
      expect(panelHead.querySelector('.pulse-banner-art')).toBeNull()
      expect(sample.querySelectorAll('img')).toHaveLength(0)
      expect(panelHead.querySelector('h2')?.textContent).toBe('StreamPulse')
      expect(panelHead.querySelector<HTMLElement>('h2.pulse-paint')?.dataset.finish).toBe('glass')
      expect(sample.querySelector('.pulse-supporter-stage-now')?.textContent).toMatch(/^Showing Swirling stars · /)
      // Try the looks takes you to Looks and puts focus on its looks: no tile is the banner's look (Signal wears Aurora), so the first.
      const scrolledFrom: Element[] = []
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value(this: Element) { scrolledFrom.push(this) } })
      await act(async () => primary[0]!.click())
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
      expect(scrolledFrom).toEqual([host.querySelector('.pulse-supporter-library-head')])
      expect(document.activeElement).toBe(host.querySelector('input[value="look-Gold leaf"]'))
      expect(host.querySelector('.pulse-supporter-ladder')).toBeNull()
      // The journey stays in the page, hidden. This build has no Twitch sign-in, so Supporter is not on sale: no price, no button.
      const journey = host.querySelector<HTMLElement>('.pulse-journey')!
      expect(journey.dataset.journeyState).toBe('signed-out')
      expect(journey.dataset.offerState).toBe('not-on-sale')
      expect(journey.closest('[hidden]')).not.toBeNull()
      expect(journey.textContent).toBe('')
      expect(host.textContent).not.toContain('US$4.99')
      expect(host.textContent).not.toMatch(/no account|saves a key|stripe email/i)
      // Account help lived in the Account box, which is not drawn here: the footline carries payments and the policies.
      expect(host.querySelector('.pulse-supporter-help')).toBeNull()
      expect(host.textContent).not.toMatch(/Restore my Supporter|website account|Connect this extension/)
      // The look in the small panel: the panel's own two islands, the header card and then Right now (Aron, 9 Dec).
      // No spike line; its foot says what it shows (A, 1 Dec). It offers nothing unbuilt.
      const preview = sample.querySelector<HTMLElement>('[data-supporter-preview]')!
      expect(preview.dataset.supporterPreview).toBe('sample')
      expect([...preview.querySelectorAll<HTMLElement>('.pulse-supporter-sample')].map(card => card.classList.contains('pulse-supporter-mini-head') ? 'head' : card.querySelector('.pulse-now-l')?.textContent)).toEqual(['head', 'Right now'])
      expect(preview.querySelector('.pulse-supporter-sample-spike, [data-supporter-showing]')).toBeNull()
      expect([...preview.querySelectorAll('.pulse-supporter-sample-metrics dt')].map(term => term.textContent)).toEqual(['Viewers', 'Chat/min', 'Emotes/min'])
      expect([...preview.querySelectorAll('.pulse-supporter-sample-metrics dd')].map(value => value.textContent)).toEqual(['29.9K', '198', '185'])
      expect(preview.textContent).not.toMatch(/only you|Sample look/i)
      expect(preview.querySelector('[data-supporter-perk-names], [data-supporter-crest-stage]')).toBeNull()
      expect(SUPPORTER_PERKS.names.length).toBeGreaterThan(0)
      // It starts on the banner's look: Glass paint and the crest. No line of light, so nothing to replay (9 Dec).
      expect(preview.style.getPropertyValue('--spk-fin')).toBe('#78dce8')
      expect(host.querySelector('[data-afterglow-replay]')).toBeNull()
      expect(preview.querySelector('.pulse-supporter-sample-head .pulse-crest')).not.toBeNull()
      expect(preview.querySelector('.pulse-banner-art')).toBeNull()
      expect(host.querySelector('[data-concept]')).toBeNull()
      expect(host.textContent).not.toContain('Concept · not built')
      // Looks is one page, no tabs (wallpaper rehaul, 11 Dec): your looks (which carry the paint since 10 Dec), the wallpaper,
      // Motion and Islands.
      expect(host.querySelector('.pulse-supporter-studio [role="tab"]:not(.pulse-wallpaper-tab), .pulse-supporter-studio [role="tabpanel"]:not(.pulse-wallpaper-grid)')).toBeNull()
      expect([...host.querySelectorAll('.pulse-supporter-look-set > legend, .pulse-supporter-look-group > legend, .pulse-supporter-look-row > legend')].map(legend => legend.textContent)).toEqual(['Your looks', 'Wallpaper', 'Motion', 'Islands'])
      const wallpaperCard = host.querySelector('.pulse-supporter-look-group > .pulse-wallpaper-library')
      expect(wallpaperCard?.getAttribute('data-supporter-wallpaper')).toBe('swirl')
      // The banner's Swirling stars is worn: the grid opens on All with its picture chosen (Browsing ★A, 22 Dec).
      expect(wallpaperCard?.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-family')).toBe('all')
      expect(wallpaperCard?.querySelector<HTMLInputElement>('.pulse-wallpaper-grid input[name="supporter-wallpaper"]:checked')?.value).toBe('wallpaper-swirl')
      // Paint follows the wallpaper closes Looks (A, 1 Dec), on, outside the wallpaper library.
      const follows = host.querySelector<HTMLInputElement>('#supporter-wallpaper-paint-follows')!
      expect(follows.checked).toBe(true)
      expect(wallpaperCard?.querySelector('#supporter-wallpaper-paint-follows')).toBeNull()
      // Nothing tried yet: no Trying line, and no Try on my panel anywhere (A1: nothing here reaches the Twitch panel).
      expect(host.querySelector('.pulse-supporter-trying')).toBeNull()
      expect([...host.querySelectorAll('button')].some(button => button.textContent === 'Try on my panel')).toBe(false)
      expect(host.querySelector('input[name="supporter-style"], .pulse-supporter-backdrop')).toBeNull()
      // A (1 Dec): the lock note says the looks are Supporter's and can be tried here; the banner alone says Supporter isn't on sale.
      expect(host.querySelector('.pulse-supporter-studio .pulse-supporter-lock-note')?.textContent).toBe('Supporter looks. Click any to try it here.')
      expect(host.querySelector('[data-supporter-perk="backdrop"]')).toBeNull()
      expect(host.textContent!.split("isn't on sale yet").length - 1).toBe(1)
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
      // A member's small panel in the banner wears their own look; its numbers are a sample, so its chip says Sample (A, 1 Dec).
      expect(card.querySelector('[data-supporter-sample] [data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('own')
      expect(card.querySelector('[data-supporter-sample] .pulse-supporter-preview-state')?.textContent).toBe('Sample')
      // No pitch to a member.
      expect(card.querySelector('.pulse-supporter-card-perks')).toBeNull()
      // The card says "You"; the Account row names the connected StreamPulse account, masked as the website shows it.
      const name = card.querySelector<HTMLElement>('.pulse-supporter-card-who strong')!
      expect(name.textContent).toBe('You')
      expect(host.textContent).toContain('Connected to this extension · ··1a1b2c')
      expect(card.querySelector('.pulse-supporter-card-avatar')?.getAttribute('data-identity')).toBe('pulse')
      // A plain name, one violet crest and the server's count of months.
      expect(name.querySelector('.pulse-paint, .pulse-crest')).toBeNull()
      expect(card.querySelector('.pulse-supporter-card-who svg.pulse-supporter-card-crest')).not.toBeNull()
      expect(card.querySelector('.pulse-supporter-card-who > div > span')?.textContent).toBe('Supporter for 7 months')
      // Their paint is on the sample panel's title, as on the panel.
      expect(host.querySelector<HTMLElement>('[data-supporter-sample] .pulse-supporter-mini-head h2.pulse-paint')?.dataset.finish).toBe('halo')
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
      // Your look never says the sales line: the banner says it once (A, 1 Dec).
      expect(host.textContent).not.toContain("isn't on sale")
      expect(host.querySelector('[data-supporter-perks]')?.getAttribute('data-supporter-perks')).toBe(perks)
      if (entitlement === null) {
        expect(host.querySelector('[data-supporter-perks="pending"]')?.hasAttribute('disabled')).toBe(true)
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
      // An expired member has nothing to equip. The try-on starts on the banner's look (Glass, Afterglow), which needs no
      // choice; with the card on sale, trying anything else offers the choice for when Supporter starts, never Equip look.
      const actions = () => [...host.querySelectorAll('.pulse-account-link-actions button')].map(button => button.textContent)
      expect(actions()).toEqual([])
      expect(host.textContent).not.toMatch(/Equip look|Default active/)
      await act(async () => { host.querySelector<HTMLInputElement>('input[value="motion-still"]')!.click() })
      expect(host.querySelector('[data-supporter-preview] .pulse-banner-art')).toBeNull()
      expect(actions()).toEqual(['Use this look when Supporter starts'])
      // No "Preview: … / Active: …" line: the swatches carry the state.
      expect(host.textContent).not.toMatch(/Preview: |Active: /)
      expect(chipState(host)).toEqual([])
      // A visitor wears no look of their own, so nothing is named under the tiles.
      expect(host.querySelector('[data-supporter-equipped-look]')).toBeNull()
      expect(host.textContent).toContain('Preview is free. Choose a look now and it applies when your Supporter membership starts.')
      await act(async () => { lookTile(host, 'Bloom').click() })
      expect(actions()).toEqual(['Use this look when Supporter starts'])
      expect(host.textContent).not.toMatch(/Equip look/)
      // Only a read of the optional saved choice; never a save.
      expect(sendMessage.mock.calls).toEqual([[{ type: 'SUPPORTER_FINISH_INTENT' }]])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('tries every closed-state cosmetic locally, starting on the banner’s look, without any writes or new worker calls', async () => {
    const sendMessage = vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_FINISH_INTENT' ? { type: 'SUPPORTER_FINISH_INTENT', ok: true, finish: null } : undefined)
    const write = vi.fn()
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension', sendMessage }, storage: { sync: { get: vi.fn(async () => ({ supporterPaintStyle: { wave: 'ripple', sheen: 'glint' }, pulseBanner: { mode: 'off', intensity: 20, title: '' } })), set: write }, local: { set: write } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const checked = (name: string) => [...host.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`)].map(input => input.value)
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={CLOSED} tenure="new" />))
      expect(host.textContent).toContain('Supporter looks. Click any to try it here.')
      expect(host.textContent).not.toContain('Try anything')
      // A visitor starts on the banner's look, not on what this profile saved: Afterglow in Glass over Swirling stars.
      // Signal is that look over Aurora (call 7 ★B), so no tile is checked. Gold leaf stays a starter there.
      expect(checked('supporter-look')).toEqual([])
      expect(host.querySelector('input[value="look-Gold leaf"]')).not.toBeNull()
      expect(paintShown(host)).toBe('glass')
      expect(checked('supporter-motion')).toEqual(['motion-shimmer'])
      expect(host.querySelector('.pulse-supporter-preview .pulse-banner-art')).toBeNull()
      expect(host.querySelector('.pulse-supporter-intensity')).toBeNull()
      const callsBeforeTry = sendMessage.mock.calls.length
      // Bloom is Halo, still.
      await act(async () => { lookTile(host, 'Bloom').click() })
      await act(async () => { host.querySelector<HTMLInputElement>('input[value="motion-still"]')!.click() })
      expect(host.querySelector('.pulse-supporter-preview .pulse-paint')?.getAttribute('data-finish')).toBe('halo')
      expect(host.querySelector('.pulse-supporter-preview .pulse-paint')?.getAttribute('data-wave')).toBe('smooth')
      expect(host.querySelector('.pulse-supporter-preview .pulse-paint')?.getAttribute('data-sheen')).toBe('none')
      expect(host.querySelector('.pulse-supporter-preview .pulse-banner-art')).toBeNull()
      expect(host.querySelector('[data-afterglow-replay]')).toBeNull()
      await act(async () => { host.querySelector<HTMLInputElement>('input[value="look-Signal"]')!.click() })
      expect(paintShown(host)).toBe('glass')
      expect(chipState(host)).toEqual([])
      expect(host.querySelector('.pulse-account-link-actions')).toBeNull()
      expect(host.textContent).not.toMatch(/Save for when|Saved for when|Preview is free|Equip look|Save look/)
      expect(sendMessage).toHaveBeenCalledTimes(callsBeforeTry)
      expect(write).not.toHaveBeenCalled()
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
      expect(host.querySelector('[data-supporter-finish-intent]')?.textContent).toBe('Saved earlier: Halo, until Oct 29. Remove')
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
      expect(host.textContent).not.toContain('Remove')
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
      await act(async () => lookTile(host, 'Bloom').click())
      const choose = [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Use this look when Supporter starts')!
      await act(async () => choose.click())
      // The whole look rides with the choice: Bloom is Halo, still, with Afterglow at 30%.
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: 'halo', look: { motion: 'still', backdrop: true, intensity: 30, style: 'afterglow' } })
      expect(set).not.toHaveBeenCalled()
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Halo will be applied when your Supporter membership is confirmed.')
      expect(buttons()).toContain('Clear choice')
      expect(buttons()).not.toContain('Use this look when Supporter starts')
      expect(host.textContent).toContain('Halo is applied automatically when your Supporter membership is confirmed. We keep this choice for 7 days.')
      expect(host.textContent).not.toContain('Saved earlier:')
      await act(async () => [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Clear choice')!.click())
      expect(sendMessage).toHaveBeenLastCalledWith({ type: 'SUPPORTER_FINISH_INTENT', finish: null })
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Saved choice cleared.')
      // Clearing leaves nothing behind in this profile's settings, and the look stays as tried.
      expect(set).not.toHaveBeenCalled()
      expect(lookTile(host, 'Bloom').checked).toBe(true)
      expect(host.querySelector<HTMLInputElement>('input[value="motion-still"]')?.checked).toBe(true)
    } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() }
  })

  it('reconciles cosmetic-only refreshes while preserving an unchanged local draft', async () => {
    const sendMessage = vi.fn()
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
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
      await render(entitlement)
      act(() => lookTile(host, 'Gold leaf').click())
      expect(host.querySelector('.pulse-account-link-actions')?.textContent).toBe('Equip lookRevert')
      await render({ ...entitlement, cosmetics: { enabled: true, finish: 'glass' } })
      expect(lookTile(host, 'Gold leaf').checked).toBe(true)
      // Glass with the saved Calm and Afterglow 35%, over Aurora, is the Signal look.
      expect(chipState(host)).toEqual(['Equipped:Signal', 'Previewing:Gold leaf'].sort())
      // A tile says Equipped, so the line under the tiles stays away.
      expect(host.querySelector('[data-supporter-equipped-look]')).toBeNull()

      await render({ ...entitlement, cosmetics: { enabled: true, finish: 'halo' } })
      expect(paintShown(host)).toBe('halo')
      // Halo with Calm is no tile's look, so no tile says Equipped; the line under the tiles names it, by its wallpaper first.
      expect(host.querySelector('input[name="supporter-look"]:checked')).toBeNull()
      expect(chipState(host)).toEqual([])
      expect(host.querySelector('[data-supporter-equipped-look]')?.textContent).toBe('Equipped: Aurora · Halo · Calm · Afterglow 35%.')
      // Nothing is left to equip or revert once the draft matches what is applied.
      expect(host.querySelector('.pulse-account-link-actions')).toBeNull()

      await render({ ...entitlement, cosmetics: { enabled: false, finish: 'halo' } })
      expect(paintShown(host)).toBe('default')
      expect(host.querySelector('.pulse-account-link-actions')).toBeNull()
      // The default paint with Calm and Afterglow 35% is no tile's look either.
      expect(host.querySelector('[data-supporter-equipped-look]')?.textContent).toBe('Equipped: Aurora · Default · Calm · Afterglow 35%.')
      expect(sendMessage).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps its own save confirmation but clears it after an external change', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ type: 'SUPPORTER_COSMETICS', ok: true })
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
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
      // Halo is worn over Aurora: Signal changes only the paint, to Glass.
      act(() => lookTile(host, 'Signal').click())
      await act(async () => (host.querySelector('.pulse-account-link-actions button') as HTMLButtonElement).click())
      expect(sendMessage).toHaveBeenCalledOnce()
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Equipped: Signal.')
      expect(chipState(host)).toEqual(['Equipped:Signal'])

      await act(async () => {
        if (entitlement.state === 'ready') entitlement = { ...entitlement, cosmetics: { enabled: true, finish: 'etched' } }
        render()
      })
      // Etched with Calm is no tile's look: the chip leaves Signal.
      expect(chipState(host)).toEqual([])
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
      expect(document.querySelector('[data-supporter-sample] [data-supporter-preview]')?.getAttribute('data-supporter-preview')).toBe('own')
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
        paint: host.querySelector('[data-supporter-sample] .pulse-supporter-mini-head h2.pulse-paint')?.getAttribute('data-finish'),
        crest: card.querySelector('.pulse-supporter-card-who svg.pulse-supporter-card-crest') !== null,
        line: card.querySelector('.pulse-supporter-card-who > div > span')?.textContent,
      }
    }
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      const confirmed = look()
      expect(confirmed).toEqual({ card: 'member', paint: 'halo', crest: true, line: 'Supporter for 13 months' })
      // The small panel wears the member's own look; its numbers are a sample, so it says Sample (S1).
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
      expect(chipState(host)).toEqual([])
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
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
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
      expect(chipState(host)).toEqual([])
      await render(active)
      act(() => lookTile(host, 'Bloom').click())
      expect(chipState(host)).toEqual(['Equipped:Signal', 'Previewing:Bloom'].sort())
      // A background read that cannot confirm the status, then the same status again.
      await render(null)
      expect(lookTile(host, 'Bloom').checked).toBe(true)
      expect(chipState(host)).toEqual([])
      expect(host.querySelector('.pulse-account-link-actions button')).toBeNull()
      await render({ ...active })
      expect(lookTile(host, 'Bloom').checked).toBe(true)
      expect(chipState(host)).toEqual(['Equipped:Signal', 'Previewing:Bloom'].sort())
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
      // Islands is a free panel setting, saved at once (call 3 ★B): it never pauses. The Wallpaper group only
      // names its part: the family and style sets in it pause, and its saved-emotes Forget stays usable.
      expect([...host.querySelectorAll<HTMLFieldSetElement>('.pulse-supporter-look fieldset:not(.pulse-supporter-islands, .pulse-supporter-look-group)')].every(fieldset => fieldset.disabled)).toBe(true)
      expect(host.querySelectorAll('.pulse-supporter-look-group fieldset[disabled]').length).toBeGreaterThan(0)
      expect(host.querySelector('[data-supporter-perk="backdrop"]')).toBeNull()
      expect(chipState(host)).toEqual([])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps the pre-purchase choice on a server without Supporter, which is an answer rather than an outage', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_ACCOUNT'
      ? { type: 'SUPPORTER_ACCOUNT', account: { state: 'linked', accountId: '11111111-1111-4111-8111-1111111a1b2c', expiresAt: new Date(Date.now() + 86_400_000).toISOString() } }
      : message.type === 'SUPPORTER_ENTITLEMENT' ? { type: 'SUPPORTER_ENTITLEMENT', entitlement: { state: 'unavailable', reason: 'not_deployed' } } : undefined) }, storage: { onChanged: { addListener() {}, removeListener() {} } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => root.render(<SupporterAccountSection />))
      // Nothing can be bought on that server, so the studio is a try-on like closed checkout: no new choice.
      expect(host.textContent).toContain('Supporter looks. Click any to try it here.')
      expect(host.textContent).not.toMatch(/Use this look when Supporter starts/)
      // The footer says the server has no Supporter yet; the studio itself does not pause.
      expect([...host.querySelectorAll('.pulse-account-link-actions button')].map(button => button.textContent)).not.toContain('Supporter status unavailable')
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  // A (1 Dec): the banner says once that Supporter isn't on sale; Your look never does, on sale or not.
  it('leaves the sales line to the banner: Your look never says it, on sale or not', async () => {
    vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn() } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const none = (checkoutEnabled: boolean): SupporterEntitlement => ({ state: 'ready', status: 'none', supportPeriods: 0, features: [], checkoutEnabled })
    const rain = () => host.querySelector('[data-supporter-perk="backdrop"]')?.textContent
    try {
      const said = () => host.textContent!.split("isn't on sale").length - 1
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
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (finish: 'glass' | 'halo', enabled: boolean): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled, finish },
    })
    try {
      // Halo is worn over Aurora: Signal changes only the paint, to Glass.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('halo', true)} />))
      act(() => lookTile(host, 'Signal').click())
      await act(async () => (host.querySelector('.pulse-account-link-actions button') as HTMLButtonElement).click())
      // The worker's change signal made settings re-read first.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('glass', true)} />))
      await act(async () => respond({ type: 'SUPPORTER_COSMETICS', ok: true }))
      expect(host.textContent).toContain('Equipped: Signal.')
      expect(chipState(host)).toEqual(['Equipped:Signal'])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps its confirmation when a quiet re-check fails and recovers while the save is in flight', async () => {
    let respond!: (value: unknown) => void
    const sendMessage = vi.fn(() => new Promise(resolve => { respond = resolve }))
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (finish: 'glass' | 'halo', enabled: boolean): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics: { enabled, finish },
    })
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('halo', true)} />))
      act(() => lookTile(host, 'Signal').click())
      await act(async () => (host.querySelector('.pulse-account-link-actions button') as HTMLButtonElement).click())
      // The re-read the save triggered could not confirm the status, then did, with the same access.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={null} />))
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active('glass', true)} />))
      await act(async () => respond({ type: 'SUPPORTER_COSMETICS', ok: true }))
      expect(host.querySelector('.pulse-supporter-save-status')?.textContent).toBe('Equipped: Signal.')
      expect(chipState(host)).toEqual(['Equipped:Signal'])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('pauses all cosmetic choices while checking, then adopts the first confirmed equipped finish', async () => {
    vi.stubGlobal('chrome', wearingSignalSky({ sendMessage: vi.fn() }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const active = (cosmetics: { enabled: boolean; finish: 'glass' | 'halo' }): SupporterEntitlement => ({
      state: 'ready', status: 'active', supportPeriods: 3,
      features: ['supporter.banner.v1', 'supporter.finish.v1'], cosmetics,
    })
    const button = () => host.querySelector('.pulse-account-link-actions button') as HTMLButtonElement
    try {
      await act(async () => root.render(<SupporterCosmeticControls entitlement={null} />))
      // Nothing is presumed chosen while checking.
      expect(paintShown(host)).toBe('default')
      expect(chipState(host)).toEqual([])
      // Islands is a free panel setting, saved at once (call 3 ★B): it never pauses; the Wallpaper group's own sets do.
      expect([...host.querySelectorAll<HTMLFieldSetElement>('.pulse-supporter-look fieldset:not(.pulse-supporter-islands, .pulse-supporter-look-group)')].every(fieldset => fieldset.disabled)).toBe(true)
      expect(host.querySelectorAll('.pulse-supporter-look-group fieldset[disabled]').length).toBeGreaterThan(0)
      act(() => lookTile(host, 'Bloom').click())
      expect(lookTile(host, 'Bloom').checked).toBe(false)
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active({ enabled: true, finish: 'glass' })} />))
      expect(lookTile(host, 'Signal').checked).toBe(true)
      expect(chipState(host)).toEqual(['Equipped:Signal'])
      expect(host.querySelector('.pulse-account-link-actions')).toBeNull()
      // After that, a change to the applied finish still replaces the draft.
      await act(async () => root.render(<SupporterCosmeticControls entitlement={active({ enabled: true, finish: 'halo' })} />))
      expect(paintShown(host)).toBe('halo')
      expect(chipState(host)).toEqual([])
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })

  it('keeps Equip look enabled and focused through its save, and announces each save afresh', async () => {
    // Each storage write waits for the test to settle it; a settled write is read back like a synced change.
    // The backdrop starts off (the default is Afterglow on), so turning it on is a change to save.
    const store: Record<string, unknown> = { pulseBanner: { mode: 'off', intensity: 35, title: '' }, pulseWallpaper: SIGNAL_SKY }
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
      const light = host.querySelector<HTMLInputElement>('.pulse-supporter-backdrop input[type="checkbox"]')!
      expect(host.querySelector('input[name="supporter-style"]')).toBeNull()
      const equip = () => [...host.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Equip look' || button.textContent === 'Saving...')!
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
      expect(equip().disabled).toBe(false)
      expect(equip().getAttribute('aria-busy')).toBe('true')
      expect(document.activeElement).toBe(equip())
      // A second press while the first save runs is ignored.
      await act(async () => equip().click())
      expect(set).toHaveBeenCalledTimes(1)
      await settleAll(true)
      expect(host.querySelector('.pulse-supporter-save-status')).toBe(status)
      expect(status.textContent).toBe('Equipped: Signal.')
      expect(light.checked).toBe(true)
      // The buttons leave once the look is worn; focus moves to the look now worn.
      expect(equip()).toBeUndefined()
      expect(document.activeElement).toBe(host.querySelector('.pulse-supporter-look input:checked'))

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
      expect(status.textContent).toBe('Equipped: Glass · Calm · no backdrop · Aurora wallpaper.')
    } finally {
      act(() => root.unmount())
      host.remove()
      vi.unstubAllGlobals()
    }
  })
})
